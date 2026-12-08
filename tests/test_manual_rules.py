"""Manual exclusions must be explicit, source-bound, and preserve evidence."""

import copy
import json
import tempfile
import unittest
from pathlib import Path

from subtitle_dataset.models import Cue, Line, Track
from subtitle_dataset.pipeline import select_track
from subtitle_dataset.rules import load_manual_rules


FIRST = "E0017:zh-fansub:000002"
LAST = "E0017:zh-fansub:000005"


class ManualExclusionTests(unittest.TestCase):
    def setUp(self):
        self.rule = {
            "source_sha256": "a" * 64, "reference_sha256": "b" * 64,
            "selection": {"exclude_cue_ranges": [{"first": FIRST, "last": LAST}]},
        }

    def load(self, rule):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "rules.json"
            path.write_text(json.dumps({"schema_version": 1, "episodes": {
                "0017": {"zh-fansub": rule},
            }}), encoding="utf-8")
            return load_manual_rules(path, {17})["episodes"][17]["zh-fansub"]

    def test_exclusion_only_rule_is_effective_and_requires_both_hashes(self):
        applied = self.load(self.rule)
        self.assertEqual(self.rule["selection"]["exclude_cue_ranges"], applied["exclude_cue_ranges"])
        for field in ("source_sha256", "reference_sha256"):
            for value in (None, "not-a-hash"):
                with self.subTest(field=field, value=value):
                    rule = copy.deepcopy(self.rule)
                    rule[field] = value
                    with self.assertRaisesRegex(ValueError, field):
                        self.load(rule)

    def test_rejects_bad_range_shape_wrong_track_reversal_and_overlap(self):
        for ranges in (
            {}, [None], [{"first": FIRST}],
            [{"first": FIRST, "last": LAST, "typo": True}],
            [{"first": FIRST.replace("0017", "0018"), "last": LAST}],
            [{"first": FIRST.replace("zh-fansub", "ja-cc"), "last": LAST}],
            [{"first": LAST, "last": FIRST}],
            [{"first": FIRST, "last": LAST}, {"first": LAST, "last": LAST}],
        ):
            with self.subTest(ranges=ranges):
                rule = copy.deepcopy(self.rule)
                rule["selection"]["exclude_cue_ranges"] = ranges
                with self.assertRaises(ValueError):
                    self.load(rule)

    def test_inclusive_source_order_filter_preserves_raw_cues(self):
        # Nonconsecutive IDs and unsorted times: exclusion follows source order.
        cues = tuple(Cue(f"E0017:zh-fansub:{index:06d}", start, start + 500,
                         (Line(str(index), "台词", "台词"),), "dialogue",
                         {"section": "main", "style": "Default"})
                     for index, start in ((1, 1000), (2, 4000), (4, 2000), (5, 3000), (6, 5000)))
        track = Track("zh-fansub", "zh", "target", "ass", "zh_fansub", cues)
        before = track.to_dict()
        selected = select_track(track, rule=self.load(self.rule))
        self.assertEqual([1, 6], [int(cue.id.rsplit(":", 1)[1]) for cue in selected.cues])
        self.assertEqual({2, 4, 5}, {int(key.rsplit(":", 1)[1]) for key in selected.excluded_cue_ids})
        self.assertEqual(before, track.to_dict())
        missing = {"exclude_cue_ranges": [{"first": FIRST, "last": "missing"}]}
        with self.assertRaisesRegex(ValueError, "endpoints"):
            select_track(track, rule=missing)


if __name__ == "__main__":
    unittest.main()
