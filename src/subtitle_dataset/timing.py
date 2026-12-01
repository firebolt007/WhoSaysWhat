"""Synchronize target cues to the reference clock with ALASS; preserve raw tracks."""

from __future__ import annotations

import shutil
import subprocess
import tempfile
from dataclasses import replace
from functools import lru_cache
from pathlib import Path
from typing import Sequence

from .config import DEFAULT_TIMING_CONFIG, TimingConfig
from .io import file_digest
from .models import Cue
from .parsers import read_srt


@lru_cache(maxsize=8)
def alass_identity(executable: str = "alass-cli") -> dict:
    binary = shutil.which(executable)
    if binary is None:
        raise RuntimeError("ALASS is required: install alass-cli (macOS: brew install alass)")
    try:
        version = subprocess.run(
            [binary, "--version"], capture_output=True, text=True, check=True, timeout=10,
        ).stdout.strip()
    except (OSError, subprocess.SubprocessError) as error:
        raise RuntimeError(f"could not identify ALASS executable: {binary}") from error
    return {"name": "alass", "version": version, "binary_sha256": file_digest(Path(binary))}


def _timestamp(milliseconds: int) -> str:
    hours, remainder = divmod(milliseconds, 3_600_000)
    minutes, remainder = divmod(remainder, 60_000)
    seconds, fraction = divmod(remainder, 1000)
    return f"{hours:02}:{minutes:02}:{seconds:02},{fraction:03}"


def _write_intervals(path: Path, cues: Sequence[Cue]) -> None:
    # IDs, not dialogue, are written as text to preserve correspondence.
    path.write_text("\n\n".join(
        f"{index}\n{_timestamp(cue.start_ms)} --> {_timestamp(cue.end_ms)}\n{cue.id}"
        for index, cue in enumerate(cues, 1)
    ) + "\n", encoding="utf-8")


def synchronize_target(
    reference: Sequence[Cue], target: Sequence[Cue],
    config: TimingConfig = DEFAULT_TIMING_CONFIG,
) -> tuple[tuple[Cue, ...], dict]:
    """Return comparison copies on the reference timeline and an auditable map."""
    engine = alass_identity(config.executable)
    metadata = {"schema": "synchronization/1", "engine": engine,
                "direction": "target_to_reference", "timeline": "reference_ms", "corrected_times": {}}
    if not reference or not target:
        return tuple(target), metadata

    with tempfile.TemporaryDirectory(prefix="whosayswhat-alass-") as directory:
        folder = Path(directory)
        ref_path, target_path, output_path = (folder / name for name in ("reference.srt", "target.srt", "corrected.srt"))
        _write_intervals(ref_path, reference)
        _write_intervals(target_path, target)
        command = [
            config.executable, str(ref_path), str(target_path), str(output_path),
            "--split-penalty", str(config.split_penalty), "--interval", str(config.interval_ms),
            "--speed-optimization", str(config.speed_optimization),
        ]
        if not config.guess_fps:
            command.append("--disable-fps-guessing")
        try:
            subprocess.run(
                command, capture_output=True, text=True, check=True, timeout=config.timeout_seconds,
            )
        except subprocess.CalledProcessError as error:
            detail = (error.stderr or error.stdout or "")[-1500:]
            raise RuntimeError(f"ALASS synchronization failed: {detail}") from error
        except (OSError, subprocess.TimeoutExpired) as error:
            raise RuntimeError(f"ALASS could not finish synchronization: {error}") from error
        parsed = read_srt(output_path, "alass-output")

    expected = {cue.id for cue in target}
    corrected = {}
    for cue in parsed:
        cue_id = cue.text
        if cue_id not in expected or cue_id in corrected:
            raise RuntimeError(f"ALASS returned an unknown or duplicate cue ID: {cue_id}")
        corrected[cue_id] = (cue.start_ms, cue.end_ms)
    if set(corrected) != expected:
        raise RuntimeError("ALASS output is missing target cues")

    metadata["corrected_times"] = {cue_id: list(times) for cue_id, times in corrected.items()}
    synchronized = tuple(
        replace(cue, start_ms=corrected[cue.id][0], end_ms=corrected[cue.id][1]) for cue in target
    )
    return synchronized, metadata
