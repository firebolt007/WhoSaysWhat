"""Collect CC labels and apply reviewed canonical names without inheritance."""

import json
import re
from collections import Counter
from collections.abc import Sequence
from pathlib import Path

from .conventions import clean_srt_text, leading_marker
from .io import digest, file_digest, read_jsonl, write_json
from .models import Label, Track
from .parsers import read_srt


def speaker_label_keys(marker: str) -> tuple[str, ...]:
    """Split source names, preserving readings and any presentation prefix."""
    prefix = ""
    parts = re.split(r"([：:])", marker, maxsplit=1)
    if len(parts) == 3:
        prefix, marker = parts[0] + parts[1], parts[2]
    names = [name.strip() for name in re.split(r"[・･](?![^()]*\))", marker)]
    if not all(names):
        return (prefix + marker,)
    return tuple(dict.fromkeys(prefix + name for name in names))


def curated_annotation(label: Label | None, labels: dict[str, dict]) -> bool:
    """Reclassify only when every name in the marker is reviewed as annotation."""
    return label is not None and all(
        labels.get(key, {}).get("type") == "annotation" for key in speaker_label_keys(label.raw)
    )


def resolve_speaker_labels(markers: Sequence[str], labels: dict[str, dict], *, include_annotations: bool = False) -> list[str]:
    """Return every reviewed canonical identity; unresolved labels stay separate."""
    names = []
    for marker in markers:
        for key in speaker_label_keys(marker):
            reviewed = labels.get(key)
            if (not reviewed or reviewed["type"] not in ({"speaker", "group", "annotation"} if include_annotations else {"speaker", "group"})
                    or not reviewed["speakers"]):
                continue
            names.extend(reviewed["speakers"])
    return list(dict.fromkeys(names))


def unresolved_speaker_labels(markers: Sequence[str], labels: dict[str, dict]) -> list[str]:
    """Keep unknown identities available for display without declaring them canonical."""
    return list(dict.fromkeys(key for marker in markers for key in speaker_label_keys(marker)
                             if labels.get(key, {}).get("type") != "annotation"
                             and not labels.get(key, {}).get("speakers")))


def speaker_is_resolved(row: dict) -> bool:
    return bool(row["speakers"]) and not row.get("unresolved_speaker_labels")


def canonical_speakers(label: Label | None, labels: dict[str, dict]) -> list[str]:
    if label is None or label.type == "annotation":
        return []
    return resolve_speaker_labels([label.raw], labels)


def include_override_labels(labels: dict[str, dict], overrides: dict[str, dict]) -> dict[str, dict]:
    """Prepare one shared inventory; override counts are recomputed, not accumulated."""
    counts = Counter(key for row in overrides.values() for key in
                     dict.fromkeys(key for marker in row["speakers"] for key in speaker_label_keys(marker)))
    result = {}
    for key in sorted(labels.keys() | counts.keys()):
        row = dict(labels.get(key, {"label": key, "type": None, "speakers": [],
                                   "occurrences": {"inline": 0, "standalone": 0}, "examples": []}))
        occurrences = row.get("occurrences", {"inline": 0, "standalone": 0})
        if counts[key] or "override" in occurrences:
            row["occurrences"] = {**occurrences, "override": counts[key]}
        result[key] = row
    return result


def save_speaker_labels(path: Path | None, labels: dict[str, dict]) -> None:
    """Commit once in the parent command, after input validation succeeds."""
    if path is not None and load_speaker_labels(path) != labels:
        write_json(path, {"schema_version": 1, "labels": [labels[key] for key in sorted(labels)]})


def character_website(row: dict) -> str:
    value = row.get("website", "on")
    if value not in ("on", "off"):
        raise ValueError(f"{row.get('name')}: website must be on or off")
    return value


def load_speaker_labels(path: Path, *, missing_ok: bool = False) -> dict[str, dict]:
    if not path.exists() and missing_ok:
        return {}
    if not path.exists():
        raise ValueError(f"{path}: collect labels first with the collect-speakers command")
    raw = json.loads(path.read_text(encoding="utf-8"))
    if (not isinstance(raw, dict) or set(raw) != {"schema_version", "labels"}
            or raw["schema_version"] != 1 or not isinstance(raw["labels"], list)):
        raise ValueError(f"{path}: expected speaker labels schema_version 1")
    labels = {}
    for row in raw["labels"]:
        if (not isinstance(row, dict) or not {"label", "type", "speakers"} <= set(row)
                or set(row) - {"label", "type", "speakers", "occurrences", "examples"}):
            raise ValueError(f"{path}: invalid label record")
        marker, kind, names = row["label"], row["type"], row["speakers"]
        if not isinstance(marker, str) or not marker.strip() or marker in labels:
            raise ValueError(f"{path}: empty or duplicate label: {marker!r}")
        if kind not in (None, "speaker", "group", "annotation"):
            raise ValueError(f"{path}: {marker}: invalid type")
        if (not isinstance(names, list)
                or any(not isinstance(name, str) or not name.strip() or name != name.strip() for name in names)
                or len(set(names)) != len(names)):
            raise ValueError(f"{path}: {marker}: expected distinct nonempty canonical names")
        if (kind == "speaker" and not names) or (kind is None and names):
            raise ValueError(f"{path}: {marker}: speakers do not agree with type")
        counts = row.get("occurrences", {"inline": 0, "standalone": 0})
        if (not isinstance(counts, dict) or not {"inline", "standalone"} <= set(counts)
                or set(counts) - {"inline", "standalone", "override"}
                or any(type(value) is not int or value < 0 for value in counts.values())):
            raise ValueError(f"{path}: {marker}: invalid occurrence counts")
        labels[marker] = row
    return labels


