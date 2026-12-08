"""Reviewed aliases, physical-line boundaries, and repeatable label collection."""

import json
import tempfile
import unittest
from pathlib import Path
from uuid import uuid4

from subtitle_dataset.export import rebuild_indexes
from subtitle_dataset.conventions import interpret_ja_cc
from subtitle_dataset.export import web_lines
from subtitle_dataset.identities import EntryRegistry
from subtitle_dataset.io import write_json, write_jsonl
from subtitle_dataset.models import Cue, Label, Line, Track
from subtitle_dataset.parsers import read_srt
from subtitle_dataset.speakers import collect_speaker_labels, load_speaker_labels, refresh_characters, speaker_decisions, speaker_label_keys


class SpeakerRegistryTests(unittest.TestCase):
    def test_joint_marker_collects_unreviewed_individual_names(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            source, labels_path = root / "sample.srt", root / "labels.json"
            source.write_text('1\n00:00:01,000 --> 00:00:02,000\n（銀時・月詠）ハーッ！\n', encoding="utf-8")
            write_json(labels_path, {"schema_version": 1, "labels": [
                {"label": "銀時・月詠", "type": None, "speakers": []},
                {"label": "銀時", "type": "speaker", "speakers": ["坂田銀時"]},
            ]})
            collect_speaker_labels({9: ("S01E09", source)}, labels_path)
            labels = load_speaker_labels(labels_path)
            self.assertEqual({"銀時", "月詠"}, set(labels))
            self.assertEqual(["坂田銀時"], labels["銀時"]["speakers"])
            self.assertIsNone(labels["月詠"]["type"])
            self.assertEqual([], labels["月詠"]["speakers"])
            for entry in labels.values():
                self.assertEqual(1, entry["occurrences"]["inline"])
                self.assertEqual("（銀時・月詠）ハーッ！", entry["examples"][0]["raw"])
            self.assertEqual(("無線：銀時", "無線：月詠"), speaker_label_keys("無線：銀時･月詠"))
            self.assertEqual(("２人",), speaker_label_keys("２人"))
            self.assertEqual(("銀時(ぎんとき)", "月詠"), speaker_label_keys("銀時(ぎんとき)・月詠"))

    def test_joint_speakers_keep_one_entry_and_uuid(self):
        line = Line("E0009:ja-cc:0001:L01", "ハーッ！", "（銀時・月詠）ハーッ！",
                    Label("銀時・月詠", "speaker", ("銀時", "月詠")))
        track = Track("ja-cc", "ja", "reference", "srt", "ja_cc", (
            Cue("E0009:ja-cc:0001", 1000, 2000, (line,), "dialogue"),
        ))
        labels = {"銀時": {"type": "speaker", "speakers": ["坂田銀時"]}}
        unresolved = speaker_decisions(track, {}, labels)
        self.assertEqual(["坂田銀時"], unresolved[0]["speakers"])
        self.assertEqual(["月詠"], unresolved[0]["unresolved_speaker_labels"])
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            with EntryRegistry(root / "ids") as registry:
                first = registry.assign(9, web_lines(9, track, (), [], unresolved))
                labels["月詠"] = {"type": "speaker", "speakers": ["月詠"]}
                decisions = speaker_decisions(track, {}, labels)
                exported = registry.assign(9, web_lines(9, track, (), [], decisions))
            self.assertEqual(1, len(exported))
            self.assertEqual(["坂田銀時", "月詠"], exported[0]["speakers"])
            self.assertEqual(first[0]["uuid"], exported[0]["uuid"])
            write_jsonl(root / "episodes/0009/lines.jsonl", exported)
            self.assertEqual(["銀時", "月詠"], exported[0]["speaker_labels"])
            counts = rebuild_indexes(root / "dataset", root, [{"episode": 9}], {"characters": [
                {"name": name, "episodes": [9]} for name in ("坂田銀時", "月詠")]})
            self.assertEqual((1, 2), (counts["public_entries"], counts["character_references"]))
            refs = [json.loads(row) for row in (root / "character_index.jsonl").read_text().splitlines()]
            self.assertEqual({exported[0]["uuid"]}, {row["uuid"] for row in refs})
            labels["月詠"]["speakers"] = ["坂田銀時"]
            self.assertEqual(["坂田銀時"], speaker_decisions(track, {}, labels)[0]["speakers"])

    def test_collection_preserves_reviews_and_keeps_layouts_separate(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            source, labels_path = root / "sample.srt", root / "labels.json"
            source.write_text(
                '1\n00:00:01,000 --> 00:00:03,000\n<font color="japanese">（妙）こんにちは</font>\n\n'
                '2\n00:00:04,000 --> 00:00:06,000\n♪（妙）\n歌詞\n\n'
                '3\n00:00:07,000 --> 00:00:09,000\n（拍手）\n', encoding="utf-8",
            )
            sources = {9: ("S01E09", source)}
            progress = collect_speaker_labels(sources, labels_path)
            self.assertEqual(2, progress["unreviewed_labels"])
            labels = load_speaker_labels(labels_path)
            self.assertEqual({"inline": 1, "standalone": 1}, labels["妙"]["occurrences"])
            self.assertEqual({"inline", "standalone"}, {row["layout"] for row in labels["妙"]["examples"]})
            self.assertEqual("E0009:ja-cc:0002:L01", labels["妙"]["examples"][1]["line_id"])
            labels["妙"].update(type="speaker", speakers=["志村妙"])
            labels["拍手"].update(type="annotation")
            write_json(labels_path, {"schema_version": 1, "labels": list(labels.values())})
            progress = collect_speaker_labels(sources, labels_path)
            self.assertEqual((2, 0, 1), (progress["reviewed_labels"], progress["unreviewed_labels"], progress["canonical_names"]))
            first = labels_path.read_bytes()
            collect_speaker_labels(sources, labels_path)
            self.assertEqual(first, labels_path.read_bytes())
            source.write_text('1\n00:00:01,000 --> 00:00:03,000\n（お妙）こんにちは\n', encoding="utf-8")
            progress = collect_speaker_labels(sources, labels_path)
            self.assertEqual((1, 2), (progress["new_labels"], progress["inactive_labels"]))
            self.assertEqual(["志村妙"], load_speaker_labels(labels_path)["妙"]["speakers"])
            with self.assertRaisesRegex(ValueError, "no Japanese source"):
                collect_speaker_labels({}, labels_path)

    def test_canonical_aliases_overrides_and_no_standalone_inheritance(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "sample.srt"
            path.write_text(
                '1\n00:00:01,000 --> 00:00:02,000\n（妙）一\n\n'
                '2\n00:00:03,000 --> 00:00:04,000\n（お妙）二\n\n'
                '3\n00:00:05,000 --> 00:00:06,000\n（妙）\n三\n\n'
                '4\n00:00:07,000 --> 00:00:08,000\n（無線：土方）四\n\n'
                '5\n00:00:09,000 --> 00:00:10,000\n（拍手）五\n\n'
                '6\n00:00:11,000 --> 00:00:12,000\n（２人）六\n', encoding="utf-8",
            )
            track = Track("ja-cc", "ja", "reference", "srt", "ja_cc", interpret_ja_cc(read_srt(path, "E0009:ja-cc")))
        labels = {marker: {"type": "speaker", "speakers": ["志村妙"]} for marker in ("妙", "お妙")}
        labels["無線：土方"] = {"type": "speaker", "speakers": ["土方十四郎"]}
        labels["拍手"] = {"type": "annotation", "speakers": []}
        labels["２人"] = {"type": "group", "speakers": ["志村妙", "土方十四郎"]}
        self.assertTrue(all(not row["speakers"] for row in speaker_decisions(track, {})))
        decisions = speaker_decisions(track, {}, labels)
        self.assertEqual([["志村妙"], ["志村妙"], [], ["土方十四郎"], [], ["志村妙", "土方十四郎"]],
                         [row["speakers"] for row in decisions])
        self.assertEqual("E0009:ja-cc:0003:L02", decisions[2]["line_id"])
        self.assertEqual("無線", decisions[3]["channel"])
        override = {decisions[0]["line_id"]: {"speakers": ["坂田銀時"], "expected_text": "一"}}
        labels["坂田銀時"] = {"type": "speaker", "speakers": ["坂田銀時"]}
        overridden = speaker_decisions(track, override, labels)[0]
        self.assertEqual((["坂田銀時"], "override"), (overridden["speakers"], overridden["source"]))

    def test_invalid_classifications_are_rejected(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "labels.json"
            for kind, names in ((None, ["妙"]), ("speaker", []),
                                ("speaker", ["妙", "妙"]), ("speaker", [" 妙"]), ("sound", [])):
                with self.subTest(kind=kind, names=names):
                    write_json(path, {"schema_version": 1, "labels": [{"label": "妙", "type": kind, "speakers": names}]})
                    with self.assertRaises(ValueError):
                        load_speaker_labels(path)

    def test_character_catalog_counts_lines_and_distinct_episodes(self):
        with tempfile.TemporaryDirectory() as folder:
            output = Path(folder)
            entries = [{"episode": 9}, {"episode": 10}]
            for episode, names_by_line in ((9, [["志村妙"], ["志村妙", "坂田銀時"], []]), (10, [["志村妙"]])):
                write_jsonl(output / f"episodes/{episode:04d}/lines.jsonl", [
                    {"uuid": str(uuid4()), "id": f"{episode}:{index}", "cue_id": f"cue:{index}",
                     "track_id": "ja-cc", "kind": "dialogue", "episode": episode, "start_ms": index, "end_ms": index + 1,
                     "speakers": names, "speaker_labels": ["志村妙"] if index == 2 else [],
                     **({"unresolved_speaker_labels": ["志村妙"]} if index == 2 else {})}
                    for index, names in enumerate(names_by_line)
                ])
            counts = rebuild_indexes(output / "dataset", output, entries, {"characters": [
                {"name": "坂本", "website": "on", "episodes": [9]},
                {"name": "坂田銀時", "episodes": []}, {"name": "志村妙", "episodes": []},
            ]})
            catalog = json.loads((output / "characters.json").read_text())
            self.assertEqual({"count": 3, "characters": [
                {"name": "坂本", "line_count": 0, "episode_count": 0, "episodes": [], "marker_episodes": [9]},
                {"name": "坂田銀時", "line_count": 1, "episode_count": 1, "episodes": [9], "marker_episodes": []},
                {"name": "志村妙", "line_count": 3, "episode_count": 2, "episodes": [9, 10], "marker_episodes": []},
            ]}, catalog)
            self.assertEqual(3, counts["canonical_characters"])
            self.assertEqual(1, counts["unresolved_lines"])
            options = json.loads((output / "speaker_index.json").read_text())["options"]
            self.assertEqual(4, next(row["line_count"] for row in options if row["text"] == "志村妙"))

    def test_character_presence_includes_named_annotation_without_assigning_dialogue(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            source = root / "sample.srt"
            source.write_text('1\n00:00:01,000 --> 00:00:03,000\n（桂の笑い声）\n台詞\n', encoding="utf-8")
            labels_path = root / "labels.json"
            write_json(labels_path, {"schema_version": 1, "labels": [
                {"label": "桂の笑い声", "type": "annotation", "speakers": ["桂"]},
            ]})
            labels = load_speaker_labels(labels_path)
            characters_path = root / "characters.json"
            write_json(characters_path, {"schema_version": 1, "characters": [{"name": "桂", "note": "keep this", "episodes": []}]})
            catalog = refresh_characters({9: ("S01E09", source)}, labels, {}, characters_path)
            self.assertEqual([{"name": "桂", "note": "keep this", "website": "on", "episodes": [9]}], catalog["characters"])
            track = Track("ja-cc", "ja", "reference", "srt", "ja_cc", interpret_ja_cc(read_srt(source, "E0009:ja-cc")))
            self.assertEqual([], speaker_decisions(track, {}, labels)[0]["speakers"])
            exported = web_lines(9, track, (), [], speaker_decisions(track, {}, labels))
            self.assertEqual("annotation", exported[0]["kind"])
            self.assertEqual(["桂の笑い声"], exported[0]["speaker_labels"])
            self.assertEqual([], exported[1]["speaker_labels"])


if __name__ == "__main__":
    unittest.main()
