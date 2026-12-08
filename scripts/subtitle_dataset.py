#!/usr/bin/env python3
"""Run subtitle processing, curation updates, web export, or validation."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from subtitle_dataset.cli import main


if __name__ == "__main__":
    raise SystemExit(main())
