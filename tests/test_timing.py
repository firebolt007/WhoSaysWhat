"""Known clock transforms and independently text-reviewed real cue groups."""

import json
import math
import random
import unittest
from dataclasses import replace
from pathlib import Path

from subtitle_dataset.alignment import match_cost
from subtitle_dataset.corpus import discover_chinese, discover_japanese, load_corpus_config
from subtitle_dataset.io import file_digest
from subtitle_dataset.models import Cue, Line
from subtitle_dataset.pipeline import REFERENCE, TARGET, build_episode, eligible_reference, load_track
from subtitle_dataset.timing import alass_identity, synchronize_target

ROOT = Path(__file__).resolve().parents[1]


class SynchronizationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        rng = random.Random(7)
        cues = []
        position = 1200
        for index in range(160):
            duration = rng.randrange(600, 3500)
            cues.append(Cue(f"reference:{index}", position, position + duration,
                            (Line(f"line:{index}", "test", "test"),), "dialogue"))
            position += duration + rng.randrange(100, 2500)
        cls.reference = tuple(cues)

    def check_transform(self, transform):
        target = []
        expected = {}
        for cue in self.reference:
            times = transform(cue)
            if times is None:
                continue
            target_id = "target:" + cue.id
            target.append(replace(cue, id=target_id, start_ms=times[0], end_ms=times[1]))
            expected[target_id] = (cue.start_ms, cue.end_ms)
        originals = [(cue.id, cue.start_ms, cue.end_ms) for cue in target]
        corrected, metadata = synchronize_target(self.reference, target)
        self.assertEqual("target_to_reference", metadata["direction"])
        self.assertEqual(originals, [(cue.id, cue.start_ms, cue.end_ms) for cue in target])
        self.assertEqual(set(expected), {cue.id for cue in corrected})
        for cue in corrected:
            start, end = expected[cue.id]
            self.assertLessEqual(abs(cue.start_ms - start), 2)
            self.assertLessEqual(abs(cue.end_ms - end), 2)

    def test_constant_offset(self):
        self.check_transform(lambda cue: (cue.start_ms + 8500, cue.end_ms + 8500))

    def test_frame_rate_change(self):
        self.check_transform(lambda cue: (round(cue.start_ms * 25 / 24) + 2500,
                                         round(cue.end_ms * 25 / 24) + 2500))

    def test_inserted_section(self):
        self.check_transform(lambda cue: (cue.start_ms + (11000 if cue.start_ms >= 250000 else 1000),
                                         cue.end_ms + (11000 if cue.start_ms >= 250000 else 1000)))

    def test_deleted_scene(self):
        self.check_transform(lambda cue: None if 150000 <= cue.start_ms < 180000 else (
            cue.start_ms + (-27500 if cue.start_ms >= 180000 else 2500),
            cue.end_ms + (-27500 if cue.start_ms >= 180000 else 2500)))

    def test_missing_engine_has_no_silent_fallback(self):
        with self.assertRaisesRegex(RuntimeError, "ALASS is required"):
            alass_identity("whosayswhat-nonexistent-alass-executable")

    def test_zero_duration_cue_cannot_be_a_match(self):
        self.assertTrue(math.isinf(match_cost([self.reference[0]], [replace(self.reference[0], start_ms=0, end_ms=0)])))


@unittest.skipUnless((ROOT / "data/raw/gintama_cc").is_dir(), "raw subtitle corpus is not installed")
class RealAlignmentTests(unittest.TestCase):
    def test_text_reviewed_groups(self):
        fixture = json.loads((ROOT / "tests/fixtures/alignment_gold.json").read_text(encoding="utf-8"))
        corpus = load_corpus_config(ROOT / "corpus_config.json")
        japanese = discover_japanese(ROOT / "data/raw/gintama_cc", corpus)
        chinese = discover_chinese(ROOT / "data/raw/gintama_subt", corpus)
        checked = 0
        failures = []
        for episode in fixture["episodes"]:
            number = episode["episode"]
            reference_path = japanese[number][1]
            target_path = chinese[number].path
            self.assertEqual(episode["reference_sha256"], file_digest(reference_path))
            self.assertEqual(episode["target_sha256"], file_digest(target_path))
            reference = load_track(reference_path, number, REFERENCE)
            target = load_track(target_path, number, TARGET)
            artifact = build_episode(number, reference, (target,), {})["alignments"][0]
            actual = {(tuple(link["reference"]), tuple(link["target"])) for link in artifact["links"]}
            reference_by_id = {cue.id: cue for cue in eligible_reference(reference)}
            corrected = artifact["timing"]["corrected_times"]
            for group in episode["groups"]:
                checked += 1
                expected = (tuple(group["reference"]), tuple(group["target"]))
                if expected not in actual:
                    failures.append((number, group["reference"]))
                if not group["known_timing_only_limitation"]:
                    self.assertIn(expected, actual)
                ref_start = min(reference_by_id[key].start_ms for key in group["reference"])
                ref_end = max(reference_by_id[key].end_ms for key in group["reference"])
                target_start = min(corrected[key][0] for key in group["target"])
                target_end = max(corrected[key][1] for key in group["target"])
                self.assertLess(abs(ref_start + ref_end - target_start - target_end) / 2, 1500)
        self.assertEqual(59, checked)
        # A grunt followed by a spoken name remains ambiguous to timing alone.
        self.assertEqual([(304, ["E0304:ja-cc:0181"])], failures)


if __name__ == "__main__":
    unittest.main()
