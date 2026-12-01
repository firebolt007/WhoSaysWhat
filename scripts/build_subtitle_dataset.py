#!/usr/bin/env python3
"""Build subtitle tracks, alignment links, speaker records, and website JSONL."""

import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    selection = parser.add_mutually_exclusive_group()
    selection.add_argument("--episode", type=int, help="overall episode number")
    selection.add_argument("--all", action="store_true", help="all configured reference episodes")
    selection.add_argument("--collect-speakers", action="store_true",
                           help="refresh the editable label inventory from all Japanese sources only")
    parser.add_argument("--update-speakers", action="store_true",
                        help="update speakers and web views from saved tracks; optionally select --episode")
    parser.add_argument("--update-log", type=Path, default=ROOT / "reports/dataset_updates.jsonl",
                        help="append-only history file for --update-speakers")
    parser.add_argument("--japanese-dir", type=Path, default=ROOT / "data/raw/gintama_cc")
    parser.add_argument("--chinese-dir", type=Path, default=ROOT / "data/raw/gintama_subt")
    parser.add_argument("--corpus-config", type=Path, default=ROOT / "corpus_config.json")
    parser.add_argument("--output", type=Path, default=ROOT / "data/dataset_v3")
    parser.add_argument("--web-output", type=Path, default=ROOT / "data/views/web",
                        help="separate directory for generated website views")
    parser.add_argument("--manual-rules", type=Path, default=ROOT / "curation/manual_rules.json",
                        help="v3 selection, timing, alignment, and speaker correction settings")
    parser.add_argument("--jobs", type=int, default=1, help="parallel v3 episode builds")
    parser.add_argument("--force", action="store_true", help="rebuild unchanged v3 episodes")
    args = parser.parse_args(argv)
    if args.update_speakers and args.collect_speakers:
        parser.error("--update-speakers cannot be combined with --collect-speakers")
    if not (args.update_speakers or args.collect_speakers or args.all or args.episode is not None):
        parser.error("choose --episode, --all, --collect-speakers, or --update-speakers")
    return args


def main() -> int:
    args = parse_args()
    try:
        from subtitle_dataset.cli import run
        return run(args)
    except (OSError, ValueError, RuntimeError) as error:
        print(f"error: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
