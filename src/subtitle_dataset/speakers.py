"""Standoff decisions preserve CC evidence and accept reviewed overrides only."""

from collections.abc import Sequence
from pathlib import Path

from .io import read_jsonl
from .models import Track


def load_overrides(path: Path) -> dict[str, dict]:
    overrides = {}
    for number, row in enumerate(read_jsonl(path), 1):
        line_id = row.get("line_id")
        if not isinstance(line_id, str) or not line_id:
            raise ValueError(f"{path}: record {number} needs line_id")
        names = row.get("speakers")
        if names is None and isinstance(row.get("character"), str):
            names = [row["character"]]
        if not isinstance(names, list) or any(not isinstance(name, str) or not name.strip() for name in names):
            raise ValueError(f"{path}: {line_id}: expected speakers array or character string")
        names = [name.strip() for name in names]
        if len(set(names)) != len(names):
            raise ValueError(f"{path}: {line_id}: duplicate speaker names")
        if line_id in overrides:
            raise ValueError(f"{path}: duplicate override for {line_id}")
        overrides[line_id] = {**row, "speakers": names}
    return overrides


def legacy_line_ids(track: Track, episode: int) -> dict[str, str]:
    """Translate v2 IDs using source provenance, without writing into the track."""
    return {
        f"E{episode:04d}-{cue.source['legacy_v2_id']}-L{index:02d}": line.id
        for cue in track.cues if "legacy_v2_id" in cue.source
        for index, line in enumerate(cue.lines, 1)
    }


def speaker_decisions(reference: Track, episode: int, overrides: dict[str, dict]) -> list[dict]:
    aliases = legacy_line_ids(reference, episode)
    lines = {line.id: line for cue in reference.cues for line in cue.lines}
    dialogue_lines = {line.id for cue in reference.cues if cue.kind == "dialogue" for line in cue.lines}
    resolved_overrides = {}
    for supplied_id, row in overrides.items():
        actual_id = aliases.get(supplied_id, supplied_id)
        if actual_id not in lines:
            raise ValueError(f"override refers to unknown line: {supplied_id}")
        if actual_id in resolved_overrides:
            raise ValueError(f"multiple overrides resolve to {actual_id}")
        line = lines[actual_id]
        if "expected_text" in row and row["expected_text"] != line.text:
            raise ValueError(f"override text no longer matches {actual_id}")
        if actual_id not in dialogue_lines or not line.text:
            raise ValueError(f"override refers to a non-spoken line: {supplied_id}")
        resolved_overrides[actual_id] = row
    decisions = []
    for cue in reference.cues:
        if cue.kind != "dialogue":
            continue
        for line in cue.lines:
            # A stage-direction marker can precede spoken text inside a mixed
            # cue (for example an announcement). Keep that text unresolved.
            if not line.text:
                continue
            names = list(line.label.names) if line.label and line.label.type == "speaker" else []
            decision = {
                "line_id": line.id, "speakers": names,
                "source": "cc_label" if names else "unresolved",
            }
            if line.id in resolved_overrides:
                row = resolved_overrides[line.id]
                decision.update(speakers=row["speakers"], source="override", review=row)
            decisions.append(decision)
    return decisions


def subtitle_utterances(reference: Track, decisions: Sequence[dict]) -> list[dict]:
    """Conservative speech units; no unlabelled speaker/sentence inference."""
    decision_by_line = {row["line_id"]: row for row in decisions}
    units = []
    for cue in reference.cues:
        for line in cue.lines:
            if line.id not in decision_by_line:
                continue
            units.append({
                "id": line.id + ":U", "parts": [{"line_id": line.id, "start": 0, "end": len(line.text)}],
                "speakers": decision_by_line[line.id]["speakers"],
                "source": "subtitle_line", "segmentation": "unreviewed",
            })
    return units
