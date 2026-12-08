"""Sparse UUID-to-Chinese corrections, applied after automatic matching."""

import json
import re
from collections import defaultdict
from dataclasses import replace
from pathlib import Path

from .alignment import alignment_confidence
from .identities import canonical_uuid
from .io import digest
from .models import Alignment, Track


def load_translation_overrides(path: Path, records: dict[int, list[dict]], episodes: set[int]) -> dict[int, dict]:
    if not path.exists():
        return {}
    raw = json.loads(path.read_text(encoding="utf-8"))
    if (not isinstance(raw, dict) or set(raw) - {"schema_version", "_help", "overrides"}
            or raw.get("schema_version") != 1 or not isinstance(raw.get("overrides"), list)):
        raise ValueError(f"{path}: expected translation overrides schema_version 1")
    bindings = {row["uuid"]: row for rows in records.values() for row in rows if row["line_id"] is not None}
    seen, result = set(), {}
    for row in raw["overrides"]:
        if not isinstance(row, dict) or set(row) != {"uuid", "ch_cue_ids"}:
            raise ValueError(f"{path}: expected uuid and ch_cue_ids")
        uid = canonical_uuid(row["uuid"])
        targets = row["ch_cue_ids"]
        if uid in seen:
            raise ValueError(f"{path}: duplicate UUID {uid}")
        seen.add(uid)
        if (not isinstance(targets, list)
                or any(not isinstance(key, str) or re.fullmatch(r"E[0-9]{4}:zh-fansub:[0-9]{6}", key) is None for key in targets)
                or len(set(targets)) != len(targets) or len({key[:5] for key in targets}) > 1):
            raise ValueError(f"{path}: {uid}: expected distinct Chinese cues in one episode, or [] to clear")
        binding = bindings.get(uid)
        if targets:
            episode = int(targets[0][1:5])
        elif binding is not None:
            episode = int(binding["line_id"][1:5])
        else:
            raise ValueError(f"{path}: {uid}: cannot clear translation for an unknown UUID")
        if episode not in episodes:
            continue
        if binding is None or not binding["line_id"].startswith(f"E{episode:04d}:"):
            raise ValueError(f"{path}: {uid}: UUID is unknown or belongs to a different episode")
        result.setdefault(episode, {})[binding["line_id"]] = {
            "uuid": uid, "expected_text": binding["text"], "ch_cue_ids": list(targets),
        }
    return result


def validate_translation_overrides(overrides: dict, reference: Track, target: Track,
                                   selected_ids: set[str], spoken_ids: set[str]) -> None:
    lines = {line.id: line for cue in reference.cues for line in cue.lines}
    for key, row in sorted(overrides.items()):
        if key not in spoken_ids or key not in lines:
            raise ValueError(f"translation override refers to a non-dialogue or unknown line: {key}")
        canonical_uuid(row["uuid"])
        if row["expected_text"] != lines[key].text:
            raise ValueError(f"{key}: translation override Japanese text changed")
        targets = row["ch_cue_ids"]
        if not isinstance(targets, list) or len(set(targets)) != len(targets) or not set(targets) <= selected_ids:
            raise ValueError(f"{key}: overridden Chinese cue is not selected dialogue; review ch_annotation_labels")
        for cue_id in targets:
            if cue_id[:5] != key[:5] or cue_id.split(":")[1] != target.id:
                raise ValueError(f"{key}: overridden Chinese cue belongs to a different episode or track")


def apply_translation_overrides(artifact: dict, reference: Track, target: Track,
                                overrides: dict, spoken_ids: set[str]) -> dict:
    """Replace only the named Japanese lines; preserve all other bindings.

    An empty target list explicitly clears a line.
    Chinese cue references can be reused. Identical target lists share one
    assignment; partial overlaps keep separate assignments. Source cue objects
    and calibrated times remain intact, including unmatched leftovers.
    """
    if not overrides:
        return artifact
    if artifact.get("manual_overrides"):
        raise ValueError("restore automatic matching before reapplying translation overrides")
    validate_translation_overrides(overrides, reference, target,
                                   set(artifact["timing"]["corrected_times"]), spoken_ids)
    links = artifact["links"]
    reference_cues = {cue.id: cue for cue in reference.cues}
    target_cues = {cue.id: cue for cue in target.cues}
    line_cues = {line.id: cue.id for cue in reference.cues for line in cue.lines}
    positions = {line.id: i for i, line in enumerate(line for cue in reference.cues for line in cue.lines)}
    ref_owner = {cue_id: i for i, link in enumerate(links) for cue_id in link["reference"]}
    target_owner = {cue_id: i for i, link in enumerate(links) for cue_id in link["target"]}
    parent = list(range(len(links)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for key, row in sorted(overrides.items()):
        owner = ref_owner[line_cues[key]]
        for cue_id in row["ch_cue_ids"]:
            a, b = find(owner), find(target_owner[cue_id])
            parent[b] = a
    components = defaultdict(list)
    for i in range(len(links)):
        components[find(i)].append(i)
    rules_by_component = defaultdict(dict)
    for key, row in sorted(overrides.items()):
        rules_by_component[find(ref_owner[line_cues[key]])][key] = row
    result = []
    for indices in sorted(components.values(), key=min):
        rules = rules_by_component.get(find(indices[0]), {})
        if not rules:
            result.extend(links[i] for i in indices)
            continue
        refs = [key for i in indices for key in links[i]["reference"]]
        targets = [key for i in indices for key in links[i]["target"]]
        # Keep every untouched Japanese line's complete automatic translation.
        # An explicit override replaces only that line's old target list.
        groups = defaultdict(lambda: {"reference": [], "methods": []})
        for i in indices:
            link = links[i]
            original = link["line_assignments"]
            if not original:
                original = [{"reference": [line.id for key in link["reference"] for line in reference_cues[key].lines if line.text],
                             "target": link["target"], "method": "manual"}]
            for assignment in original:
                remaining = [key for key in assignment["reference"] if key not in rules]
                if remaining:
                    group = groups[tuple(assignment["target"])]
                    group["reference"].extend(remaining)
                    group["methods"].append(assignment["method"])
        for key, row in sorted(rules.items()):
            group = groups[tuple(row["ch_cue_ids"])]
            group["reference"].append(key)
            group["methods"].append("manual")
        assignments = []
        for cues, group in groups.items():
            keys = sorted(group["reference"], key=positions.__getitem__)
            methods = group["methods"]
            method = ("manual" if "manual" in methods or not cues else
                      "shared" if len(keys) > 1 else
                      "direct" if methods[0] == "shared" else methods[0])
            assignments.append({"reference": keys, "target": list(cues), "method": method})
        assignments.sort(key=lambda row: positions[row["reference"][0]])
        used = {key for row in assignments for key in row["target"]}
        unused = [key for key in targets if key not in used]
        if unused:
            assignments.append({"reference": [], "target": unused, "method": "manual"})
        corrected = artifact["timing"]["corrected_times"]
        calibrated = tuple(replace(target_cues[key], start_ms=corrected[key][0], end_ms=corrected[key][1]) for key in targets)
        confidence = alignment_confidence(Alignment(tuple(reference_cues[key] for key in refs), calibrated, 0.0))
        result.append({"id": "A-" + digest([refs, targets])[:24], "reference": refs, "target": targets,
                       "status": "aligned" if targets else "reference_only", "confidence": confidence, "cost": None,
                       "line_assignments": assignments if targets else []})
    return {**artifact, "links": result, "manual_overrides": dict(sorted(overrides.items()))}
