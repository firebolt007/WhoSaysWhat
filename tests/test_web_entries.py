"""Annotation export and complete UUID-only reading views preserve atomic evidence."""

import copy
import tempfile
import unittest
from pathlib import Path

from subtitle_dataset.export import reading_items, web_lines
from subtitle_dataset.identities import EntryRegistry
from subtitle_dataset.pipeline import REFERENCE, load_track
from subtitle_dataset.speakers import speaker_decisions


def rows(speakers=("桂", "桂"), kind="dialogue"):
    ids = [f"E0003:ja-cc:{i:04d}:L01" for i in range(1, len(speakers) + 1)]
    return [{
        "id": key, "uuid": f"00000000-0000-4000-8000-{i:012d}", "kind": kind,
        "start_ms": i * 1000, "end_ms": (i + 1) * 1000, "speakers": [name] if name else [],
        "translations": {"zh": {
            "scope": "alignment_group", "alignment_id": "A-parent", "track_id": "zh-fansub",
            "cue_ids": ["zh1"], "shared_with": [other for other in ids if other != key],
        }} if kind == "dialogue" else {},
    } for i, (key, name) in enumerate(zip(ids, speakers), 1)]


def singletons(data):
    return [{"kind": row["kind"], "members": [row["uuid"]]} for row in data]


