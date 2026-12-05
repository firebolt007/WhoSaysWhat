"""Sparse manual matches preserve source identities, sharing and ALASS calibration."""

import copy
import io
import json
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from subtitle_dataset.cli import parse_args, run
from subtitle_dataset.export import web_lines
from subtitle_dataset.identities import EntryRegistry
from subtitle_dataset.io import read_jsonl, write_json
from subtitle_dataset.models import Cue, Line, Track
from subtitle_dataset.translation_overrides import apply_translation_overrides, load_translation_overrides
from subtitle_dataset.validate import validate


def uid(number):
    return f"00000000-0000-4000-8000-{number:012d}"


class TranslationOverrideTests(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.root = Path(self.folder.name)
        self.a, self.b, self.c = (f"E0009:ja-cc:{i:04d}:L{j:02d}" for i, j in ((1, 1), (1, 2), (2, 1)))
        self.z = [f"E0009:zh-fansub:{i:06d}" for i in (3, 4, 5)]
        self.reference = Track("ja-cc", "ja", "reference", "srt", "ja_cc", (
            Cue("E0009:ja-cc:0001", 1000, 3000, (Line(self.a, "a", "a"), Line(self.b, "b", "b")), "dialogue"),
            Cue("E0009:ja-cc:0002", 3200, 5000, (Line(self.c, "c", "c"),), "dialogue"),
        ))
        self.target = Track("zh-fansub", "zh", "target", "ass", "zh_fansub", tuple(
            Cue(key, start, end, (Line(key + ":L01", text, text),), "dialogue")
            for key, start, end, text in zip(self.z, (1000, 3200, 3700), (3000, 3600, 5000), ("甲", "乙", "丙"))))
        self.artifact = {"reference_track": self.reference.id, "target_track": self.target.id,
            "timing": {"corrected_times": {cue.id: [cue.start_ms, cue.end_ms] for cue in self.target.cues}},
            "links": [
                {"id": "A1", "reference": [self.reference.cues[0].id], "target": self.z[:1],
                 "status": "aligned", "cost": 0, "confidence": .9,
                 "line_assignments": [{"reference": [self.a, self.b], "target": self.z[:1], "method": "shared"}]},
                {"id": "A2", "reference": [self.reference.cues[1].id], "target": self.z[1:],
                 "status": "aligned", "cost": 0, "confidence": .9,
                 "line_assignments": [{"reference": [self.c], "target": self.z[1:], "method": "direct"}]},
            ]}
        self.decisions = [{"line_id": key, "speakers": [], "source": "unresolved"} for key in (self.a, self.b, self.c)]
        self.spoken = {self.a, self.b, self.c}
        self.records = {9: [{"uuid": uid(i), "line_id": key, "text": text}
                            for i, (key, text) in enumerate(zip((self.a, self.b, self.c), "abc"), 1)]}

    def rules(self, pairs):
        return {key: {"uuid": uid((self.a, self.b, self.c).index(key) + 1),
                      "expected_text": "abc"[(self.a, self.b, self.c).index(key)], "ch_cue_ids": list(targets)}
                for key, targets in pairs}

    def apply(self, rules):
        return apply_translation_overrides(self.artifact, self.reference, self.target, rules, self.spoken)

    def rows(self, artifact):
        return web_lines(9, self.reference, (self.target,), [artifact], self.decisions)

    def test_cross_group_correction_updates_both_old_and_new_owners(self):
        before = copy.deepcopy(self.artifact)
        fixed = self.apply(self.rules(((self.b, [self.z[1]]), (self.c, [self.z[2]]))))
        self.assertEqual(1, len(fixed["links"]))
        self.assertEqual(before["timing"], fixed["timing"])
        self.assertEqual(before, self.artifact)
        rows = self.rows(fixed)
        self.assertEqual([[key] for key in self.z], [row["translations"]["zh"]["cue_ids"] for row in rows])
        self.assertTrue(all(row["translations"]["zh"]["shared_with"] == [] for row in rows))
        self.assertEqual([None, "manual", "manual"], [row["translations"]["zh"].get("method") for row in rows])

    def test_one_correction_claims_cue_without_leaving_duplicate_automatic_translation(self):
        rows = self.rows(self.apply(self.rules(((self.b, [self.z[1]]),))))
        self.assertEqual([[key] for key in self.z], [row["translations"]["zh"]["cue_ids"] for row in rows])

    def test_identical_manual_cue_lists_intentionally_share_one_assignment(self):
        fixed = self.apply(self.rules(((self.b, self.z[1:]), (self.c, self.z[1:]))))
        assignments = fixed["links"][0]["line_assignments"]
        manual = [a for a in assignments if a["method"] == "manual"]
        self.assertEqual([{"reference": [self.b, self.c], "target": self.z[1:], "method": "manual"}], manual)
        rows = self.rows(fixed)
        self.assertEqual([self.c], rows[1]["translations"]["zh"]["shared_with"])
        self.assertEqual([self.b], rows[2]["translations"]["zh"]["shared_with"])

    def test_partially_overlapping_manual_lists_are_rejected(self):
        with self.assertRaisesRegex(ValueError, "must be identical"):
            self.apply(self.rules(((self.b, self.z[:2]), (self.c, self.z[1:]))))

    def test_unmatched_leftovers_are_preserved_without_inventing_translations(self):
        fixed = self.apply(self.rules(((self.c, self.z[:1]),)))
        rows = self.rows(fixed)
        self.assertEqual([{}, {}], [row["translations"] for row in rows[:2]])
        self.assertEqual(self.z[:1], rows[2]["translations"]["zh"]["cue_ids"])
        assignments = fixed["links"][0]["line_assignments"]
        self.assertEqual(self.spoken, {key for a in assignments for key in a["reference"]})
        self.assertEqual(set(self.z), {key for a in assignments for key in a["target"]})

    def test_unknown_non_dialogue_and_filtered_targets_fail(self):
        for rules in (self.rules(((self.b, ["E0009:zh-fansub:999999"]),)),
                      {self.b: {**self.rules(((self.b, self.z[:1]),))[self.b], "expected_text": "changed"}}):
            with self.assertRaises(ValueError):
                self.apply(rules)
        with self.assertRaisesRegex(ValueError, "non-dialogue"):
            apply_translation_overrides(self.artifact, self.reference, self.target,
                                        self.rules(((self.b, self.z[:1]),)), {self.a, self.c})

    def test_loader_resolves_uuid_and_rejects_duplicate_wrong_episode_and_unknown_ids(self):
        path = self.root / "translation_overrides.json"
        good = {"uuid": uid(2), "ch_cue_ids": self.z[1:2]}
        write_json(path, {"schema_version": 1, "overrides": [good]})
        self.assertEqual({9: self.rules(((self.b, self.z[1:2]),))}, load_translation_overrides(path, self.records, {9}))
        self.assertEqual({}, load_translation_overrides(path, {}, {10}))
        for rows in ([good, good], [{**good, "uuid": uid(99)}],
                     [{**good, "ch_cue_ids": ["E0010:zh-fansub:000001"]}],
                     [{**good, "ch_cue_ids": [self.z[0], self.z[0]]}]):
            write_json(path, {"schema_version": 1, "overrides": rows})
            with self.subTest(rows=rows), self.assertRaises(ValueError):
                load_translation_overrides(path, self.records, {9, 10})
        self.assertEqual({}, load_translation_overrides(self.root / "absent.json", {}, {9}))

    def test_option_defaults_on_accepts_off_and_is_build_only(self):
        self.assertEqual("on", parse_args(["build", "--all"]).manual_timing)
        self.assertEqual("off", parse_args(["build", "--all", "--manual_timing=off"]).manual_timing)
        from contextlib import redirect_stderr
        with redirect_stderr(io.StringIO()), self.assertRaises(SystemExit):
            parse_args(["update", "--manual_timing", "off"])

    def test_build_on_off_uses_saved_calibration_and_export_uses_saved_corrections(self):
        ja, zh = self.root / "ja.srt", self.root / "zh.ass"
        ja.write_text("1\n00:00:01,000 --> 00:00:03,000\n（甲）a\n（乙）b\n\n2\n00:00:03,200 --> 00:00:05,000\nc\n", encoding="utf-8")
        zh.write_text("[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n"
                      "Dialogue: 0,0:00:01.00,0:00:03.00,Default,,0,0,0,,甲\n"
                      "Dialogue: 0,0:00:03.20,0:00:03.60,Default,,0,0,0,,乙\n"
                      "Dialogue: 0,0:00:03.70,0:00:05.00,Default,,0,0,0,,丙\n", encoding="utf-8")
        curation = self.root / "curation";curation.mkdir()
        manual_path = curation / "manual_rules.json"
        write_json(manual_path, {"schema_version": 1, "episodes": {}})
        write_json(curation / "characters.json", {"schema_version": 1, "characters": []})
        config = self.root / "corpus.json"
        write_json(config, {"schema_version": 1, "reference_seasons": [{"season": 1, "overall_start": 9, "overall_end": 9}], "chinese_source_rules": []})
        output, web = self.root / "dataset", self.root / "web"
        path = curation / "translation_overrides.json";path.write_text("invalid JSON")
        options = ["--output", str(output), "--web-output", str(web), "--manual-rules", str(manual_path), "--corpus-config", str(config)]
        def args(mode):
            result = parse_args(["build", "--episode", "9", *options, "--manual_timing", mode])
            result.speaker_labels = result.speaker_overrides = None
            return result
        calls = []
        def synchronize(reference, target, settings):
            calls.append([c.id for c in target])
            return tuple(target), {"schema": "synchronization/1", "engine": {"name": "alass"},
                "direction": "target_to_reference", "timeline": "reference_ms",
                "corrected_times": {c.id: [c.start_ms, c.end_ms] for c in target}}
        def rows():
            validate(output, web, curation / "entry_ids")
            return read_jsonl(web / "episodes/0009/lines.jsonl")
        with patch("subtitle_dataset.cli.discover_japanese", return_value={9: ("S01E09", ja)}), \
             patch("subtitle_dataset.cli.discover_chinese", return_value={9: SimpleNamespace(path=zh, combined_part=None)}), \
             patch("subtitle_dataset.cli.alass_identity", return_value={"name": "alass"}), \
             patch("subtitle_dataset.pipeline.alass_identity", return_value={"name": "alass"}), \
             patch("subtitle_dataset.pipeline.synchronize_target", side_effect=synchronize), redirect_stdout(io.StringIO()):
            self.assertEqual(0, run(args("off")))
            original = rows();calibration = json.loads((output / "episodes/0009/align/ja-cc__zh-fansub.json").read_text())["timing"]
            write_json(path, {"schema_version": 1, "overrides": [
                {"uuid": original[1]["uuid"], "ch_cue_ids": [self.z[1]]},
                {"uuid": original[2]["uuid"], "ch_cue_ids": [self.z[2]]},
            ]})
            self.assertEqual(0, run(args("on")))
            fixed = rows()
            self.assertEqual([[key] for key in self.z], [r["translations"]["zh"]["cue_ids"] for r in fixed])
            self.assertEqual(1, len(calls))
            self.assertEqual(calibration, json.loads((output / "episodes/0009/align/ja-cc__zh-fansub.json").read_text())["timing"])
            update = parse_args(["update", "--episode", "9", *options, "--update-log", str(self.root / "updates.jsonl")])
            update.speaker_labels = update.speaker_overrides = None
            snapshot = {p: p.read_bytes() for p in output.rglob("*.json")}
            with patch("subtitle_dataset.cli._speaker_curation", return_value=({"乙": {"type": "annotation", "speakers": []}}, {})):
                with self.assertRaisesRegex(ValueError, "manual translation line became annotation"):
                    run(update)
            self.assertEqual(snapshot, {p: p.read_bytes() for p in snapshot})
            self.assertEqual(0, run(update))
            self.assertEqual(fixed, rows())
            # Export reads the saved manual result even if the input file changes.
            path.write_text("invalid JSON")
            self.assertEqual(0, run(parse_args(["export", *options])))
            self.assertEqual(fixed, rows())
            self.assertEqual(0, run(args("off")))
            self.assertEqual(original, rows())
            self.assertEqual(1, len(calls))
            self.assertEqual([r["uuid"] for r in original], [r["uuid"] for r in fixed])
