"""Read the single entry point for human-maintained processing rules."""

import json
import math
import re
from dataclasses import asdict, fields
from pathlib import Path

from .config import AlignmentConfig, SelectionConfig, TimingConfig


def _parameters(model, values: dict) -> dict:
    if not isinstance(values, dict) or set(values) - {field.name for field in fields(model)}:
        raise ValueError(f"invalid {model.__name__} parameters: {values}")
    values = dict(values)
    if "group_sizes" in values:
        groups = values["group_sizes"]
        if not isinstance(groups, list) or not groups or any(
            not isinstance(pair, list) or len(pair) != 2
            or any(type(size) is not int or size < 1 for size in pair) for pair in groups
        ):
            raise ValueError("alignment.group_sizes needs positive integer pairs")
        values["group_sizes"] = tuple(tuple(pair) for pair in groups)
    defaults = asdict(model())
    for name, value in values.items():
        if name == "group_sizes":
            continue
        expected = type(defaults[name])
        if expected is str:
            if not isinstance(value, str) or not value.strip():
                raise ValueError(f"{model.__name__}.{name}: expected nonempty text")
            continue
        if expected is bool:
            if type(value) is not bool:
                raise ValueError(f"{model.__name__}.{name}: expected true or false")
            continue
        if type(value) not in ((int,) if expected is int else (int, float)):
            raise ValueError(f"{model.__name__}.{name}: invalid number")
        if not math.isfinite(value):
            raise ValueError(f"{model.__name__}.{name}: expected a finite number")
        if value < 0 or (value == 0 and name not in {"rollback_ms", "minimum_kana_count", "minimum_kana_ratio", "split_penalty", "speed_optimization", "ordered_overlap_tolerance_ms"}):
            raise ValueError(f"{model.__name__}.{name}: invalid range")
        if name in {"minimum_kana_ratio", "minimum_group_coverage", "minimum_member_coverage"} and value > 1:
            raise ValueError(f"{model.__name__}.{name}: expected a ratio between 0 and 1")
        if name == "split_penalty" and value > 1000:
            raise ValueError("TimingConfig.split_penalty: expected 0..1000")
    return asdict(model(**values))


