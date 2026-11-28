"""Migration contracts: evidence retention, stable IDs, and v2-equivalent links."""

import json
import tempfile
import unittest
from dataclasses import FrozenInstanceError
from pathlib import Path
from unittest.mock import patch

from subtitle_dataset.corpus import discover_chinese, discover_japanese, load_corpus_config
from subtitle_dataset.conventions import interpret_ja_cc
from subtitle_dataset.export import web_lines
from subtitle_dataset.models import Cue, Label, Line, Track
from subtitle_dataset.parsers import read_ass, read_srt
from subtitle_dataset.pipeline import REFERENCE, TARGET, build_episode, load_track, split_combined_track
from subtitle_dataset.speakers import load_overrides, speaker_decisions
from subtitle_dataset.cli import _episode


ROOT = Path(__file__).resolve().parent


class ModelAndParserTests(unittest.TestCase):
    def test_text_after_annotation_in_mixed_cue_is_retained_unresolved(self):
        reference = Track("ja-cc", "ja", "reference", "srt", "ja_cc", (
            Cue("cue", 1000, 3000, (
                Line("announcement", "再び", "（アナウンス）再び", Label("アナウンス", "sound")),
                Line("response", "response", "response"),
            ), "dialogue"),
        ))
        decisions = speaker_decisions(reference, 1, {})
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
                  "dialogue", {"legacy_v2_id": "JP0005"})
        reference = Track("ja-cc", "ja", "reference", "srt", "ja_cc", (cue,))
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "overrides.jsonl"
            path.write_text('{"line_id":"E0009-JP0005-L01","character":"妙","method":"manual","expected_text":"response"}\n', encoding="utf-8")
            overrides = load_overrides(path)
        decisions = speaker_decisions(reference, 9, overrides)
        self.assertEqual(["妙"], decisions[0]["speakers"])
        self.assertEqual("override", decisions[0]["source"])
        self.assertEqual(("近藤",), cue.lines[0].label.names)
        with self.assertRaisesRegex(ValueError, "unknown line"):
            speaker_decisions(reference, 9, {"missing": {"speakers": ["妙"]}})
        with self.assertRaisesRegex(ValueError, "text no longer matches"):
            speaker_decisions(reference, 9, {cue.lines[0].id: {"speakers": ["妙"], "expected_text": "wrong"}})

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


class CorpusMigrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        corpus = load_corpus_config(ROOT / "corpus_config.json")
        cls.japanese = discover_japanese(ROOT / "gintama_cc", corpus)
        cls.chinese = discover_chinese(ROOT / "gintama_subt", corpus)

    def test_cached_build_and_override_reuse_alignment(self):
        with tempfile.TemporaryDirectory() as folder:
            job = (9, *self.japanese[9], self.chinese[9], Path(folder), {}, {"code_sha256": "test"}, False)
            first, cached = _episode(job)
            self.assertFalse(cached)
            with patch("subtitle_dataset.cli.build_episode", side_effect=AssertionError("unexpected rebuild")):
                second, cached = _episode(job)
            self.assertTrue(cached)
            self.assertEqual(first, second)
            updated = list(job)
            updated[5] = {"E0009-JP0005-L01": {"character": "妙", "speakers": ["妙"], "method": "manual"}}
            with patch("subtitle_dataset.pipeline.alignment_artifact", side_effect=AssertionError("unnecessary realignment")):
                third, cached = _episode(tuple(updated))
            self.assertFalse(cached)
            self.assertNotEqual(first["input_fingerprint"], third["input_fingerprint"])
            path = Path(folder) / "episodes/0009"
            track = json.loads((path / "tracks/ja-cc.json").read_text())
            cue = next(cue for cue in track["track"]["cues"] if cue["source"]["source_index"] == "5")
            self.assertIsNone(cue["lines"][0]["label"])
            rows = [json.loads(line) for line in (path / "lines.jsonl").read_text().splitlines()]
            row = next(row for row in rows if row["id"] == "E0009:ja-cc:0005:L01")
            self.assertEqual(["妙"], row["speakers"])
            self.assertEqual("override", row["speaker_source"])

    def test_hard_episode_alignment_links_match_v2(self):
        for episode in (1, 2, 9, 213, 266, 299, 304):
            with self.subTest(episode=episode):
                reference = load_track(self.japanese[episode][1], episode, REFERENCE)
                source = self.chinese[episode]
                target = load_track(source.path, episode, TARGET)
                if source.combined_part:
                    end = max(cue.end_ms for cue in reference.cues)
                    target_end = max(cue.end_ms for cue in target.cues if "legacy_v2_id" in cue.source)
                    target, boundary = split_combined_track(target, source.combined_part, end if source.combined_part == 1 else target_end - end)
                    self.assertGreater(boundary, 1_200_000)
                data = build_episode(episode, reference, (target,), {})
                old = json.loads((ROOT / "dataset" / "episodes" / f"{episode:04d}.json").read_text(encoding="utf-8"))
                by_id = {cue.id: cue for track in (reference, target) for cue in track.cues}
                links = data["alignments"][0]["links"]
                actual = [([by_id[item].source["legacy_v2_id"] for item in link["reference"]],
                           [by_id[item].source["legacy_v2_id"] for item in link["target"]],
                           link["confidence"], link["cost"]) for link in links]
                expected = [([cue["id"] for cue in segment["japanese"]], [cue["id"] for cue in segment["chinese"]],
                             segment["alignment"]["confidence"], segment["alignment"]["cost"]) for segment in old["segments"]]
                self.assertEqual(expected, actual)
                self.assertEqual(old["metadata"]["timing_anchors"], data["alignments"][0]["timing"]["anchors"])
                if episode == 9:
                    response = next(row for row in data["decisions"] if row["line_id"] == "E0009:ja-cc:0005:L01")
                    self.assertEqual([], response["speakers"])


if __name__ == "__main__":
    unittest.main()
