"""Line-level translations preserve whole cues and expose ambiguous sharing."""

import unittest

from subtitle_dataset.alignment import assign_translation_lines
from subtitle_dataset.export import web_lines
from subtitle_dataset.models import Cue, Line, Track


def cue(key, start, end, *texts):
    return Cue(key, start, end, tuple(Line(f"{key}:L{i:02d}", text, text)
                                    for i, text in enumerate(texts, 1)), "dialogue")


class LineAlignmentTests(unittest.TestCase):
    def test_equal_counts_use_lines_not_cues_and_export_only_assigned_chinese(self):
        ja = cue("ja3", 102477, 106523, "誰だ？", "フフッ… ヅラ")
        zh = (cue("zh30", 102567, 103237, "你是谁"), cue("zh31", 104107, 106237, "哼哼 假发"))
        assignments = assign_translation_lines((ja,), zh, speakers={"ja3:L01": ["桂"], "ja3:L02": ["高杉"]})
        self.assertEqual([
            {"reference": ["ja3:L01"], "target": ["zh30"], "method": "ordered"},
            {"reference": ["ja3:L02"], "target": ["zh31"], "method": "ordered"},
        ], assignments)
        reference = Track("ja", "ja", "reference", "srt", None, (ja,))
        target = Track("zh", "zh", "target", "ass", None, zh)
        links = [{"id": "group", "reference": ["ja3"], "target": ["zh30", "zh31"],
                  "status": "aligned", "confidence": .925, "line_assignments": assignments}]
        decisions = [{"line_id": line.id, "speakers": [], "source": "unresolved"} for line in ja.lines]
        rows = web_lines(17, reference, (target,), [{"links": links}], decisions)
        self.assertEqual(["你是谁", "哼哼 假发"], [row["translations"]["zh"]["text"] for row in rows])
        self.assertEqual([["zh30"], ["zh31"]], [row["translations"]["zh"]["cue_ids"] for row in rows])
        self.assertTrue(all(row["translations"]["zh"]["scope"] == "line"
                            and row["translations"]["zh"]["shared_with"] == [] for row in rows))
        self.assertTrue(all(row["start_ms"] == 102477 and row["end_ms"] == 106523 for row in rows))

    def test_one_line_can_receive_several_chinese_cues(self):
        assignments = assign_translation_lines((cue("j", 0, 4000, "完整句子"),),
                                              (cue("a", 0, 1000, "上半句"), cue("b", 1500, 4000, "下半句")))
        self.assertEqual([{"reference": ["j:L01"], "target": ["a", "b"], "method": "direct"}], assignments)

    def test_several_lines_share_one_chinese_cue_without_text_splitting(self):
        ja = (cue("j1", 0, 1000, "前半"), cue("j2", 1000, 2000, "後半"))
        zh = (cue("z", 0, 2000, "完整中文句子"),)
        original = zh[0].to_dict()
        self.assertEqual([{"reference": ["j1:L01", "j2:L01"], "target": ["z"], "method": "shared"}],
                         assign_translation_lines(ja, zh))
        self.assertEqual(original, zh[0].to_dict())

    def test_different_counts_use_timing_to_separate_shared_and_individual_parts(self):
        ja = (cue("j1", 0, 1000, "一"), cue("j2", 1000, 2000, "二"), cue("j3", 3000, 4000, "三"))
        zh = (cue("z1", 0, 2000, "合并一二"), cue("z2", 3000, 4000, "三"))
        self.assertEqual([
            {"reference": ["j1:L01", "j2:L01"], "target": ["z1"], "method": "shared"},
            {"reference": ["j3:L01"], "target": ["z2"], "method": "timing"},
        ], assign_translation_lines(ja, zh))

    def test_same_cue_unequal_counts_do_not_invent_line_times(self):
        self.assertEqual("shared", assign_translation_lines(
            (cue("j", 0, 4000, "一", "二", "三"),),
            (cue("z1", 0, 1000, "一"), cue("z2", 2000, 4000, "二三")))[0]["method"])

    def test_equal_counts_allow_small_overlap_but_not_simultaneous_starts(self):
        ja = (cue("j", 0, 4000, "一", "二"),)
        speakers = {"j:L01": ["桂"], "j:L02": ["高杉"]}
        target = (cue("z1", 0, 2200, "一"), cue("z2", 2030, 4000, "二"))
        self.assertEqual(["ordered", "ordered"], [a["method"] for a in assign_translation_lines(ja, target, speakers=speakers)])
        self.assertEqual("shared", assign_translation_lines(ja, target, speakers=speakers, overlap_tolerance_ms=0)[0]["method"])
        simultaneous = (cue("z1", 0, 200, "一"), cue("z2", 0, 200, "二"))
        self.assertEqual("shared", assign_translation_lines(ja, simultaneous, speakers=speakers)[0]["method"])

    def test_overlapping_equal_counts_remain_shared(self):
        self.assertEqual("shared", assign_translation_lines(
            (cue("j", 0, 4000, "一", "二"),),
            (cue("z1", 0, 3000, "一"), cue("z2", 2000, 4000, "二")))[0]["method"])

    def test_missing_overlap_keeps_the_complete_group_instead_of_dropping_cues(self):
        assignments = assign_translation_lines(
            (cue("j1", 0, 1000, "一"), cue("j2", 2000, 3000, "二")),
            (cue("z1", 0, 1000, "一"), cue("z2", 6000, 7000, "二"), cue("z3", 8000, 9000, "三")))
        self.assertEqual([{"reference": ["j1:L01", "j2:L01"], "target": ["z1", "z2", "z3"], "method": "shared"}], assignments)

    def test_unmatched_cues_have_no_translation_assignment(self):
        self.assertEqual([], assign_translation_lines((cue("j", 0, 1000, "一"),), ()))
        self.assertEqual([], assign_translation_lines((), (cue("z", 0, 1000, "一"),)))


if __name__ == "__main__":
    unittest.main()
