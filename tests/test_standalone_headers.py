"""Corpus header evidence changes labels and presentation, never speech identities."""

import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from subtitle_dataset.cli import save_dataset_manifest
from subtitle_dataset.io import envelope, file_digest, write_json
from subtitle_dataset.validate import validate
from subtitle_dataset.export import export_web_dataset, header_bindings, reading_items, reading_source_order, source_rows, web_lines
from subtitle_dataset.identities import EntryRegistry
from subtitle_dataset.models import Cue, Line, Track
from subtitle_dataset.pipeline import REFERENCE, alignment_input_fingerprint, build_episode, load_track, select_track
from subtitle_dataset.speakers import scan_speaker_headers, speaker_decisions


class StandaloneHeaderTests(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.root = Path(self.folder.name)

    def source(self, name, text):
        path = self.root / name
        path.write_text(text, encoding="utf-8")
        return path

    def track(self, text, headers=frozenset()):
        return load_track(self.source("sample.srt", text), 9, REFERENCE, speaker_headers=headers)

    def test_first_pass_uses_other_episodes_without_writing_an_inventory(self):
        source = self.source("one.srt", "1\n00:00:01,000 --> 00:00:03,000\n（桂）\n誰だ？\n")
        evidence = self.source("two.srt", "1\n00:00:01,000 --> 00:00:03,000\n（桂）こっちだ\n")
        sources = {9: ("S01E09", source), 10: ("S01E10", evidence)}
        before = {p.name: p.read_bytes() for p in self.root.iterdir()}
        headers = scan_speaker_headers(sources, {})
        self.assertEqual(frozenset({"桂"}), headers)
        track = load_track(source, 9, REFERENCE, speaker_headers=headers)
        header, dialogue = track.cues[0].lines
        self.assertEqual(("E0009:ja-cc:0001:L02", "誰だ？", "桂", header.id),
                         (dialogue.id, dialogue.text, dialogue.label.raw, dialogue.header_line_id))
        # Recognizing a marker does not invent a reviewed canonical name.
        decision = speaker_decisions(track, {})[0]
        self.assertEqual(([], "unresolved"), (decision["speakers"], decision["source"]))
        self.assertEqual(before, {p.name: p.read_bytes() for p in self.root.iterdir()})

    def test_reviewed_types_override_inline_evidence_and_joint_markers_need_every_member(self):
        path = self.source("one.srt", "1\n00:00:01,000 --> 00:00:03,000\n（桂・高杉）\n台詞\n\n"
                           "2\n00:00:03,000 --> 00:00:04,000\n（新八）\n返事\n\n"
                           "3\n00:00:05,000 --> 00:00:06,000\n（桂）一\n（高杉）二\n")
        sources = {9: ("S01E09", path)}
        labels = {"新八": {"type": "speaker", "speakers": ["志村新八"]}}
        self.assertEqual(frozenset({"桂・高杉", "新八"}), scan_speaker_headers(sources, labels))
        labels["高杉"] = {"type": "annotation", "speakers": []}
        self.assertEqual(frozenset({"新八"}), scan_speaker_headers(sources, labels))
        # An unreviewed component with no inline evidence is insufficient.
        labels["新八"] = {"type": None, "speakers": []}
        self.assertEqual(frozenset(), scan_speaker_headers(sources, labels))

    def test_wrapped_dialogue_keeps_raw_text_identity_and_roundtrips_header_provenance(self):
        text = "1\n00:00:01,000 --> 00:00:03,000\n<font color=white>（無線：土方）</font>\n一行目\n二行目\n"
        old, new = self.track(text), self.track(text, frozenset({"無線：土方"}))
        self.assertEqual(old.cues[0].source, new.cues[0].source)
        self.assertEqual(old.cues[0].lines[1].id, new.cues[0].lines[1].id)
        self.assertEqual(old.cues[0].lines[1].raw, new.cues[0].lines[1].raw)
        self.assertEqual("一行目\n二行目", new.cues[0].lines[1].text)
        self.assertEqual(new.to_dict(), Track.from_dict(new.to_dict()).to_dict())
        labels = {"無線：土方": {"type": "speaker", "speakers": ["土方十四郎"]}}
        decision = speaker_decisions(new, {}, labels)[0]
        self.assertEqual((["土方十四郎"], "無線"), (decision["speakers"], decision["channel"]))

    def test_headers_stop_at_cue_boundaries_other_markers_and_songs(self):
        cases = [
            ("（桂）\n\n2\n00:00:03,000 --> 00:00:04,000\n返事", []),
            ("（不明）\n返事", []),
            ("（桂）\n（足音）\n返事", []),
            ("（桂）\n（高杉）返事", []),
            ("（桂）", []),
            ("♪（桂）\n歌詞", []),
            ("（桂）\n（高杉）\n返事", ["高杉"]),
        ]
        for body, expected in cases:
            with self.subTest(body=body):
                track = self.track("1\n00:00:01,000 --> 00:00:02,000\n" + body + "\n", frozenset({"桂", "高杉"}))
                labels = [line.label.raw for cue in track.cues for line in cue.lines if line.header_line_id]
                self.assertEqual(expected, labels)

    def test_hidden_header_uuid_bindings_survive_hiding_and_restoring(self):
        text = "1\n00:00:01,000 --> 00:00:03,000\n（桂）\n誰だ？\n"
        old, new = self.track(text), self.track(text, frozenset({"桂"}))
        with EntryRegistry(self.root / "ids") as registry:
            original = registry.assign(9, source_rows(old))
            before = (self.root / "ids/0009.jsonl").read_bytes()
            visible = registry.assign(9, source_rows(new), hidden=header_bindings(new))
            self.assertEqual([original[1]["uuid"]], [row["uuid"] for row in visible])
            self.assertEqual(before, (self.root / "ids/0009.jsonl").read_bytes())
            self.assertEqual(original, registry.assign(9, source_rows(old)))
            wrong = {next(iter(header_bindings(new))): "changed header text"}
            with self.assertRaisesRegex(ValueError, "hidden header text changed"):
                registry.assign(9, source_rows(new), hidden=wrong)
            self.assertEqual(before, (self.root / "ids/0009.jsonl").read_bytes())

    def test_known_headers_do_not_interrupt_same_speaker_shared_translation_groups(self):
        reference = self.track("1\n00:00:01,000 --> 00:00:02,000\n（桂）一\n\n"
                               "2\n00:00:02,000 --> 00:00:03,000\n（桂）\n二\n", frozenset({"桂"}))
        labels = {"桂": {"type": "speaker", "speakers": ["桂"]}}
        target = Track("zh", "zh", "target", "ass", None, (Cue("zh1", 1000, 3000, (Line("zh1:L01", "一二", "一二"),), "dialogue"),))
        refs = [line.id for cue in reference.cues for line in cue.lines if line.text]
        link = {"id": "A1", "status": "aligned", "confidence": 1.0,
                "line_assignments": [{"reference": refs, "target": ["zh1"]}]}
        rows = web_lines(9, reference, (target,), [{"links": [link]}], speaker_decisions(reference, {}, labels))
        with EntryRegistry(self.root / "ids") as registry:
            rows = registry.assign(9, rows, hidden=header_bindings(reference))
        self.assertEqual([{"kind": "dialogue", "members": [row["uuid"] for row in rows]}],
                         reading_items(rows, reading_source_order(reference)))

    def test_update_rejects_reclassifying_an_attached_header_until_rebuild(self):
        text = "1\n00:00:01,000 --> 00:00:03,000\n（桂）\n誰だ？\n"
        old = self.track(text, frozenset({"桂"}))
        labels = {"桂": {"type": "annotation", "speakers": []}}
        with self.assertRaisesRegex(ValueError, "run build with --speaker_labels"):
            speaker_decisions(old, {}, labels)
        path = self.source("sample.srt", text)
        headers = scan_speaker_headers({9: ("S01E09", path)}, labels)
        rebuilt = load_track(path, 9, REFERENCE, speaker_headers=headers)
        rows = web_lines(9, rebuilt, (), [], speaker_decisions(rebuilt, {}, labels))
        self.assertEqual([("annotation", "（桂）"), ("dialogue", "誰だ？")], [(r["kind"], r["text"]) for r in rows])
        self.assertEqual([], rows[1]["speaker_labels"])

    def test_saved_header_provenance_is_validated_with_fresh_checksums(self):
        reference = self.track("1\n00:00:01,000 --> 00:00:03,000\n（桂）\n誰だ？\n", frozenset({"桂"}))
        for mistake, error in ((None, None), ("pointer", "invalid standalone speaker header"),
                               ("provenance", "standalone header provenance drift")):
            with self.subTest(mistake=mistake):
                root = self.root / str(mistake)
                output, web, ids = root / "dataset", root / "web", root / "ids"
                episode = output / "episodes/0009"
                data = reference.to_dict()
                if mistake == "pointer":
                    data["cues"][0]["lines"][1]["header_line_id"] = "missing"
                track = Track.from_dict(data)
                decisions = speaker_decisions(track, {})
                from subtitle_dataset.speakers import subtitle_utterances
                fingerprint = "fixture"
                for name, value in {
                    "tracks/ja-cc.json": envelope("track", fingerprint, track=track.to_dict(), selection=None),
                    "speakers.json": envelope("speakers", fingerprint, decisions=decisions),
                    "utterances.json": envelope("utterances", fingerprint, utterances=subtitle_utterances(track, decisions)),
                }.items():
                    write_json(episode / name, value)
                summary = envelope("episode", fingerprint, episode=9, netflix_episode="S01E09",
                    reference_track="ja-cc", target_tracks=[], parse_issues=[],
                    inputs={"speaker_labels": {}, "overrides": {}, "speaker_headers": [] if mistake == "provenance" else ["桂"]},
                    counts={"spoken_lines": 1, "resolved_speaker_lines": 0, "unresolved_speaker_lines": 1},
                    artifacts={str(p.relative_to(episode)): file_digest(p) for p in episode.rglob("*.json")})
                write_json(episode / "episode.json", summary)
                save_dataset_manifest(output)
                with EntryRegistry(ids) as registry:
                    export_web_dataset(output, web, registry, {"schema_version": 1, "characters": []})
                if error:
                    with self.assertRaisesRegex(ValueError, error):
                        validate(output, web, ids)
                else:
                    self.assertEqual(1, validate(output, web, ids)["spoken_lines"])

    def test_label_attachment_reuses_alignment_without_synchronizing_again(self):
        text = "1\n00:00:01,000 --> 00:00:03,000\n（桂）\n誰だ？\n"
        old, new = self.track(text), self.track(text, frozenset({"桂"}))
        target = Track("zh", "zh", "target", "srt", None, (Cue("zh1", 1000, 3000, (Line("zh1:L01", "谁", "谁"),), "dialogue"),))
        selection = select_track(target)
        with patch("subtitle_dataset.pipeline.alass_identity", return_value={"name": "fixture"}):
            fingerprint = alignment_input_fingerprint(old, target, selection)
            self.assertEqual(fingerprint, alignment_input_fingerprint(new, target, selection))
            cached = {"alignment_input_fingerprint": fingerprint,
                      "timing": {"corrected_times": {"zh1": [1000, 3000]}},
                      "links": [{"id": "cached", "reference": [new.cues[0].id], "target": ["zh1"],
                                 "status": "aligned", "confidence": 1., "cost": 0.,
                                 "line_assignments": [{"reference": [new.cues[0].lines[1].id], "target": ["zh1"], "method": "direct"}]}]}
            with patch("subtitle_dataset.pipeline.alignment_artifact", side_effect=AssertionError("alignment recomputed")):
                result = build_episode(9, new, (target,), {}, {target.id: cached})
            self.assertEqual(cached, result["alignments"][0])


if __name__ == "__main__":
    unittest.main()