def speaker_label_progress(labels: dict[str, dict]) -> dict:
    active = [row for row in labels.values() if sum(row.get("occurrences", {}).values()) > 0]
    reviewed = sum(row["type"] is not None for row in active)
    return {
        "total_labels": len(active), "reviewed_labels": reviewed,
        "unreviewed_labels": len(active) - reviewed,
        "canonical_names": len({name for row in active for name in row["speakers"]}),
        "inactive_labels": len(labels) - len(active),
    }


def _marker_rows(sources: dict[int, tuple[str, Path]]):
    for episode, (_, source) in sorted(sources.items()):
        for cue in read_srt(source, f"E{episode:04d}:ja-cc"):
            for line in cue.lines:
                marker, text = leading_marker(clean_srt_text(line.raw))
                if marker:
                    yield source, line, marker, text


def scan_speaker_headers(sources: dict[int, tuple[str, Path]], labels: dict[str, dict]) -> frozenset[str]:
    """First pass: find standalone markers that act as speaker headers.

    A reviewed label type (speaker/group) decides; an unreviewed name qualifies
    only if it also appears inline before spoken text.

    Membership establishes a possible speaker label, never a canonical identity.
    Only unique labels are held in memory; no inventory file is rewritten.
    """
    inline, standalone = set(), set()
    for _, _, marker, text in _marker_rows(sources):
        if text:
            inline.update(speaker_label_keys(marker))
        else:
            standalone.add(marker)

    def speaker(key):
        kind = labels.get(key, {}).get("type")
        return kind in {"speaker", "group"} if kind is not None else key in inline

    return frozenset(marker for marker in standalone if all(speaker(key) for key in speaker_label_keys(marker)))


def collect_speaker_labels(sources: dict[int, tuple[str, Path]], path: Path, overrides: dict[str, dict] | None = None) -> dict:
    """Refresh evidence from every physical row, preserving manual classifications."""
    if not sources:
        raise ValueError("no Japanese source files found; refusing to replace label evidence")
    previous = load_speaker_labels(path, missing_ok=True)
    for marker, row in previous.items():
        if speaker_label_keys(marker) != (marker,) and row["type"] is not None:
            raise ValueError(f"{path}: review the individual names in {marker!r} before re-collection")
    labels = {
        marker: {"label": marker, "type": row["type"], "speakers": row["speakers"],
                 "occurrences": {"inline": 0, "standalone": 0}, "examples": []}
        for marker, row in previous.items() if speaker_label_keys(marker) == (marker,)
    }
    for source, line, marker, text in _marker_rows(sources):
        layout = "inline" if text else "standalone"
        for key in speaker_label_keys(marker):
            row = labels.setdefault(key, {
                "label": key, "type": None, "speakers": [],
                "occurrences": {"inline": 0, "standalone": 0}, "examples": [],
            })
            row["occurrences"][layout] += 1
            if sum(example["layout"] == layout for example in row["examples"]) < 2:
                row["examples"].append({
                    "line_id": line.id, "layout": layout, "file": source.name, "raw": line.raw,
                })
    labels = include_override_labels(labels, overrides or {})
    write_json(path, {"schema_version": 1, "labels": [labels[key] for key in sorted(labels)]})
    return {**speaker_label_progress(labels), "new_labels": len(set(labels) - set(previous))}


