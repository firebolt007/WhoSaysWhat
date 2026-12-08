"""Evidence retention, stable IDs, synchronization coverage, and build caching."""

import json
import io
import shutil
import tempfile
import unittest
from contextlib import redirect_stdout
from dataclasses import FrozenInstanceError
from pathlib import Path
from unittest.mock import patch

from subtitle_dataset.corpus import discover_chinese, discover_japanese, load_corpus_config
from subtitle_dataset.conventions import interpret_ja_cc
from subtitle_dataset.export import episode_web_lines, reading_items, web_lines
from subtitle_dataset.identities import EntryRegistry
from subtitle_dataset.models import Cue, Label, Line, Track
from subtitle_dataset.parsers import read_ass, read_srt
from subtitle_dataset.pipeline import REFERENCE, TARGET, build_episode, load_track, select_track, split_combined_track
from subtitle_dataset.rules import load_manual_rules
from subtitle_dataset.speakers import load_overrides, speaker_decisions
from subtitle_dataset.cli import build_episode_files, parse_args, run
from subtitle_dataset.validate import validate


ROOT = Path(__file__).resolve().parents[1]


class ModelAndParserTests(unittest.TestCase):
    def test_text_after_annotation_in_mixed_cue_is_retained_unresolved(self):
        reference = Track("ja-cc", "ja", "reference", "srt", "ja_cc", (
            Cue("cue", 1000, 3000, (
                Line("announcement", "再び", "（アナウンス）再び", Label("アナウンス", "sound")),
                Line("response", "response", "response"),
            ), "dialogue"),
        ))
        decisions = speaker_decisions(reference, {})
        self.assertEqual({"announcement", "response"}, {row["line_id"] for row in decisions})
        self.assertTrue(all(row["source"] == "unresolved" for row in decisions))

    def test_track_roundtrip_and_immutable_source(self):
        cue = Cue("E0009:ja-cc:0005", 100, 200,
                  (Line("line", "speech", "raw", Label("妙", "speaker", ("妙",))),),
                  "dialogue", {"source_index": "5"})
        track = Track("ja-cc", "ja", "reference", "srt", "ja_cc", (cue,))
        self.assertEqual(track, Track.from_dict(json.loads(json.dumps(track.to_dict()))))
        with self.assertRaises(FrozenInstanceError):
            cue.kind = "sound"
        with self.assertRaises(TypeError):
            cue.source["source_index"] = "6"

    def test_source_ids_survive_unrelated_cue_insertion(self):
        sample = "5\n00:00:01,000 --> 00:00:02,000\n（妙）speech\n"
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "sample.srt"
            path.write_text(sample, encoding="utf-8")
            first = read_srt(path, "E0009:ja-cc")[0]
            path.write_text("1\n00:00:00,000 --> 00:00:00,500\nother\n\n" + sample, encoding="utf-8")
            second = read_srt(path, "E0009:ja-cc")[1]
        self.assertEqual(first.id, second.id)
        self.assertEqual(first.lines[0].id, second.lines[0].id)
        self.assertIsNone(first.lines[0].label)  # the format reader has no CC assumptions
        interpreted = interpret_ja_cc((first,))[0]
        self.assertEqual(("妙",), interpreted.lines[0].label.names)
        self.assertEqual("（妙）speech", first.lines[0].text)

    def test_ass_keeps_comments_invalid_times_and_malformed_evidence(self):
        sample = """[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Comment: 0,0:00:00.00,0:00:00.00,Default,NTP,0,0,0,,comment
Dialogue: 0,0:00:01.00,0:00:02.00,Default,NTP,0,0,0,,text,with,commas
Dialogue: 0,0:00:03.00,0:00:02.00,Default,NTP,0,0,0,,bad interval
Dialogue: 0,0:00:04.00,0:00:05.00,Default,NTP,0,0,0,missing separator
"""
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "sample.ass"
            path.write_text(sample, encoding="utf-8")
            cues = read_ass(path, "E0009:target")
        self.assertEqual(4, len(cues))
        self.assertEqual("comment", cues[0].source["event_type"])
        self.assertEqual("text,with,commas", cues[1].text)
        self.assertEqual("end_before_start", cues[2].source["parse_issue"])
        self.assertEqual("malformed_fields", cues[3].source["parse_issue"])
        self.assertIn("missing separator", cues[3].source["raw"])

    def test_override_does_not_replace_original_label(self):
        cue = Cue("E0009:ja-cc:0005", 100, 200,
                  (Line("E0009:ja-cc:0005:L01", "response", "（近藤）response", Label("近藤", "speaker", ("近藤",))),),
                  "dialogue")
        reference = Track("ja-cc", "ja", "reference", "srt", "ja_cc", (cue,))
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "overrides.jsonl"
            path.write_text('{"line_id":"E0009:ja-cc:0005:L01","speakers":["妙"],"method":"manual","expected_text":"response"}\n', encoding="utf-8")
            overrides = load_overrides(path)
        decisions = speaker_decisions(reference, overrides, {"妙": {"type": "speaker", "speakers": ["妙"]}})
        self.assertEqual(["妙"], decisions[0]["speakers"])
        self.assertEqual("override", decisions[0]["source"])
        self.assertEqual(("近藤",), cue.lines[0].label.names)
        with self.assertRaisesRegex(ValueError, "unknown line"):
            speaker_decisions(reference, {"missing": {"speakers": ["妙"]}})
        with self.assertRaisesRegex(ValueError, "text no longer matches"):
            speaker_decisions(reference, {cue.lines[0].id: {"speakers": ["妙"], "expected_text": "wrong"}})

    def test_generic_targets_and_shared_translation_scope(self):
        reference = Track("reference", "xx", "reference", "srt", None, (
            Cue("ref", 1000, 3000, (Line("a", "question", "question", Label("A", "speaker", ("A",))), Line("b", "reply", "reply")), "dialogue"),
        ))
        targets = tuple(Track(language, language, "target", "srt", None,
                        (Cue(language, 1000, 3000, (Line(language + ":1", "translation", "translation"),), "dialogue"),)) for language in ("en", "fr"))
        data = build_episode(1, reference, targets, {})
        rows = web_lines(1, reference, targets, data["alignments"], data["decisions"])
        self.assertEqual(2, len(data["alignments"]))  # N-1, each uses the same reference
        self.assertEqual({"en", "fr"}, set(rows[0]["translations"]))
        self.assertEqual(["b"], rows[0]["translations"]["en"]["shared_with"])
        self.assertEqual([], rows[1]["speakers"])


