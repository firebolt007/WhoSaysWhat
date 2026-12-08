"""Chinese marker roles affect alignment selection and the same exported text."""

import io
import json
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from subtitle_dataset.ch_annotation_labels import collect_ch_annotation_labels, load_ch_annotation_labels
from subtitle_dataset.cli import build_episode_files, parse_args, save_dataset_manifest
from subtitle_dataset.conventions import ch_marker_fragments, clean_ass_text, interpret_ja_cc, interpret_zh_fansub, select_target_dialogue
from subtitle_dataset.export import export_web_dataset
from subtitle_dataset.identities import EntryRegistry
from subtitle_dataset.io import file_digest, read_jsonl, write_json
from subtitle_dataset.models import Cue, Line
from subtitle_dataset.parsers import read_ass
from subtitle_dataset.pipeline import TARGET, load_track
from subtitle_dataset.validate import validate


class ChineseMarkerTests(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.root = Path(self.folder.name)
        self.path = self.root / "chinese.ass"
        self.reviews = self.root / "labels.json"

    def source(self, texts):
        lines = ["[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"]
        for i, text in enumerate(texts, 1):
            lines.append(f"Dialogue: 0,0:00:{i:02}.00,0:00:{i+1:02}.00,Default,,0,0,0,,{text}")
        self.path.write_text("\n".join(lines) + "\n", encoding="utf-8")
        return read_ass(self.path, "E0009:zh-fansub")

    def row(self, cue, role, fragment=1, **extra):
        text = clean_ass_text(cue.source["text"])
        part = ch_marker_fragments(text)[fragment-1]
        return {"cue_id": cue.id, "fragment": fragment, "label": part["label"], "role": role,
                "expected_text": text, "source_sha256": file_digest(self.path), **extra}

    def rules(self, *rows):
        write_json(self.reviews, {"schema_version": 1, "labels": list(rows)})
        return load_ch_annotation_labels(self.reviews)

    def test_default_extracts_labels_before_dialogue_selection(self):
        cues = self.source(["（到黄泉归途）", "（L…O…V…E阿通）\\N有目的地真是件好事", "普通的（句中）括号"])
        track = load_track(self.path, 9, TARGET)
        self.assertEqual(["annotation", "dialogue", "dialogue"], [c.kind for c in track.cues])
        self.assertEqual(["", "有目的地真是件好事", "普通的（句中）括号"], [c.text for c in track.cues])
        for original, parsed in zip(cues, track.cues, strict=True):
            self.assertEqual((original.id, original.start_ms, original.end_ms),
                             (parsed.id, parsed.start_ms, parsed.end_ms))
            self.assertTrue(all(parsed.source[key] == value for key, value in original.source.items()))
        self.assertEqual("（到黄泉归途）", track.cues[0].lines[0].raw)

    def test_text_role_restores_parentheses_and_following_dialogue(self):
        cues = self.source(["（会死的）是我们啊", "(快向客人道歉)", "（第一句）\\N第二句"])
        labels = self.rules(*(self.row(cue, "text") for cue in cues))
        track = load_track(self.path, 9, TARGET, ch_annotation_labels=labels)
        self.assertEqual([clean_ass_text(cue.source["text"]) for cue in cues], [c.text for c in track.cues])
        self.assertTrue(all(cue.kind == "dialogue" for cue in track.cues))

    def test_speaker_role_attaches_only_inside_the_current_cue(self):
        cues = self.source(["（银）别吵了\\N下一句", "（银）\\N别吵了", "下一场"])
        track = load_track(self.path, 9, TARGET, ch_annotation_labels=self.rules(*(self.row(cue, "speaker") for cue in cues[:2])))
        for cue in track.cues[:2]:
            spoken = [line for line in cue.lines if line.text]
            self.assertTrue(all(line.label.raw == "银" and line.label.type == "speaker" for line in spoken))
        self.assertIsNone(track.cues[2].lines[0].label)
        self.assertEqual(["别吵了\n下一句", "别吵了", "下一场"], [c.text for c in track.cues])

    def test_annotation_scope_covers_only_the_reviewed_extent(self):
        cue = self.source(["（注）这段是解释\\N这段是对白"])[0]
        fragment = load_track(self.path, 9, TARGET, ch_annotation_labels=self.rules(self.row(cue, "annotation")))
        self.assertEqual("这段是解释\n这段是对白", fragment.cues[0].text)
        whole_line = load_track(self.path, 9, TARGET, ch_annotation_labels=self.rules(self.row(cue, "annotation", scope="line")))
        self.assertEqual("这段是对白", whole_line.cues[0].text)
        self.assertIn("这段是解释", whole_line.cues[0].lines[0].raw)

    def test_multiple_prefixes_multiline_and_mixed_width_brackets(self):
        cues = self.source(["（会死的）（坐立不安）是我们啊", "（说明\\N第二行）对白", "（混合宽度)对白"])
        labels = self.rules(self.row(cues[0], "text", 1), self.row(cues[0], "annotation", 2))
        track = load_track(self.path, 9, TARGET, ch_annotation_labels=labels)
        self.assertEqual(["（会死的）是我们啊", "对白", "对白"], [c.text for c in track.cues])
        parts = ch_marker_fragments("（第一\n第二）（另一个）对白")
        self.assertEqual([1, 2], [part["line"] for part in parts])
        self.assertEqual(["第一\n第二", "另一个"], [part["label"] for part in parts])

    def test_incomplete_markers_remain_literal_until_reviewed(self):
        cue = self.source(["(只不过 战斗中遇到危机的时候"])[0]
        track = load_track(self.path, 9, TARGET)
        self.assertEqual(cue.text, track.cues[0].text)
        self.assertFalse(ch_marker_fragments(cue.text)[0]["complete"])
        reviewed = load_track(self.path, 9, TARGET, ch_annotation_labels=self.rules(self.row(cue, "annotation")))
        self.assertEqual(("annotation", ""), (reviewed.cues[0].kind, reviewed.cues[0].text))

    def test_same_label_can_have_different_roles_in_different_cues(self):
        cues = self.source(["（圣诞快乐）", "（圣诞快乐）"])
        track = load_track(self.path, 9, TARGET,
                           ch_annotation_labels=self.rules(self.row(cues[0], "annotation"), self.row(cues[1], "text")))
        self.assertEqual(["", "（圣诞快乐）"], [cue.text for cue in track.cues])

    def test_existing_song_and_section_exclusions_are_preserved(self):
        cues = self.source(["♪（歌）歌词", "=====注释=====", "（提示）文本"])
        labels = self.rules(self.row(cues[2], "text"))
        track = load_track(self.path, 9, TARGET, ch_annotation_labels=labels)
        self.assertEqual(["song", "annotation", "annotation"], [cue.kind for cue in track.cues])

    def test_schema_rejects_bad_roles_scope_duplicate_and_identity(self):
        cue = self.source(["（甲）对白"])[0]
        good = self.row(cue, "text")
        for change in ({"role": "dialogue"}, {"role": "speaker", "scope": "line"}, {"fragment": True},
                       {"source_sha256": "bad"}, {"cue_id": "wrong"}, {"unexpected": 1}):
            with self.subTest(change=change), self.assertRaises(ValueError):
                self.rules({**good, **change})
        with self.assertRaisesRegex(ValueError, "duplicate fragment"):
            self.rules(good, good)

    def test_source_text_and_fragment_guards_fail_before_interpretation(self):
        cue = self.source(["（甲）对白"])[0]
        good = self.row(cue, "text")
        for change in ({"source_sha256": "0" * 64}, {"expected_text": "changed"}, {"fragment": 2}, {"label": "乙"}):
            with self.subTest(change=change), self.assertRaises(ValueError):
                load_track(self.path, 9, TARGET, ch_annotation_labels=self.rules({**good, **change}))

    def test_line_scope_cannot_silently_discard_another_reviewed_text_fragment(self):
        cue = self.source(["（甲）（乙）对白"])[0]
        labels = self.rules(self.row(cue, "annotation", 1, scope="line"), self.row(cue, "text", 2))
        with self.assertRaisesRegex(ValueError, "conflicts"):
            load_track(self.path, 9, TARGET, ch_annotation_labels=labels)

    def test_collector_preserves_reviews_and_refuses_stale_reviewed_sources(self):
        cues = self.source(["（甲）对白", "（乙）"])
        dataset = self.root / "saved"
        artifact = {"track": {"cues": [c.to_dict() for c in cues]}, "source": {"sha256": file_digest(self.path)},
                    "selection": {"dialogue_cue_ids": [cue.id for cue in cues]}}
        path = dataset / "episodes/0009/tracks/zh-fansub.json"
        write_json(path, artifact)
        self.assertEqual({"cues": 2, "fragments": 2, "reviewed": 0}, collect_ch_annotation_labels(dataset, self.reviews))
        raw = json.loads(self.reviews.read_text());raw["labels"][0]["role"] = "text";write_json(self.reviews, raw)
        self.assertEqual(1, collect_ch_annotation_labels(dataset, self.reviews)["reviewed"])
        self.assertEqual("text", json.loads(self.reviews.read_text())["labels"][0]["role"])
        before = self.reviews.read_bytes();artifact["source"]["sha256"] = "0" * 64;write_json(path, artifact)
        with self.assertRaisesRegex(ValueError, "refusing to overwrite"):
            collect_ch_annotation_labels(dataset, self.reviews)
        self.assertEqual(before, self.reviews.read_bytes())

    def test_option_is_build_only_and_accepts_default_or_custom_path(self):
        from subtitle_dataset.cli import ROOT
        self.assertIsNone(parse_args(["build", "--all"]).ch_annotation_labels)
        self.assertEqual(ROOT / "curation/ch_annotation_labels.json", parse_args(["build", "--all", "--ch_annotation_labels"]).ch_annotation_labels)
        self.assertEqual(Path("chosen.json"), parse_args(["build", "--all", "--ch_annotation_labels", "chosen.json"]).ch_annotation_labels)
        from contextlib import redirect_stderr
        with redirect_stderr(io.StringIO()):
            for command in ("update", "export", "validate"):
                with self.subTest(command=command), self.assertRaises(SystemExit):
                    parse_args([command, "--ch_annotation_labels"])

    def test_annotation_filtering_preserves_source_order_run_boundaries(self):
        texts = ("制作信息", "（待续）", "甲", "乙", "丙")
        starts = (0, 600000, 1000, 2000, 3000)
        cues = tuple(Cue(f"E0009:zh-fansub:{i:06d}", start, start + 500,
                         (Line(f"E0009:zh-fansub:{i:06d}:L01", text, text),),
                         source={"event_type": "dialogue", "style": "Default", "text": text, "source_line": str(i)})
                     for i, (start, text) in enumerate(zip(starts, texts), 1))
        interpreted = interpret_zh_fansub(cues)
        selection = select_target_dialogue(interpreted)
        self.assertEqual([cue.id for cue in cues[2:]], [cue.id for cue in selection.cues])
        self.assertEqual([2, 3], [run["cue_count"] for run in selection.runs])
        manual = select_target_dialogue(interpreted, rule={"runs": [2]})
        self.assertEqual(selection.cues, manual.cues)
        self.assertTrue(all(cue.kind == "dialogue" and cue.text for cue in manual.cues))

    def test_japanese_interpretation_does_not_change(self):
        cue = Cue("jp", 1000, 2000, (Line("jp:L01", "（桂）誰だ？", "（桂）誰だ？"),))
        parsed = interpret_ja_cc((cue,))[0]
        self.assertEqual(("誰だ？", "桂"), (parsed.lines[0].text, parsed.lines[0].label.raw))

    def test_build_cache_alignment_and_export_use_the_interpreted_dialogue(self):
        cues = self.source(["（看板）", "（注）对白一", "（对白二）"])
        ja = self.root / "japanese.srt"
        ja.write_text("1\n00:00:02,000 --> 00:00:03,000\n一\n\n2\n00:00:03,000 --> 00:00:04,000\n二\n", encoding="utf-8")
        output, web, ids = self.root / "dataset", self.root / "web", self.root / "ids"
        labels = self.rules(self.row(cues[2], "text"))
        base = {"ch_annotation_labels": labels, "speaker_labels": {}, "selection_rules": {}}
        job = (9, "S01E09", ja, SimpleNamespace(path=self.path, combined_part=None), output, {}, base, False)
        captured = []
        def synchronize(reference, target, config):
            captured.append([cue.id for cue in target])
            return tuple(target), {"schema": "synchronization/1", "engine": {"name": "alass"},
                "direction": "target_to_reference", "timeline": "reference_ms",
                "corrected_times": {cue.id: [cue.start_ms, cue.end_ms] for cue in target}}
        def publish():
            save_dataset_manifest(output)
            with EntryRegistry(ids) as registry:
                export_web_dataset(output, web, registry, {"schema_version": 1, "characters": []})
            validate(output, web, ids)
            return read_jsonl(web / "episodes/0009/lines.jsonl")
        with patch("subtitle_dataset.cli.alass_identity", return_value={"name": "alass"}), \
             patch("subtitle_dataset.pipeline.alass_identity", return_value={"name": "alass"}), \
             patch("subtitle_dataset.pipeline.synchronize_target", side_effect=synchronize):
            first, _ = build_episode_files(job)
            self.assertEqual([[cues[1].id, cues[2].id]], captured)
            rows = publish()
            self.assertEqual(["对白一", "（对白二）"], [row["translations"]["zh"]["text"] for row in rows])
            public_ids = [row["uuid"] for row in rows]
            old_alignment = json.loads((output / "episodes/0009/align/ja-cc__zh-fansub.json").read_text())
            # Text-only restoration changes export but leaves timing input unchanged.
            labels[cues[1].id] = {"1": self.row(cues[1], "text")}
            build_episode_files(job)
            self.assertEqual(1, len(captured))
            rows = publish()
            self.assertEqual("（注）对白一", rows[0]["translations"]["zh"]["text"])
            # Removing the second interval invalidates cached synchronization.
            labels[cues[2].id]["1"]["role"] = "annotation"
            build_episode_files(job)
            self.assertEqual([cues[1].id], captured[-1])
            rows = publish()
            self.assertEqual(public_ids, [row["uuid"] for row in rows])
            new_alignment = json.loads((output / "episodes/0009/align/ja-cc__zh-fansub.json").read_text())
            self.assertNotEqual(old_alignment["alignment_input_fingerprint"], new_alignment["alignment_input_fingerprint"])
            self.assertFalse(rows[1]["translations"])