def refresh_characters(sources: dict[int, tuple[str, Path]], labels: dict[str, dict],
                       overrides: dict[str, dict], path: Path, *, saved_tracks: bool = False) -> dict:
    """Refresh marker-confirmed presence, including songs and named annotations."""
    if not sources:
        raise ValueError("cannot refresh character episodes without Japanese sources")
    episodes = {name: set() for row in labels.values() for name in row["speakers"]}
    for episode, (_, source) in sorted(sources.items()):
        cues = (Track.from_dict(json.loads(source.read_text(encoding="utf-8"))["track"]).cues
                if saved_tracks else read_srt(source, f"E{episode:04d}:ja-cc"))
        for cue in cues:
            for line in cue.lines:
                # Saved interpretation may merge wrapped rows; inspect the
                # preserved physical rows, including songs and annotations.
                for raw in line.raw.splitlines():
                    marker, _ = leading_marker(clean_srt_text(raw))
                    if marker:
                        for key in speaker_label_keys(marker):
                            for name in resolve_speaker_labels([key], labels, include_annotations=True):
                                episodes[name].add(episode)
    for line_id, row in overrides.items():
        match = re.match(r"^E(\d{4}):", line_id)
        if match is None or int(match[1]) not in sources:
            raise ValueError(f"override episode has no Japanese source: {line_id}")
        for name in resolve_speaker_labels(row["speakers"], labels):
            episodes.setdefault(name, set()).add(int(match[1]))
    previous = {}
    if path.exists():
        old = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(old, dict) or old.get("schema_version") != 1 or not isinstance(old.get("characters"), list):
            raise ValueError(f"{path}: expected character catalog schema_version 1")
        for row in old["characters"]:
            if not isinstance(row, dict) or not isinstance(row.get("name"), str) or row["name"] in previous:
                raise ValueError(f"{path}: invalid or duplicate character")
            character_website(row)
            previous[row["name"]] = row
            if saved_tracks:
                # A partial saved dataset cannot replace presence evidence for
                # episodes that have not been built in this output directory.
                episodes.setdefault(row["name"], set()).update(set(row.get("episodes", [])) - sources.keys())
    result = {
        "schema_version": 1,
        "episode_evidence": "mapped_markers_and_overrides",
        "input_fingerprint": digest({
            "sources": {episode: file_digest(source) for episode, (_, source) in sorted(sources.items())},
            "labels": {key: row["speakers"] for key, row in labels.items()}, "overrides": overrides,
            **({"unbuilt_presence": {name: sorted(values - sources.keys()) for name, values in episodes.items()
                                      if values - sources.keys()}} if saved_tracks else {}),
        }),
        "characters": [
            {**previous.get(name, {}), "name": name, "website": character_website(previous.get(name, {})),
             "episodes": sorted(episodes.get(name, set()))}
            for name in sorted(set(episodes) | set(previous))
        ],
    }
    write_json(path, result)
    return result


def load_overrides(path: Path) -> dict[str, dict]:
    overrides = {}
    for number, row in enumerate(read_jsonl(path), 1):
        line_id = row.get("line_id")
        if not isinstance(line_id, str) or not line_id:
            raise ValueError(f"{path}: record {number} needs line_id")
        names = row.get("speakers")
        if not isinstance(names, list) or any(not isinstance(name, str) or not name.strip() for name in names):
            raise ValueError(f"{path}: {line_id}: expected speakers array")
        names = [name.strip() for name in names]
        if len(set(names)) != len(names):
            raise ValueError(f"{path}: {line_id}: duplicate speaker names")
        if line_id in overrides:
            raise ValueError(f"{path}: duplicate override for {line_id}")
        overrides[line_id] = {**row, "speakers": names}
    return overrides


def speaker_decisions(
    reference: Track, overrides: dict[str, dict], speaker_labels: dict[str, dict] | None = None,
) -> list[dict]:
    speaker_labels = speaker_labels or {}
    lines = {line.id: line for cue in reference.cues for line in cue.lines}
    for line in lines.values():
        if line.header_line_id and curated_annotation(line.label, speaker_labels):
            raise ValueError(f"{line.id}: speaker header is now annotation; run build with --speaker_labels to reinterpret it")
    dialogue_lines = {line.id for cue in reference.cues if cue.kind == "dialogue" for line in cue.lines}
    resolved_overrides = {}
    for supplied_id, row in overrides.items():
        actual_id = supplied_id
        if actual_id not in lines:
            raise ValueError(f"override refers to unknown line: {supplied_id}")
        if actual_id in resolved_overrides:
            raise ValueError(f"multiple overrides resolve to {actual_id}")
        line = lines[actual_id]
        if "expected_text" in row and row["expected_text"] != line.text:
            raise ValueError(f"override text no longer matches {actual_id}")
        if actual_id not in dialogue_lines or not line.text or curated_annotation(line.label, speaker_labels):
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
            if curated_annotation(line.label, speaker_labels):
                decisions.append({"line_id": line.id, "speakers": [], "source": "annotation"})
                continue
            row = resolved_overrides.get(line.id)
            markers = list(speaker_label_keys(line.label.raw)) if line.label else []
            if row is not None:
                markers = list(dict.fromkeys(key for marker in row["speakers"] for key in speaker_label_keys(marker)))
            names = resolve_speaker_labels(markers, speaker_labels) if row is not None else canonical_speakers(line.label, speaker_labels)
            decision = {
                "line_id": line.id, "speakers": names, "speaker_labels": markers,
                "source": "label_registry" if names else "unresolved",
            }
            pending = unresolved_speaker_labels(markers, speaker_labels) if row is not None or (line.label and line.label.type != "annotation") else []
            if pending:
                decision["unresolved_speaker_labels"] = pending
            if line.label and line.label.channel is not None:
                decision["channel"] = line.label.channel
            if line.id in resolved_overrides:
                row = resolved_overrides[line.id]
                decision.update(source="override", review=row)
            decisions.append(decision)
    return decisions


def subtitle_utterances(reference: Track, decisions: Sequence[dict]) -> list[dict]:
    """Conservative speech units; no unlabelled speaker/sentence inference."""
    decision_by_line = {row["line_id"]: row for row in decisions if row["source"] != "annotation"}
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