class WebEntryTests(unittest.TestCase):
    def test_annotations_in_mixed_cues_are_exported_without_speaker_inheritance(self):
        source = """1
00:00:01,000 --> 00:00:02,000
<font color="white">（足音）</font>

2
00:00:02,000 --> 00:00:04,000
（桂）
誰だ？

3
00:00:04,000 --> 00:00:05,000
（桂）こっちだ

4
00:00:05,000 --> 00:00:06,000
♪ 歌詞
"""
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "sample.srt"
            path.write_text(source, encoding="utf-8")
            reference = load_track(path, 3, REFERENCE)
            decisions = speaker_decisions(reference, {}, {"桂": {"type": "speaker", "speakers": ["桂"]}})
            exported = web_lines(3, reference, (), [], decisions)
            self.assertEqual(["annotation", "annotation", "dialogue", "dialogue"], [row["kind"] for row in exported])
            self.assertEqual(["（足音）", "（桂）", "誰だ？", "こっちだ"], [row["text"] for row in exported])
            self.assertEqual([], exported[2]["speakers"])
            self.assertEqual(["桂"], exported[3]["speakers"])
            for row in exported[:2]:
                self.assertEqual({}, row["translations"])
                self.assertEqual([], row["speakers"])
                self.assertIsNone(row["utterance_id"])
            with EntryRegistry(Path(folder) / "ids") as registry:
                old = registry.assign(3, [row for row in exported if row["kind"] == "dialogue"])
                new = registry.assign(3, exported)
                self.assertEqual({row["id"]: row["uuid"] for row in old},
                                 {row["id"]: row["uuid"] for row in new if row["kind"] == "dialogue"})
                self.assertEqual(4, len({row["uuid"] for row in new}))
                self.assertEqual(new, registry.assign(3, exported))

    def test_joint_marker_requires_all_members_to_be_annotations(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "sample.srt"
            path.write_text("1\n00:00:01,000 --> 00:00:02,000\n（足音・拍手）コツコツ\n", encoding="utf-8")
            reference = load_track(path, 3, REFERENCE)
        labels = {"足音": {"type": "annotation", "speakers": []}}
        for second_type, expected in ((None, "dialogue"), ("speaker", "dialogue"), ("annotation", "annotation")):
            labels["拍手"] = {"type": second_type, "speakers": ["桂"] if second_type == "speaker" else []}
            decisions = speaker_decisions(reference, {}, labels)
            row = web_lines(3, reference, (), [], decisions)[0]
            with self.subTest(second_type=second_type):
                self.assertEqual(expected, row["kind"])
                self.assertEqual("コツコツ", row["text"])
                self.assertEqual(["桂"] if second_type == "speaker" else [], row["speakers"])

    def test_all_shared_members_reclassified_as_annotation_have_no_translation(self):
        from subtitle_dataset.models import Cue, Label, Line, Track
        from subtitle_dataset.speakers import subtitle_utterances
        reference = Track("ja", "ja", "reference", "srt", "ja_cc", (
            Cue("ja1", 1000, 2000, (Line("ja1:L01", "コツ", "（足音）コツ", Label("足音", "speaker")),), "dialogue"),
            Cue("ja2", 2000, 3000, (Line("ja2:L01", "コツ", "（足音）コツ", Label("足音", "speaker")),), "dialogue"),
        ))
        target = Track("zh", "zh", "target", "ass", None, (
            Cue("zh1", 1000, 3000, (Line("zh1:L01", "脚步声", "脚步声"),), "dialogue"),
        ))
        link = {"id": "A1", "status": "aligned", "confidence": 1.0, "line_assignments": [
            {"reference": ["ja1:L01", "ja2:L01"], "target": ["zh1"]},
        ]}
        decisions = speaker_decisions(reference, {}, {"足音": {"type": "annotation", "speakers": []}})
        rows = web_lines(3, reference, (target,), [{"links": [link]}], decisions)
        self.assertEqual(["annotation", "annotation"], [row["kind"] for row in rows])
        self.assertTrue(all(row["translations"] == {} for row in rows))
        self.assertEqual([], subtitle_utterances(reference, decisions))

    def test_consecutive_annotations_form_one_uuid_only_candidate(self):
        data = rows((None, None, None), "annotation")
        self.assertEqual([{"kind": "annotation", "members": [row["uuid"] for row in data]}],
                         reading_items(data, [row["id"] for row in data]))

    def test_same_confirmed_speaker_and_shared_assignment_can_group(self):
        data = rows()
        self.assertEqual([{"kind": "dialogue", "members": [row["uuid"] for row in data]}],
                         reading_items(data, [row["id"] for row in data]))

    def test_different_unknown_or_multiple_speakers_never_combine(self):
        for speakers in (("桂", "高杉"), (None, None), ("桂", None)):
            data = rows(speakers)
            with self.subTest(speakers=speakers):
                self.assertEqual(singletons(data), reading_items(data, [row["id"] for row in data]))
        data = rows()
        data[1]["speakers"] = ["桂", "高杉"]
        self.assertEqual(singletons(data), reading_items(data, [row["id"] for row in data]))

    def test_independent_translations_and_separate_subgroups_never_combine(self):
        for field, value in (("scope", "line"), ("alignment_id", "another-parent"), ("cue_ids", ["another-cue"]),
                             ("shared_with", [])):
            data = rows()
            data[1]["translations"]["zh"][field] = value
            with self.subTest(field=field):
                self.assertEqual(singletons(data), reading_items(data, [row["id"] for row in data]))

    def test_omitted_songs_and_intervening_annotations_are_group_barriers(self):
        data = rows((None, None), "annotation")
        order = [data[0]["id"], "omitted-song-line", data[1]["id"]]
        self.assertEqual(singletons(data), reading_items(data, order))
        dialogue = rows()
        annotation = copy.deepcopy(data[0])
        annotation.update(start_ms=1500, id="intervening", uuid="00000000-0000-4000-8000-000000000003")
        mixed = [dialogue[0], annotation, dialogue[1]]
        self.assertEqual(singletons(mixed), reading_items(mixed, [row["id"] for row in mixed]))

    def test_complete_plan_includes_grouped_and_individual_members_once(self):
        data = rows(("桂", "桂", None, None, "高杉"))
        for i in (0, 1):
            data[i]["translations"]["zh"]["shared_with"] = [data[1 - i]["id"]]
        for row in data[2:4]:
            row.update(kind="annotation", translations={})
        data[4]["translations"] = {}
        items = reading_items(data, [row["id"] for row in data])
        self.assertEqual([
            {"kind": "dialogue", "members": [data[0]["uuid"], data[1]["uuid"]]},
            {"kind": "annotation", "members": [data[2]["uuid"], data[3]["uuid"]]},
            {"kind": "dialogue", "members": [data[4]["uuid"]]},
        ], items)
        self.assertEqual([row["uuid"] for row in data], [key for item in items for key in item["members"]])

    def test_timestamp_order_and_source_order_for_ties_without_mutating_rows(self):
        data = rows((None, None, None))
        order = [row["id"] for row in data]
        data[0]["start_ms"] = 3000
        data[1]["start_ms"] = data[2]["start_ms"] = 1000
        shuffled = [data[2], data[0], data[1]]
        original = copy.deepcopy(shuffled)
        self.assertEqual(singletons([data[1], data[2], data[0]]), reading_items(shuffled, order))
        self.assertEqual(original, shuffled)

    def test_annotation_at_intervening_time_prevents_dialogue_merge(self):
        data = rows()
        annotation = {"id": "later-source-annotation", "uuid": "00000000-0000-4000-8000-000000000003",
                      "kind": "annotation", "start_ms": 1500, "speakers": [], "translations": {}}
        source = [*data, annotation]
        self.assertEqual(singletons([data[0], annotation, data[1]]), reading_items(source, [row["id"] for row in source]))


if __name__ == "__main__":
    unittest.main()