def load_manual_rules(path: Path, expected_episodes: set[int]) -> dict:
    raw = json.loads(path.read_text(encoding="utf-8"))
    allowed = {"schema_version", "_help", "selection", "timing", "alignment", "speaker_overrides", "speaker_labels", "characters", "entry_registry", "translation_overrides", "episodes"}
    if not isinstance(raw, dict) or raw.get("schema_version") != 1 or set(raw) - allowed:
        raise ValueError(f"{path}: expected manual rules schema_version 1 and known fields")
    result = {
        "selection_config": _parameters(SelectionConfig, raw.get("selection", {})),
        "timing_config": _parameters(TimingConfig, raw.get("timing", {})),
        "alignment_config": _parameters(AlignmentConfig, raw.get("alignment", {})),
        "episodes": {},
    }
    translation_path = raw.get("translation_overrides", "translation_overrides.json")
    if not isinstance(translation_path, str) or not translation_path:
        raise ValueError(f"{path}: translation_overrides needs a file path")
    result["translation_overrides_path"] = path.parent / translation_path
    speaker_path = raw.get("speaker_overrides", "speaker_overrides.jsonl")
    if not isinstance(speaker_path, str) or not speaker_path:
        raise ValueError(f"{path}: speaker_overrides needs a file path")
    result["speaker_overrides_path"] = path.parent / speaker_path
    labels_path = raw.get("speaker_labels", "speaker_labels.json")
    if not isinstance(labels_path, str) or not labels_path:
        raise ValueError(f"{path}: speaker_labels needs a file path")
    result["speaker_labels_path"] = path.parent / labels_path
    characters_path = raw.get("characters", "characters.json")
    if not isinstance(characters_path, str) or not characters_path:
        raise ValueError(f"{path}: characters needs a file path")
    result["characters_path"] = path.parent / characters_path
    registry_path = raw.get("entry_registry", "entry_ids")
    if not isinstance(registry_path, str) or not registry_path:
        raise ValueError(f"{path}: entry_registry needs a directory path")
    result["entry_registry_path"] = path.parent / registry_path
    episodes = raw.get("episodes", {})
    if not isinstance(episodes, dict):
        raise ValueError(f"{path}: episodes must be an object")
    for key, tracks in episodes.items():
        if not re.fullmatch(r"\d{4}", key) or int(key) not in expected_episodes or not isinstance(tracks, dict):
            raise ValueError(f"{path}: invalid episode rule {key}")
        effective = {}
        for track_id, rule in tracks.items():
            if not isinstance(rule, dict) or set(rule) - {"source_sha256", "reference_sha256", "selection", "section_overrides", "available_runs", "automatic_run", "note"}:
                raise ValueError(f"{path}: episode {key}, invalid track rule {track_id}")
            selection = rule.get("selection", {})
            if not isinstance(selection, dict) or set(selection) - {"runs", "exclude_cue_ranges"}:
                raise ValueError(f"{path}: episode {key}, selection supports runs and exclude_cue_ranges")
            chosen = selection.get("runs")
            exclusions = selection.get("exclude_cue_ranges", [])
            if not isinstance(exclusions, list):
                raise ValueError(f"{path}: episode {key}, exclude_cue_ranges must be a list")
            intervals = []
            for span in exclusions:
                pattern = rf"E{key}:{re.escape(track_id)}:[0-9]{{6}}"
                if (not isinstance(span, dict) or set(span) != {"first", "last"}
                        or any(not isinstance(span[name], str) or re.fullmatch(pattern, span[name]) is None
                               for name in ("first", "last"))):
                    raise ValueError(f"{path}: episode {key}, invalid exclusion cue IDs for {track_id}")
                first, last = (int(span[name].rsplit(":", 1)[1]) for name in ("first", "last"))
                if first < 1 or last < first:
                    raise ValueError(f"{path}: episode {key}, reversed or invalid exclusion range")
                intervals.append((first, last))
            ordered = sorted(intervals)
            if any(previous[1] >= current[0] for previous, current in zip(ordered, ordered[1:])):
                raise ValueError(f"{path}: episode {key}, exclusion ranges overlap")
            sections = rule.get("section_overrides", {})
            if (not isinstance(sections, dict) or any(
                    not isinstance(line, str) or re.fullmatch(r"[1-9]\d*", line) is None
                    or section not in ("main", "song", "annotation", "unknown")
                    for line, section in sections.items())):
                raise ValueError(f"{path}: episode {key}, invalid section_overrides")
            if chosen is None and not sections and not exclusions:
                continue  # Catalog entries are informational until explicitly edited.
            if chosen is not None and (not isinstance(chosen, list) or not chosen
                    or any(type(index) is not int or index < 1 for index in chosen)
                    or len(chosen) != len(set(chosen))):
                raise ValueError(f"{path}: episode {key}, runs needs distinct positive run numbers")
            checksum = rule.get("source_sha256", "")
            if not isinstance(checksum, str) or re.fullmatch(r"[0-9a-f]{64}", checksum) is None:
                raise ValueError(f"{path}: episode {key}, manual selection requires source_sha256")
            applied = {"runs": chosen, "source_sha256": checksum, "section_overrides": sections}
            reference_checksum = rule.get("reference_sha256")
            if exclusions or reference_checksum is not None:
                if not isinstance(reference_checksum, str) or re.fullmatch(r"[0-9a-f]{64}", reference_checksum) is None:
                    raise ValueError(f"{path}: episode {key}, exclusions require reference_sha256")
                applied["reference_sha256"] = reference_checksum
            if exclusions:
                applied["exclude_cue_ranges"] = exclusions
            if chosen is not None and "available_runs" in rule:
                inventory = rule["available_runs"]
                if not isinstance(inventory, list) or any(not isinstance(row, dict) for row in inventory):
                    raise ValueError(f"{path}: episode {key}, invalid run inventory")
                required = {"index", "cue_count", "source_lines", "start_ms", "end_ms"}
                for index, row in enumerate(inventory, 1):
                    if set(row) != required or type(row["index"]) is not int or row["index"] != index:
                        raise ValueError(f"{path}: episode {key}, invalid run inventory entry {index}")
                by_index = {row.get("index"): row for row in inventory}
                if len(by_index) != len(inventory) or any(index not in by_index for index in chosen):
                    raise ValueError(f"{path}: episode {key}, run number is absent from the inventory")
                applied["expected_runs"] = [by_index[index] for index in chosen]
            effective[track_id] = applied
        if effective:
            result["episodes"][int(key)] = effective
    return result