@unittest.skipUnless((ROOT / "data/raw/gintama_cc").is_dir(), "raw subtitle corpus is not installed")
class CorpusBuildTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        corpus = load_corpus_config(ROOT / "corpus_config.json")
        cls.japanese = discover_japanese(ROOT / "data/raw/gintama_cc", corpus)
        cls.chinese = discover_chinese(ROOT / "data/raw/gintama_subt", corpus)

    def test_build_command_saves_processing_stage_then_exports(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            curation = root / "curation"
            curation.mkdir()
            for name in ("manual_rules.json", "speaker_labels.json", "speaker_overrides.jsonl", "characters.json"):
                shutil.copy2(ROOT / "curation" / name, curation / name)
            output, web = root / "dataset", root / "web"
            # Disabled curation must not even parse invalid speaker input files.
            labels_path, overrides_path = curation / "speaker_labels.json", curation / "speaker_overrides.jsonl"
            labels_bytes, overrides_bytes = labels_path.read_bytes(), overrides_path.read_bytes()
            labels_path.write_text("invalid labels")
            overrides_path.write_text("invalid overrides")
            base = ["build", "--episode", "17", "--output", str(output), "--web-output", str(web),
                    "--manual-rules", str(curation / "manual_rules.json")]
            with redirect_stdout(io.StringIO()):
                args = parse_args(base)
                # Explicitly test absent input data without changing auto-loading CLI defaults.
                args.speaker_labels = args.speaker_overrides = None
                self.assertEqual(0, run(args))
            inputs = json.loads((output / "episodes/0017/episode.json").read_text())["inputs"]
            self.assertEqual({}, inputs["speaker_labels"])
            self.assertEqual({}, inputs["overrides"])
            self.assertEqual(1, validate(output, web, curation / "entry_ids")["episodes"])
            # Enable both files explicitly on a second build; UUIDs stay fixed.
            original_ids = (curation / "entry_ids/0017.jsonl").read_bytes()
            labels_path.write_bytes(labels_bytes)
            overrides_path.write_bytes(overrides_bytes)
            with redirect_stdout(io.StringIO()):
                self.assertEqual(0, run(parse_args([*base, "--speaker_labels", str(labels_path),
                                                   "--speaker_overrides", str(overrides_path)])))
            inputs = json.loads((output / "episodes/0017/episode.json").read_text())["inputs"]
            self.assertTrue(inputs["speaker_labels"])
            self.assertEqual({key: value for key, value in load_overrides(overrides_path).items()
                              if key.startswith("E0017:")}, inputs["overrides"])
            self.assertEqual(original_ids, (curation / "entry_ids/0017.jsonl").read_bytes())
            self.assertEqual(1, validate(output, web, curation / "entry_ids")["episodes"])
            rows = {row["id"]: row for row in map(json.loads, (web / "episodes/0017/lines.jsonl").read_text().splitlines())}
            self.assertEqual("你是谁", rows["E0017:ja-cc:0003:L01"]["translations"]["zh"]["text"])
            self.assertEqual("哼哼 假发", rows["E0017:ja-cc:0003:L02"]["translations"]["zh"]["text"])

    def test_manual_section_boundaries_recover_main_dialogue(self):
        corpus = load_corpus_config(ROOT / "corpus_config.json")
        manual = load_manual_rules(ROOT / "curation/manual_rules.json", corpus.expected_episodes)
        for episode, first in ((104, "啊 啊 各队的诸位"), (133, "为什么我要落到这种地步啊"), (167, "啊啊 怎么回事")):
            with self.subTest(episode=episode):
                rule = manual["episodes"][episode][TARGET.id]
                track = load_track(self.chinese[episode].path, episode, TARGET, section_overrides=rule["section_overrides"])
                selection = select_track(track, rule=rule)
                self.assertEqual("main_sections", selection.method)
                self.assertGreaterEqual(len(selection.cues), 300)
                self.assertEqual(first, selection.cues[0].text)
        with self.assertRaisesRegex(ValueError, "absent from the source"):
            load_track(self.chinese[104].path, 104, TARGET, section_overrides={"99999": "main"})

    def test_episode3_consecutive_sound_markers_have_uuid_only_group(self):
        reference = load_track(self.japanese[3][1], 3, REFERENCE)
        rows = web_lines(3, reference, (), [], speaker_decisions(reference, {}))
        with tempfile.TemporaryDirectory() as folder, EntryRegistry(Path(folder)) as registry:
            rows = registry.assign(3, rows)
        by_id = {row["id"]: row for row in rows}
        ids = ["E0003:ja-cc:0368:L01", "E0003:ja-cc:0369:L01"]
        self.assertEqual(["（噴き出す音）", "（動力の停止音）"], [by_id[key]["text"] for key in ids])
        order = [line.id for cue in reference.cues for line in cue.lines]
        self.assertIn({"kind": "annotation", "members": [by_id[key]["uuid"] for key in ids]},
                      reading_items(rows, order))

    def test_cached_build_and_override_reuse_alignment(self):
        with tempfile.TemporaryDirectory() as folder:
            job = (9, *self.japanese[9], self.chinese[9], Path(folder), {}, {"code_sha256": "test"}, False)
            first, cached = build_episode_files(job)
            self.assertFalse(cached)
            with patch("subtitle_dataset.cli.build_episode", side_effect=AssertionError("unexpected rebuild")):
                second, cached = build_episode_files(job)
            self.assertTrue(cached)
            self.assertEqual(first, second)
            updated = list(job)
            updated[5] = {"E0009:ja-cc:0005:L01": {"speakers": ["妙"], "method": "manual"}}
            updated[6] = {**updated[6], "speaker_labels": {"妙": {"type": "speaker", "speakers": ["妙"]}}}
            with patch("subtitle_dataset.pipeline.alignment_artifact", side_effect=AssertionError("unnecessary realignment")):
                third, cached = build_episode_files(tuple(updated))
            self.assertFalse(cached)
            self.assertNotEqual(first["input_fingerprint"], third["input_fingerprint"])
            path = Path(folder) / "episodes/0009"
            track = json.loads((path / "tracks/ja-cc.json").read_text())
            cue = next(cue for cue in track["track"]["cues"] if cue["source"]["source_index"] == "5")
            self.assertIsNone(cue["lines"][0]["label"])
            self.assertFalse((path / "lines.jsonl").exists())
            rows = episode_web_lines(path, third)
            row = next(row for row in rows if row["id"] == "E0009:ja-cc:0005:L01")
            self.assertEqual(["妙"], row["speakers"])
            self.assertEqual("override", row["speaker_source"])
            marked = next(line for cue in track["track"]["cues"] for line in cue["lines"]
                          if cue["kind"] == "dialogue" and line["text"] and line["label"]
                          and line["label"]["type"] == "speaker")
            updated[6] = {**updated[6], "speaker_labels": {
                marked["label"]["raw"]: {"type": "speaker", "speakers": ["Canonical name"]},
            }}
            with patch("subtitle_dataset.pipeline.alignment_artifact", side_effect=AssertionError("unnecessary realignment")):
                fourth, cached = build_episode_files(tuple(updated))
            self.assertFalse(cached)
            self.assertNotEqual(third["input_fingerprint"], fourth["input_fingerprint"])
            rows = episode_web_lines(path, fourth)
            self.assertEqual(["Canonical name"], next(row for row in rows if row["id"] == marked["id"])["speakers"])
            updated[6]["speaker_labels"]["Label absent from this episode"] = {"type": "annotation", "speakers": []}
            with patch("subtitle_dataset.cli.build_episode", side_effect=AssertionError("unrelated label triggered rebuild")):
                fifth, cached = build_episode_files(tuple(updated))
            self.assertTrue(cached)
            self.assertEqual(fourth, fifth)

    def test_hard_episodes_preserve_every_selected_cue_once(self):
        for episode in (1, 2, 9, 213, 266, 299, 304):
            with self.subTest(episode=episode):
                reference = load_track(self.japanese[episode][1], episode, REFERENCE)
                source = self.chinese[episode]
                target = load_track(source.path, episode, TARGET)
                if source.combined_part:
                    end = max(cue.end_ms for cue in reference.cues)
                    target, boundary = split_combined_track(target, source.combined_part, end)
                    self.assertGreater(boundary, 1_200_000)
                data = build_episode(episode, reference, (target,), {})
                links = data["alignments"][0]["links"]
                reference_ids = [cue_id for link in links for cue_id in link["reference"]]
                target_ids = [cue_id for link in links for cue_id in link["target"]]
                eligible = {cue.id for cue in reference.cues if cue.kind == "dialogue" and cue.text and cue.end_ms > cue.start_ms}
                self.assertEqual(len(reference_ids), len(set(reference_ids)))
                self.assertEqual(eligible, set(reference_ids))
                self.assertEqual(len(target_ids), len(set(target_ids)))
                self.assertEqual(set(data["selections"][target.id]["dialogue_cue_ids"]), set(target_ids))
                self.assertEqual("target_to_reference", data["alignments"][0]["timing"]["direction"])
                if episode == 9:
                    response = next(row for row in data["decisions"] if row["line_id"] == "E0009:ja-cc:0005:L01")
                    self.assertEqual([], response["speakers"])

    def test_episode17_exclusion_realigns_cached_build_and_checks_sources(self):
        corpus = load_corpus_config(ROOT / "corpus_config.json")
        rule = load_manual_rules(ROOT / "curation/manual_rules.json", corpus.expected_episodes)["episodes"][17]
        with tempfile.TemporaryDirectory() as folder:
            job = (17, *self.japanese[17], self.chinese[17], Path(folder), {}, {}, False)
            build_episode_files(job)  # Existing cached alignment without exclusions.
            revised = (*job[:6], {"selection_rules": rule, "speaker_labels": {
                "桂(かつら)": {"type": "speaker", "speakers": ["桂"]},
                "高杉(たかすぎ)": {"type": "speaker", "speakers": ["高杉"]}}}, False)
            summary, cached = build_episode_files(revised)
            self.assertFalse(cached)
            root = Path(folder) / "episodes/0017"
            target = json.loads((root / "tracks/zh-fansub.json").read_text())
            alignment = json.loads((root / "align/ja-cc__zh-fansub.json").read_text())
            excluded = {f"E0017:zh-fansub:{index:06d}" for index in range(179, 204)}
            self.assertEqual(excluded, set(target["selection"]["excluded_cue_ids"]))
            self.assertTrue(excluded <= {cue["id"] for cue in target["track"]["cues"]})
            self.assertFalse(excluded.intersection(alignment["timing"]["corrected_times"]))
            for ref, expected in ((3, [30, 31]), (157, [204, 205]), (376, [398])):
                link = next(row for row in alignment["links"] if f"E0017:ja-cc:{ref:04d}" in row["reference"])
                self.assertEqual([f"E0017:zh-fansub:{index:06d}" for index in expected], link["target"])
            self.assertLess(abs(102477 - alignment["timing"]["corrected_times"]["E0017:zh-fansub:000030"][0]), 250)
            self.assertLess(abs(630004 - alignment["timing"]["corrected_times"]["E0017:zh-fansub:000204"][0]), 250)
            rows = {row["id"]: row for row in episode_web_lines(root, summary)}
            for suffix, target_index, text in (("L01", 30, "你是谁"), ("L02", 31, "哼哼 假发")):
                translation = rows[f"E0017:ja-cc:0003:{suffix}"]["translations"]["zh"]
                self.assertEqual(text, translation["text"])
                self.assertEqual([f"E0017:zh-fansub:{target_index:06d}"], translation["cue_ids"])
                self.assertEqual("line", translation["scope"])
                self.assertEqual([], translation["shared_with"])
            with patch("subtitle_dataset.cli.build_episode", side_effect=AssertionError("unnecessary rebuild")):
                self.assertTrue(build_episode_files(revised)[1])
            for field, message in (("source_sha256", "source changed"), ("reference_sha256", "reference changed")):
                changed = {"zh-fansub": {**rule["zh-fansub"], field: "0" * 64}}
                with self.subTest(field=field), self.assertRaisesRegex(ValueError, message):
                    build_episode_files((*job[:6], {"selection_rules": changed}, False))


if __name__ == "__main__":
    unittest.main()
