#!/usr/bin/env python3
"""Build subtitle tracks, alignment links, speaker records, and website JSONL."""

import argparse
import sys
from pathlib import Path


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    selection = parser.add_mutually_exclusive_group(required=True)
    selection.add_argument("--episode", type=int, help="overall episode number")
    selection.add_argument("--all", action="store_true", help="all configured reference episodes")
    parser.add_argument("--schema-version", type=int, choices=(2, 3), default=3)
    parser.add_argument("--japanese-dir", type=Path, default=Path("gintama_cc"))
    parser.add_argument("--chinese-dir", type=Path, default=Path("gintama_subt"))
    parser.add_argument("--corpus-config", type=Path, default=Path("corpus_config.json"))
    parser.add_argument("--output", type=Path, help="default: dataset_v3 for v3; dataset for v2")
    parser.add_argument("--speaker-overrides", type=Path,
                        help="default: curation/speaker_overrides.jsonl for v3; OUTPUT/speaker_overrides.jsonl for v2")
    parser.add_argument("--jobs", type=int, default=1, help="parallel v3 episode builds")
    parser.add_argument("--force", action="store_true", help="rebuild unchanged v3 episodes")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    try:
        if args.schema_version == 2:
            from scripts.legacy.build_subtitle_dataset_v2 import main as run_v2
            args.output = args.output or Path("dataset")
            return run_v2(args)
        from subtitle_dataset.cli import run
        return run(args)
    except (OSError, ValueError, RuntimeError) as error:
        print(f"error: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
