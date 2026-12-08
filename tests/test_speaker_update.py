"""Speaker-only updates use saved evidence and preserve alignment and public IDs."""

import io
import json
import tempfile
import unittest
from contextlib import ExitStack, redirect_stderr, redirect_stdout
from datetime import datetime
from pathlib import Path
from unittest.mock import patch

from subtitle_dataset.cli import parse_args, run, save_dataset_manifest
from subtitle_dataset.export import export_web_dataset
from subtitle_dataset.identities import EntryRegistry
from subtitle_dataset.io import digest, envelope, file_digest, read_jsonl, write_json, write_jsonl
from subtitle_dataset.models import Cue, Label, Line, Track
from subtitle_dataset.speakers import refresh_characters, speaker_decisions, subtitle_utterances
from subtitle_dataset.validate import validate


class SpeakerUpdateTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.output, self.web = self.root / "dataset", self.root / "web"
        self.curation = self.root / "curation"
        self.ids = self.curation / "entry_ids"
        self.overrides = self.curation / "speaker_overrides.jsonl"
        self.labels = self.curation / "speaker_labels.json"
        self.characters = self.curation / "characters.json"
        self.rules = self.curation / "manual_rules.json"
        self.corpus = self.root / "corpus.json"
        self.history = self.root / "reports/dataset_updates.jsonl"
        self.label_rows = [
            {"label": "桂", "type": "speaker", "speakers": ["桂"]},
            {"label": "高杉の笑い声", "type": "annotation", "speakers": ["高杉"]},
            {"label": "坂本", "type": "speaker", "speakers": ["坂本"]},
            {"label": "高杉", "type": "speaker", "speakers": ["高杉"]},
        ]
        write_json(self.labels, {"schema_version": 1, "labels": self.label_rows})
        write_jsonl(self.overrides, [])
        write_json(self.characters, {"schema_version": 1, "characters": [
            {"name": "外部", "episodes": [99], "description": "keep manual metadata"},
        ]})
        write_json(self.rules, {"schema_version": 1, "episodes": {}})
        write_json(self.corpus, {"schema_version": 1, "reference_seasons": [
            {"season": 1, "overall_start": 9, "overall_end": 10},
        ], "chinese_source_rules": []})
        labels = {row["label"]: row for row in self.label_rows}
        entries, sources = [], {}
        for episode in (9, 10):
            root = self.output / "episodes" / f"{episode:04d}"
            prefix = f"E{episode:04d}:ja-cc"
            reference = Track("ja-cc", "ja", "reference", "srt", "ja_cc", (
                Cue(prefix + ":0001", 1000, 2000, (
                    Line(prefix + ":0001:L01", "こんにちは", "（桂）こんにちは", Label("桂", "speaker", ("桂",))),
                ), "dialogue"),
                Cue(prefix + ":0002", 2200, 3000, (Line(prefix + ":0002:L01", "返事", "返事"),), "dialogue"),
                Cue(prefix + ":0003", 3500, 4000, (
                    Line(prefix + ":0003:L01", "", "（高杉の笑い声）", Label("高杉の笑い声", "annotation")),
                ), "sound"),
                Cue(prefix + ":0004", 4500, 5000, (
                    Line(prefix + ":0004:L01", "歌詞", "♪（坂本）歌詞", Label("坂本", "speaker", ("坂本",))),
                ), "song"),
            ))
            target_id = f"E{episode:04d}:zh-fansub:000001"
            target = Track("zh-fansub", "zh", "target", "ass", "zh_fansub", (
                Cue(target_id, 1000, 3000, (Line(target_id + ":L01", "你好", "你好"),), "dialogue"),
            ))
            inputs = {"code_sha256": "original-full-build", "speaker_labels": {
                "桂": {"type": "speaker", "speakers": ["桂"]},
            }, "overrides": {}, "reference": {"sha256": "original-reference"},
                "timing_engine": {"name": "alass", "version": "saved-binary"}}
            fingerprint = digest(inputs)
            for track in (reference, target):
                write_json(root / f"tracks/{track.id}.json", envelope(
                    "track", fingerprint, episode=episode, track=track.to_dict(),
                    selection={"dialogue_cue_ids": [target_id]} if track is target else None,
                ))
            write_json(root / "align/ja-cc__zh-fansub.json", envelope(
                "alignment", fingerprint, episode=episode, reference_track=reference.id, target_track=target.id,
                timing={"schema": "synchronization/1", "engine": {"name": "alass"},
                        "direction": "target_to_reference", "timeline": "reference_ms",
                        "corrected_times": {target_id: [1000, 3000]}},
                links=[{"id": f"A-{episode}", "reference": [prefix + ":0001", prefix + ":0002"],
                        "target": [target_id], "status": "aligned", "confidence": 1.0, "cost": 0,
                        "line_assignments": [{"reference": [prefix + ":0001:L01", prefix + ":0002:L01"],
                                              "target": [target_id], "method": "shared"}]}],
            ))
            decisions = speaker_decisions(reference, {}, labels)
            write_json(root / "speakers.json", envelope("speakers", fingerprint, episode=episode, decisions=decisions))
            write_json(root / "utterances.json", envelope("utterances", fingerprint, episode=episode,
                segmentation="subtitle_speech_units", utterances=subtitle_utterances(reference, decisions)))
            entry = envelope("episode", fingerprint, episode=episode, netflix_episode=f"S01E{episode:02d}",
                reference_track=reference.id, target_tracks=[target.id], inputs=inputs, parse_issues=[],
                counts={"spoken_lines": 2, "resolved_speaker_lines": 1, "unresolved_speaker_lines": 1,
                        "aligned": 1, "low_confidence_alignments": 0},
                artifacts={str(path.relative_to(root)): file_digest(path) for path in root.rglob("*.json")})
            write_json(root / "episode.json", entry)
            entries.append(entry)
            sources[episode] = (entry["netflix_episode"], root / "tracks/ja-cc.json")
        characters = refresh_characters(sources, labels, {}, self.characters, saved_tracks=True)
        with EntryRegistry(self.ids) as registry:
            save_dataset_manifest(self.output)
            export_web_dataset(self.output, self.web, registry, characters)

    def args(self, *extra, command="update", curation=True):
        options = [command, "--output", str(self.output), "--web-output", str(self.web),
                   "--manual-rules", str(self.rules), "--corpus-config", str(self.corpus)]
        if command == "update":
            options.extend(["--update-log", str(self.history)])
            if curation:
                options.extend(["--speaker_labels", str(self.labels), "--speaker_overrides", str(self.overrides)])
        args = parse_args([*options, *extra])
        if command == "update" and not curation:
            # Test disabled inputs independently of the CLI's auto-loaded defaults.
            if "--speaker_labels" not in extra:
                args.speaker_labels = None
            if "--speaker_overrides" not in extra:
                args.speaker_overrides = None
        return args

    def update(self, *extra, curation=True):
        with ExitStack() as stack:
            for name in ("load_track", "build_episode", "discover_japanese", "discover_chinese", "alass_identity"):
                stack.enter_context(patch("subtitle_dataset.cli." + name, side_effect=AssertionError("raw/full-build path called: " + name)))
            stack.enter_context(patch("subtitle_dataset.speakers.read_srt", side_effect=AssertionError("raw SRT parser called")))
            stack.enter_context(redirect_stdout(io.StringIO()))
            return run(self.args(*extra, curation=curation))

    def snapshot(self):
        return {str(path.relative_to(self.root)): path.read_bytes()
                for directory in (self.output, self.web, self.ids) for path in directory.rglob("*") if path.is_file()}

    def test_optional_speaker_flags_parse_omitted_default_and_custom_paths(self):
        with patch("subtitle_dataset.cli.ROOT", self.root):
            for command in ("build", "update"):
                base = [command, "--all"]
                omitted = parse_args(base)
                self.assertEqual(self.overrides, omitted.speaker_overrides)
                self.assertEqual(self.labels, omitted.speaker_labels)
                defaults = parse_args([*base, "--speaker_overrides", "--speaker_labels"])
                self.assertEqual(self.overrides, defaults.speaker_overrides)
                self.assertEqual(self.labels, defaults.speaker_labels)
                mixed = parse_args([*base, "--speaker_labels", "custom labels.json", "--speaker_overrides"])
                self.assertEqual(Path("custom labels.json"), mixed.speaker_labels)
                self.assertEqual(self.overrides, mixed.speaker_overrides)
                for flag in ("speaker_overrides", "speaker_labels"):
                    single = parse_args([*base, "--" + flag])
                    self.assertIsNotNone(getattr(single, flag))
                    other = "speaker_labels" if flag == "speaker_overrides" else "speaker_overrides"
                    self.assertEqual(self.labels if other == "speaker_labels" else self.overrides, getattr(single, other))

    def test_disabled_inputs_clear_previous_curation_without_reading_either_file(self):
        write_jsonl(self.overrides, [{"line_id": "E0009:ja-cc:0002:L01", "speakers": ["高杉"]}])
        self.update()
        original = self.snapshot()
        self.labels.write_text("invalid labels")
        self.overrides.write_text("invalid overrides")
        with patch("subtitle_dataset.cli.load_speaker_labels", side_effect=AssertionError("disabled labels read")), \
             patch("subtitle_dataset.cli.load_overrides", side_effect=AssertionError("disabled overrides read")):
            self.update(curation=False)
        rows = read_jsonl(self.web / "episodes/0009/lines.jsonl")
        self.assertTrue(all(row["speaker_source"] == "unresolved" and row["speakers"] == []
                            for row in rows if row["kind"] == "dialogue"))
        inputs = json.loads((self.output / "episodes/0009/episode.json").read_text())["inputs"]
        self.assertEqual({}, inputs["speaker_labels"])
        self.assertEqual({}, inputs["overrides"])
        for path, content in original.items():
            if "/tracks/" in path or "/align/" in path or path.startswith("curation/entry_ids/"):
                self.assertEqual(content, self.snapshot()[path], path)
        self.assertEqual("invalid labels", self.labels.read_text())
        self.assertEqual("invalid overrides", self.overrides.read_text())
        validate(self.output, self.web, self.ids)

    def test_labels_only_ignore_override_file(self):
        self.overrides.write_text("invalid overrides")
        self.label_rows[0]["speakers"] = ["桂小太郎"]
        write_json(self.labels, {"schema_version": 1, "labels": self.label_rows})
        self.update("--speaker_labels", str(self.labels), curation=False)
        rows = read_jsonl(self.web / "episodes/0009/lines.jsonl")
        self.assertEqual([["桂小太郎"], []], [row["speakers"] for row in rows[:2]])
        validate(self.output, self.web, self.ids)

    def test_overrides_only_ignore_label_file(self):
        self.labels.write_text("invalid labels")
        write_jsonl(self.overrides, [{"line_id": "E0009:ja-cc:0002:L01", "speakers": ["高杉"]}])
        self.update("--speaker_overrides", str(self.overrides), curation=False)
        rows = read_jsonl(self.web / "episodes/0009/lines.jsonl")
        self.assertEqual([[], []], [row["speakers"] for row in rows[:2]])
        self.assertEqual(["高杉"], rows[1]["speaker_labels"])
        validate(self.output, self.web, self.ids)

    def test_bare_flags_apply_default_files(self):
        write_jsonl(self.overrides, [{"line_id": "E0009:ja-cc:0002:L01", "speakers": ["高杉"]}])
        with patch("subtitle_dataset.cli.ROOT", self.root):
            self.update("--speaker_labels", "--speaker_overrides", curation=False)
        rows = read_jsonl(self.web / "episodes/0009/lines.jsonl")
        self.assertEqual([["桂"], ["高杉"]], [row["speakers"] for row in rows[:2]])
        validate(self.output, self.web, self.ids)

    def test_custom_paths_replace_default_inputs(self):
        custom_labels, custom_overrides = self.root / "chosen labels.json", self.root / "chosen overrides.jsonl"
        write_json(custom_labels, {"schema_version": 1, "labels": [
            {"label": "桂", "type": "speaker", "speakers": ["桂小太郎"]},
        ]})
        write_jsonl(custom_overrides, [{"line_id": "E0009:ja-cc:0002:L01", "speakers": ["神楽"]}])
        self.labels.write_text("invalid labels")
        self.overrides.write_text("invalid overrides")
        self.update("--speaker_labels", str(custom_labels), "--speaker_overrides", str(custom_overrides), curation=False)
        rows = read_jsonl(self.web / "episodes/0009/lines.jsonl")
        self.assertEqual([["桂小太郎"], []], [row["speakers"] for row in rows[:2]])
        self.assertEqual(["神楽"], rows[1]["speaker_labels"])
        validate(self.output, self.web, self.ids)

    def test_explicit_missing_speaker_files_fail_before_processing_writes(self):
        for flag in ("--speaker_labels", "--speaker_overrides"):
            before = self.snapshot()
            with self.subTest(flag=flag), self.assertRaisesRegex(ValueError, "speaker curation file not found"):
                self.update(flag, str(self.root / "missing.json"), curation=False)
            self.assertEqual(before, self.snapshot())

    def test_selected_update_preserves_evidence_ids_and_refreshes_views(self):
        before = self.snapshot()
        original_rows = read_jsonl(self.web / "episodes/0009/lines.jsonl")
        self.label_rows[0]["speakers"] = ["桂小太郎"]
        write_json(self.labels, {"schema_version": 1, "labels": self.label_rows})
        override = {"line_id": "E0009:ja-cc:0002:L01", "speakers": ["高杉"], "method": "manual",
                    "expected_text": "返事", "confidence": "high"}
        write_jsonl(self.overrides, [override])
        self.assertEqual(0, self.update("--episode", "9"))
        after = self.snapshot()
        for path, content in before.items():
            if "/tracks/" in path or "/align/" in path or path.startswith("curation/entry_ids/") or "dataset/episodes/0010/" in path:
                self.assertEqual(content, after[path], path)
        rows = read_jsonl(self.web / "episodes/0009/lines.jsonl")
        self.assertEqual([["桂小太郎"], ["高杉"]], [row["speakers"] for row in rows if row["kind"] == "dialogue"])
        changes = {row["line_id"]: row for row in read_jsonl(self.history)[0]["changes"]}
        self.assertEqual(2, len(changes))
        self.assertEqual(["桂"], changes["E0009:ja-cc:0001:L01"]["before"]["speakers"])
        self.assertEqual(["桂小太郎"], changes["E0009:ja-cc:0001:L01"]["after"]["speakers"])
        for old, new in zip(original_rows, rows):
            for key in ("uuid", "id", "text", "start_ms", "end_ms", "translations"):
                self.assertEqual(old[key], new[key], key)
        summary = json.loads((self.output / "episodes/0009/episode.json").read_text())
        self.assertEqual("original-full-build", summary["inputs"]["code_sha256"])
        self.assertEqual(2, summary["counts"]["resolved_speaker_lines"])
        decisions = json.loads((self.output / "episodes/0009/speakers.json").read_text())["decisions"]
        self.assertEqual(override, decisions[1]["review"])
        utterances = json.loads((self.output / "episodes/0009/utterances.json").read_text())["utterances"]
        self.assertEqual([["桂小太郎"], ["高杉"]], [unit["speakers"] for unit in utterances])
        catalog = {row["name"]: row for row in json.loads(self.characters.read_text())["characters"]}
        self.assertEqual([9, 10], catalog["高杉"]["episodes"])
        self.assertEqual("on", catalog["桂小太郎"]["website"])
        self.assertEqual([9, 10], catalog["坂本"]["episodes"])
        self.assertEqual({"name": "外部", "episodes": [99], "description": "keep manual metadata", "website": "on"}, catalog["外部"])
        self.assertNotIn(override["line_id"], {row["line_id"] for row in read_jsonl(self.web / "speaker_review.jsonl")})
        validate(self.output, self.web, self.ids)
        self.assertEqual(0, self.update("--episode", "9"))
        self.assertEqual(after, self.snapshot(), "a repeated update must be byte-identical")

    def test_validation_rejects_wrong_translation_even_with_updated_checksums(self):
        path = self.web / "episodes/0009/lines.jsonl"
        rows = read_jsonl(path)
        rows[0]["translations"]["zh"]["text"] = "incorrect translation copied from another line"
        write_jsonl(path, rows)
        manifest_path = self.web / "manifest.json"
        manifest = json.loads(manifest_path.read_text())
        next(row for row in manifest["episodes"] if row["episode"] == 9)["sha256"] = file_digest(path)
        write_json(manifest_path, manifest)
        with self.assertRaisesRegex(ValueError, "translation differs from saved line assignment"):
            validate(self.output, self.web, self.ids)

    def test_validation_rejects_duplicated_line_assignments(self):
        root = self.output / "episodes/0009"
        path = root / "align/ja-cc__zh-fansub.json"
        artifact = json.loads(path.read_text())
        artifact["links"][0]["line_assignments"].append(artifact["links"][0]["line_assignments"][0])
        write_json(path, artifact)
        summary = json.loads((root / "episode.json").read_text())
        summary["artifacts"]["align/ja-cc__zh-fansub.json"] = file_digest(path)
        write_json(root / "episode.json", summary)
        dataset_manifest = json.loads((self.output / "manifest.json").read_text())
        entries = [summary if row["episode"] == 9 else row for row in dataset_manifest["episodes"]]
        characters = json.loads(self.characters.read_text())
        with EntryRegistry(self.ids) as registry:
            save_dataset_manifest(self.output)
            export_web_dataset(self.output, self.web, registry, characters)
        with self.assertRaisesRegex(ValueError, "missing or duplicated line/target assignment"):
            validate(self.output, self.web, self.ids)

    def test_removed_override_returns_to_unresolved(self):
        key = "E0009:ja-cc:0002:L01"
        write_jsonl(self.overrides, [{"line_id": key, "speakers": ["高杉"], "expected_text": "返事"}])
        self.update()
        write_jsonl(self.overrides, [])
        self.update()
        rows = read_jsonl(self.web / "episodes/0009/lines.jsonl")
        self.assertEqual([], rows[1]["speakers"])
        self.assertEqual("unresolved", rows[1]["speaker_source"])
        validate(self.output, self.web, self.ids)

    def test_export_uses_saved_results_without_processing_or_applying_new_curation(self):
        before = self.snapshot()
        catalog = self.characters.read_bytes()
        write_jsonl(self.overrides, [{"line_id": "E0009:ja-cc:9999:L01", "speakers": ["高杉"]}])
        with ExitStack() as stack:
            for name in ("load_track", "build_episode", "discover_japanese", "discover_chinese", "alass_identity",
                         "speaker_decisions", "subtitle_utterances", "refresh_characters", "load_speaker_labels", "load_overrides"):
                stack.enter_context(patch("subtitle_dataset.cli." + name, side_effect=AssertionError("processing called: " + name)))
            stack.enter_context(redirect_stdout(io.StringIO()))
            self.assertEqual(0, run(self.args(command="export")))
            self.assertEqual(0, run(self.args(command="export")))
        self.assertEqual(before, self.snapshot())
        self.assertEqual(catalog, self.characters.read_bytes())
        self.assertFalse(self.history.exists())
        validate(self.output, self.web, self.ids)

    def test_export_preflight_rejects_modified_artifact_before_any_writes(self):
        (self.output / "episodes/0010/speakers.json").write_text("{}\n")
        before = self.snapshot()
        with self.assertRaisesRegex(ValueError, "saved artifacts missing or modified"):
            run(self.args(command="export"))
        self.assertEqual(before, self.snapshot())

    def test_export_rejects_stale_processing_manifest(self):
        path = self.output / "episodes/0010/episode.json"
        entry = json.loads(path.read_text())
        entry["counts"]["spoken_lines"] = 999
        write_json(path, entry)
        before = self.snapshot()
        with self.assertRaisesRegex(ValueError, "summaries differ"):
            run(self.args(command="export"))
        self.assertEqual(before, self.snapshot())

    def test_annotations_are_not_unresolved_speakers_or_character_dialogue(self):
        rows = read_jsonl(self.web / "episodes/0009/lines.jsonl")
        annotation = next(row for row in rows if row["kind"] == "annotation")
        self.assertEqual("（高杉の笑い声）", annotation["text"])
        self.assertNotIn(annotation["id"], {row["line_id"] for row in read_jsonl(self.web / "speaker_review.jsonl")})
        self.assertNotIn(annotation["id"], {row["line_id"] for row in read_jsonl(self.web / "character_index.jsonl")})
        counts = json.loads((self.web / "manifest.json").read_text())["counts"]
        self.assertEqual((6, 4, 2), (counts["public_entries"], counts["dialogue_entries"], counts["annotation_entries"]))
        validate(self.output, self.web, self.ids)

    def test_curated_annotation_updates_kind_views_and_can_be_reversed_without_new_ids(self):
        before = self.snapshot()
        original_rows = read_jsonl(self.web / "episodes/0009/lines.jsonl")
        self.label_rows[0]["type"] = "annotation"
        # A named sound may still establish character presence, but never speech.
        write_json(self.labels, {"schema_version": 1, "labels": self.label_rows})
        self.update("--episode", "9")
        after = self.snapshot()
        for path, content in before.items():
            if "/tracks/" in path or "/align/" in path or path.startswith("curation/entry_ids/") or "dataset/episodes/0010/" in path:
                self.assertEqual(content, after[path], path)
        rows = read_jsonl(self.web / "episodes/0009/lines.jsonl")
        for old, new in zip(original_rows, rows, strict=True):
            for key in ("uuid", "id", "text", "start_ms", "end_ms", "speaker_labels"):
                self.assertEqual(old[key], new[key], key)
        annotation, dialogue = rows[:2]
        self.assertEqual(("annotation", [], "annotation", {}, None),
                         tuple(annotation[key] for key in ("kind", "speakers", "speaker_source", "translations", "utterance_id")))
        self.assertEqual(("dialogue", [], "unresolved"),
                         tuple(dialogue[key] for key in ("kind", "speakers", "speaker_source")))
        self.assertEqual(("line", [], "你好"),
                         tuple(dialogue["translations"]["zh"][key] for key in ("scope", "shared_with", "text")))
        reading = json.loads((self.web / "frontend/episodes/0009/reading.json").read_text())
        self.assertEqual({"kind": "annotation", "members": [annotation["uuid"]]}, reading["items"][0])
        review = read_jsonl(self.web / "speaker_review.jsonl")
        self.assertNotIn(annotation["id"], {row["line_id"] for row in review})
        summary = json.loads((self.output / "episodes/0009/episode.json").read_text())
        self.assertEqual((1, 0, 1), tuple(summary["counts"][key] for key in
                         ("spoken_lines", "resolved_speaker_lines", "unresolved_speaker_lines")))
        change = read_jsonl(self.history)[-1]["changes"][0]
        self.assertEqual(annotation["id"], change["line_id"])
        self.assertEqual("annotation", change["after"]["source"])
        validate(self.output, self.web, self.ids)
        stable = self.snapshot()
        self.update("--episode", "9")
        self.assertEqual(stable, self.snapshot())
        self.assertEqual([], read_jsonl(self.history)[-1]["changes"])
        # export uses the saved classification even after curation is edited.
        self.label_rows[0]["type"] = "speaker"
        write_json(self.labels, {"schema_version": 1, "labels": self.label_rows})
        with redirect_stdout(io.StringIO()):
            run(self.args(command="export"))
        self.assertEqual(rows, read_jsonl(self.web / "episodes/0009/lines.jsonl"))
        self.update("--episode", "9")
        self.assertEqual(original_rows, read_jsonl(self.web / "episodes/0009/lines.jsonl"))
        validate(self.output, self.web, self.ids)

    def test_curated_annotation_conflicting_line_override_fails_before_writes(self):
        self.label_rows[0]["type"] = "annotation"
        write_json(self.labels, {"schema_version": 1, "labels": self.label_rows})
        write_jsonl(self.overrides, [{"line_id": "E0010:ja-cc:0001:L01", "speakers": ["桂"]}])
        before = self.snapshot()
        with self.assertRaisesRegex(ValueError, "non-spoken line"):
            self.update()
        self.assertEqual(before, self.snapshot())

    def test_speaker_review_can_create_and_split_candidates_without_changing_uuids(self):
        path = self.web / "frontend/episodes/0009/reading.json"
        before = {row["id"]: row["uuid"] for row in read_jsonl(self.web / "episodes/0009/lines.jsonl")}
        self.assertEqual(3, len(json.loads(path.read_text())["items"]))
        write_jsonl(self.overrides, [{"line_id": "E0009:ja-cc:0002:L01", "speakers": ["桂"]}])
        self.update("--episode", "9")
        self.assertEqual([{"kind": "dialogue", "members": [before["E0009:ja-cc:0001:L01"], before["E0009:ja-cc:0002:L01"]]}],
                         json.loads(path.read_text())["items"][:1])
        write_jsonl(self.overrides, [{"line_id": "E0009:ja-cc:0002:L01", "speakers": ["高杉"]}])
        self.update("--episode", "9")
        self.assertEqual(3, len(json.loads(path.read_text())["items"]))
        self.assertEqual(before, {row["id"]: row["uuid"] for row in read_jsonl(self.web / "episodes/0009/lines.jsonl")})
        validate(self.output, self.web, self.ids)

    def test_validator_rejects_unsafe_candidate_with_fresh_checksums(self):
        path = self.web / "frontend/episodes/0009/reading.json"
        data = json.loads(path.read_text())
        rows = read_jsonl(self.web / "episodes/0009/lines.jsonl")
        data["items"] = [{"kind": "dialogue", "members": [row["uuid"] for row in rows[:2]]},
                         {"kind": "annotation", "members": [rows[2]["uuid"]]}]
        write_json(path, data)
        manifest_path = self.web / "frontend/manifest.json"
        frontend = json.loads(manifest_path.read_text())
        frontend["episodes"][0]["sha256"] = file_digest(path)
        write_json(manifest_path, frontend)
        manifest_path = self.web / "manifest.json"
        manifest = json.loads(manifest_path.read_text())
        manifest["artifacts"]["frontend/manifest.json"] = file_digest(self.web / "frontend/manifest.json")
        write_json(manifest_path, manifest)
        with self.assertRaisesRegex(ValueError, "unsafe or stale reading items"):
            validate(self.output, self.web, self.ids)

    def test_validator_rejects_missing_duplicated_or_misordered_reading_members(self):
        path = self.web / "frontend/episodes/0009/reading.json"
        original = path.read_text()
        for mistake in ("missing", "duplicate", "order"):
            data = json.loads(original)
            if mistake == "missing":
                data["items"].pop()
            elif mistake == "duplicate":
                data["items"][1]["members"] = data["items"][0]["members"]
            else:
                data["items"][0], data["items"][1] = data["items"][1], data["items"][0]
            write_json(path, data)
            frontend_path = self.web / "frontend/manifest.json"
            frontend = json.loads(frontend_path.read_text())
            frontend["episodes"][0]["sha256"] = file_digest(path)
            write_json(frontend_path, frontend)
            manifest_path = self.web / "manifest.json"
            manifest = json.loads(manifest_path.read_text())
            manifest["artifacts"]["frontend/manifest.json"] = file_digest(frontend_path)
            write_json(manifest_path, manifest)
            with self.subTest(mistake=mistake), self.assertRaisesRegex(ValueError, "reading members"):
                validate(self.output, self.web, self.ids)

    def test_export_removes_replaced_generated_view_files(self):
        obsolete = self.web / "frontend/episodes/0009/groups.json"
        obsolete.write_text("obsolete generated data\n")
        with redirect_stdout(io.StringIO()):
            self.assertEqual(0, run(self.args(command="export")))
        self.assertFalse(obsolete.exists())
        self.assertTrue((obsolete.parent / "reading.json").is_file())
        validate(self.output, self.web, self.ids)

    def test_validation_is_an_independent_command(self):
        args = parse_args(["validate", "--output", str(self.output), "--web-output", str(self.web),
                           "--entry-registry", str(self.ids)])
        before = self.snapshot()
        with patch("subtitle_dataset.cli._configuration", side_effect=AssertionError("processing config loaded")), redirect_stdout(io.StringIO()):
            self.assertEqual(0, run(args))
        self.assertEqual(before, self.snapshot())

    def test_preflight_rejects_bad_later_override_without_partial_writes(self):
        for bad in ({"line_id": "E0010:ja-cc:9999:L01", "speakers": ["高杉"]},
                    {"line_id": "E0010:ja-cc:0002:L01", "speakers": ["高杉"], "expected_text": "wrong"}):
            with self.subTest(bad=bad):
                write_jsonl(self.overrides, [{"line_id": "E0009:ja-cc:0002:L01", "speakers": ["高杉"]}, bad])
                before, characters = self.snapshot(), self.characters.read_bytes()
                with self.assertRaises(ValueError):
                    self.update()
                self.assertEqual(before, self.snapshot())
                self.assertEqual(characters, self.characters.read_bytes())
                record = read_jsonl(self.history)[-1]
                self.assertEqual("failure", record["result"])
                self.assertEqual([], record["changes"])
                self.assertTrue(record["error"])

    def test_history_appends_success_noop_metadata_change_and_removal(self):
        key = "E0009:ja-cc:0002:L01"
        override = {"line_id": key, "speakers": ["桂"], "expected_text": "返事",
                    "method": "llm_consensus", "confidence": "medium"}
        write_jsonl(self.overrides, [override])
        self.update("--episode", "9")
        first_bytes = self.history.read_bytes()
        record = read_jsonl(self.history)[0]
        self.assertEqual("success", record["result"])
        self.assertEqual("update", record["operation"])
        self.assertEqual(0, datetime.fromisoformat(record["timestamp"].replace("Z", "+00:00")).utcoffset().total_seconds())
        self.assertEqual([{"line_id": key,
            "before": {"speakers": [], "source": "unresolved", "speaker_labels": [], "unresolved_speaker_labels": [],
                       "translations": {"zh-fansub": {"cue_ids": ["E0009:zh-fansub:000001"], "method": "shared"}}},
            "after": {"speakers": ["桂"], "source": "override", "speaker_labels": ["桂"], "unresolved_speaker_labels": [],
                      "translations": {"zh-fansub": {"cue_ids": ["E0009:zh-fansub:000001"], "method": "shared"}},
                      "confidence": "medium", "method": "llm_consensus"}}], record["changes"])
        self.update("--episode", "9")
        self.assertTrue(self.history.read_bytes().startswith(first_bytes))
        self.assertEqual([], read_jsonl(self.history)[1]["changes"])
        override["confidence"] = "high"
        write_jsonl(self.overrides, [override])
        self.update("--episode", "9")
        change = read_jsonl(self.history)[2]["changes"][0]
        self.assertEqual(change["before"]["speakers"], change["after"]["speakers"])
        self.assertEqual(("medium", "high"), (change["before"]["confidence"], change["after"]["confidence"]))
        override["method"] = "manual"
        write_jsonl(self.overrides, [override])
        self.update("--episode", "9")
        change = read_jsonl(self.history)[3]["changes"][0]
        self.assertEqual(("llm_consensus", "manual"), (change["before"]["method"], change["after"]["method"]))
        write_jsonl(self.overrides, [])
        self.update("--episode", "9")
        records = read_jsonl(self.history)
        self.assertEqual(5, len(records))
        self.assertEqual({"speakers": [], "source": "unresolved", "speaker_labels": [], "unresolved_speaker_labels": [],
                          "translations": {"zh-fansub": {"cue_ids": ["E0009:zh-fansub:000001"], "method": "shared"}}},
                         records[4]["changes"][0]["after"])
        validate(self.output, self.web, self.ids)

    def test_history_failure_includes_only_speaker_writes_that_completed(self):
        write_jsonl(self.overrides, [
            {"line_id": f"E{episode:04d}:ja-cc:0002:L01", "speakers": ["高杉"]} for episode in (9, 10)
        ])

        def fail_utterances(path, value):
            if path.name == "utterances.json":
                raise OSError("simulated utterance write failure")
            return write_json(path, value)

        with patch("subtitle_dataset.cli.write_json", side_effect=fail_utterances):
            with self.assertRaisesRegex(OSError, "utterance write failure"):
                self.update()
        record = read_jsonl(self.history)[0]
        self.assertEqual("failure", record["result"])
        self.assertIn("utterance write failure", record["error"])
        self.assertEqual(["E0009:ja-cc:0002:L01"], [row["line_id"] for row in record["changes"]])
        for episode, expected in ((9, ["高杉"]), (10, [])):
            decisions = json.loads((self.output / f"episodes/{episode:04d}/speakers.json").read_text())["decisions"]
            self.assertEqual(expected, decisions[1]["speakers"])

    def test_publication_failure_is_not_logged_as_success(self):
        write_jsonl(self.overrides, [{"line_id": "E0009:ja-cc:0002:L01", "speakers": ["高杉"]}])
        with patch("subtitle_dataset.cli.export_web_dataset", side_effect=RuntimeError("simulated publication failure")):
            with self.assertRaisesRegex(RuntimeError, "publication failure"):
                self.update()
        record = read_jsonl(self.history)[0]
        self.assertEqual("failure", record["result"])
        self.assertEqual(1, len(record["changes"]))
        self.assertIn("publication failure", record["error"])
        # Processing finished: export alone repairs web publication, without
        # rerunning the update or changing its failure audit record.
        with redirect_stdout(io.StringIO()):
            self.assertEqual(0, run(self.args(command="export")))
        self.assertEqual(1, len(read_jsonl(self.history)))
        validate(self.output, self.web, self.ids)

    def test_log_write_failure_preserves_original_update_error(self):
        write_jsonl(self.overrides, [{"line_id": "E0009:ja-cc:0002:L01", "speakers": ["高杉"], "expected_text": "wrong"}])
        errors = io.StringIO()
        with redirect_stderr(errors), patch("subtitle_dataset.cli.append_jsonl", side_effect=OSError("log unavailable")):
            with self.assertRaisesRegex(ValueError, "text no longer matches"):
                self.update()
        self.assertIn("log unavailable", errors.getvalue())

    def test_damaged_saved_artifact_requires_normal_build(self):
        path = self.output / "episodes/0010/align/ja-cc__zh-fansub.json"
        path.write_text("{}\n")
        before = self.snapshot()
        with self.assertRaisesRegex(ValueError, "normal build"):
            self.update()
        self.assertEqual(before, self.snapshot())

    def test_missing_uuid_binding_is_not_reallocated(self):
        path = self.ids / "0009.jsonl"
        records = read_jsonl(path)
        records[0]["line_id"] = None  # UUID still exists, but its source binding was lost.
        write_jsonl(path, records)
        before = self.snapshot()
        with self.assertRaisesRegex(ValueError, "UUID bindings"):
            self.update()
        self.assertEqual(before, self.snapshot())

    def test_missing_annotation_uuid_binding_is_not_reallocated_on_export(self):
        path = self.ids / "0009.jsonl"
        records = read_jsonl(path)
        annotation = next(row for row in records if row["line_id"] == "E0009:ja-cc:0003:L01")
        annotation["line_id"] = None
        write_jsonl(path, records)
        before = self.snapshot()
        with self.assertRaisesRegex(ValueError, "UUID bindings"):
            run(self.args(command="export"))
        self.assertEqual(before, self.snapshot())

    def test_missing_saved_episode_and_cli_selection(self):
        with self.assertRaisesRegex(ValueError, "no saved episode"):
            self.update("--episode", "11")
        self.assertEqual("update", parse_args(["update"]).command)
        self.assertTrue(parse_args(["build", "--all"]).all)
        with redirect_stderr(io.StringIO()):
            for argv in ([], ["--update-speakers"], ["--all"], ["build"], ["update", "--jobs", "2"],
                         ["export", "--episode", "9"], ["collect-speakers", "--update-speakers"], ["export", "--speaker_labels"],
                         ["validate", "--speaker_overrides"], ["collect-speakers", "--speaker_labels"]):
                with self.subTest(argv=argv), self.assertRaises(SystemExit):
                    parse_args(argv)
