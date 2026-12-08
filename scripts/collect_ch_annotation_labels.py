#!/usr/bin/env python3
"""One-off utility: collect editable Chinese marker roles from saved selected cues.

Run once before rebuilding the Chinese interpretation. Repeating preserves reviews.
"""

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from subtitle_dataset.ch_annotation_labels import collect_ch_annotation_labels

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dataset", type=Path, default=ROOT / "data/dataset_v3")
    parser.add_argument("--output", type=Path, default=ROOT / "curation/ch_annotation_labels.json")
    args = parser.parse_args()
    print(json.dumps(collect_ch_annotation_labels(args.dataset, args.output), indent=2))
