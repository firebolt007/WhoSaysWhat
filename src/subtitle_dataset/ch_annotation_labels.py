"""Per-occurrence Chinese marker review; source text and hashes guard each edit."""

import json
import re
from pathlib import Path
from typing import Sequence

from .conventions import ch_marker_fragments, clean_ass_text
from .io import write_json
from .models import Cue


def load_ch_annotation_labels(path: Path) -> dict[str, dict[str, dict]]:
    raw = json.loads(path.read_text(encoding="utf-8"))
    if (not isinstance(raw, dict) or set(raw) - {"schema_version", "_help", "labels"}
            or raw.get("schema_version") != 1 or not isinstance(raw.get("labels"), list)):
        raise ValueError(f"{path}: expected Chinese annotation labels schema_version 1")
    result = {}
    required = {"cue_id", "fragment", "label", "role", "expected_text", "source_sha256"}
    for row in raw["labels"]:
        if not isinstance(row, dict) or not required <= set(row) or set(row) - required - {"scope", "line", "complete"}:
            raise ValueError(f"{path}: invalid Chinese annotation label record")
        cue_id, index = row["cue_id"], row["fragment"]
        if (not isinstance(cue_id, str) or re.fullmatch(r"E[0-9]{4}:zh-fansub:[0-9]{6}", cue_id) is None
                or type(index) is not int or index < 1):
            raise ValueError(f"{path}: expected a Chinese cue ID and positive fragment number")
        if (row["role"] not in (None, "speaker", "annotation", "text")
                or not isinstance(row.get("scope", "fragment"), str)
                or row.get("scope", "fragment") not in {"fragment", "line"}
                or (row.get("scope") == "line" and row["role"] != "annotation")):
            raise ValueError(f"{path}: {cue_id}: invalid role or annotation scope")
        if (not isinstance(row["label"], str) or not row["label"].strip()
                or not isinstance(row["expected_text"], str)
                or not isinstance(row["source_sha256"], str)
                or re.fullmatch(r"[0-9a-f]{64}", row["source_sha256"]) is None
                or ("line" in row and (type(row["line"]) is not int or row["line"] < 1))
                or ("complete" in row and type(row["complete"]) is not bool)):
            raise ValueError(f"{path}: {cue_id}: invalid text, source hash or fragment context")
        entries = result.setdefault(cue_id, {})
        if str(index) in entries:
            raise ValueError(f"{path}: duplicate fragment {cue_id} #{index}")
        entries[str(index)] = dict(row)
    return result


def validate_ch_annotation_labels(cues: Sequence[Cue], labels: dict[str, dict[str, dict]], source_sha256: str) -> None:
    by_id = {cue.id: cue for cue in cues}
    for cue_id, reviews in labels.items():
        if cue_id not in by_id:
            raise ValueError(f"Chinese annotation review refers to unknown cue: {cue_id}")
        text = clean_ass_text(by_id[cue_id].source["text"])
        fragments = {str(part["fragment"]): part for part in ch_marker_fragments(text)}
        for index, row in reviews.items():
            if row["source_sha256"] != source_sha256:
                raise ValueError(f"{cue_id}: Chinese annotation source changed; review the labels again")
            part = fragments.get(index)
            if (row["expected_text"] != text or part is None or row["label"] != part["label"]
                    or ("line" in row and row["line"] != part["line"])
                    or ("complete" in row and row["complete"] != part["complete"])):
                raise ValueError(f"{cue_id} #{index}: Chinese annotation text/fragment changed")
            if row.get("scope") == "line":
                start = text.rfind("\n", 0, part["start"]) + 1
                end = text.find("\n", part["end"])
                end = len(text) if end < 0 else end
                for other_index, other in reviews.items():
                    other_part = fragments.get(other_index)
                    if (other_index != index and other_part and start <= other_part["start"] < end
                            and other["role"] not in (None, "annotation")):
                        raise ValueError(f"{cue_id}: line annotation conflicts with another reviewed fragment")


def collect_ch_annotation_labels(dataset: Path, destination: Path) -> dict:
    """One-off collector from selected saved cues; preserve prior human decisions."""
    paths = sorted((dataset / "episodes").glob("*/tracks/zh-fansub.json"))
    if not paths:
        raise ValueError(f"{dataset}: no saved Chinese tracks found")
    previous = load_ch_annotation_labels(destination) if destination.exists() else {}
    records = {(cue_id, index): row for cue_id, entries in previous.items() for index, row in entries.items()}
    for path in paths:
        artifact = json.loads(path.read_text(encoding="utf-8"))
        selected = set(artifact["selection"]["dialogue_cue_ids"])
        for cue in artifact["track"]["cues"]:
            if cue["id"] not in selected:
                continue
            text = clean_ass_text(cue["source"]["text"])
            for part in ch_marker_fragments(text):
                key = (cue["id"], str(part["fragment"]))
                row = {"cue_id": cue["id"], "fragment": part["fragment"], "line": part["line"],
                       "label": part["label"], "complete": part["complete"], "role": None,
                       "scope": "fragment", "expected_text": text, "source_sha256": artifact["source"]["sha256"]}
                old = records.get(key)
                if old and old["role"] is not None:
                    if any(old[field] != row[field] for field in ("label", "expected_text", "source_sha256")):
                        raise ValueError(f"{cue['id']}: reviewed source changed; refusing to overwrite the decision")
                    row.update(role=old["role"], scope=old.get("scope", "fragment"))
                records[key] = row
    rows = [records[key] for key in sorted(records, key=lambda key: (key[0], int(key[1])))]
    write_json(destination, {"schema_version": 1,
        "_help": "Edit role: speaker / annotation / text; null is unreviewed. scope: fragment, or line for annotation plus following explanation. Other fields identify and validate the original occurrence. Complete unreviewed markers are excluded from dialogue; incomplete unreviewed parentheses remain literal text.",
        "labels": rows})
    return {"cues": len({row["cue_id"] for row in rows}), "fragments": len(rows),
            "reviewed": sum(row["role"] is not None for row in rows)}
