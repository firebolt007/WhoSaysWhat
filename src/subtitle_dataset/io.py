"""Deterministic serialization, input fingerprints, and atomic file writes."""

import fcntl
import hashlib
import json
import os
import tempfile
from pathlib import Path
from typing import Iterable


def digest(value: object) -> str:
    encoded = json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(encoded.encode("utf-8")).hexdigest()


def file_digest(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def code_digest() -> str:
    return digest({path.name: file_digest(path) for path in sorted(Path(__file__).parent.glob("*.py"))})


def read_text(path: Path) -> str:
    data = path.read_bytes()
    if data.startswith((b"\xff\xfe", b"\xfe\xff")):
        return data.decode("utf-16")
    if data.startswith(b"\xef\xbb\xbf"):
        return data.decode("utf-8-sig")
    if len(data) >= 4 and (data[1] == data[3] == 0 or data[0] == data[2] == 0):
        return data.decode("utf-16-le" if data[1] == 0 else "utf-16-be")
    return data.decode("utf-8")


def write_jsonl(path: Path, rows: Iterable[dict]) -> None:
    _write(path, (json.dumps(row, ensure_ascii=False, separators=(",", ":")) + "\n" for row in rows))


def append_jsonl(path: Path, row: dict) -> None:
    """Append one history record without replacing previous runs."""
    line = json.dumps(row, ensure_ascii=False, separators=(",", ":")) + "\n"
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as stream:
        fcntl.flock(stream.fileno(), fcntl.LOCK_EX)
        stream.write(line)


def write_json(path: Path, value: object) -> None:
    _write(path, (json.dumps(value, ensure_ascii=False, indent=2) + "\n",))


def _write(path: Path, chunks: Iterable[str]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    descriptor, temporary = tempfile.mkstemp(prefix=path.name + ".", suffix=".tmp", dir=path.parent)
    try:
        with os.fdopen(descriptor, "w", encoding="utf-8") as stream:
            stream.writelines(chunks)
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def read_jsonl(path: Path) -> list[dict]:
    if not path.exists():
        return []
    rows = []
    for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        if not line.strip():
            continue
        try:
            row = json.loads(line)
        except json.JSONDecodeError as error:
            raise ValueError(f"{path}:{number}: {error.msg}") from error
        if not isinstance(row, dict):
            raise ValueError(f"{path}:{number}: expected an object")
        rows.append(row)
    return rows


def envelope(schema: str, fingerprint: str, **values) -> dict:
    return {"schema": schema + "/3", "schema_version": 3, "input_fingerprint": fingerprint, **values}

def artifacts_intact(root: Path, summary: dict) -> bool:
    return bool(summary.get("artifacts")) and all(
        (root / name).is_file() and file_digest(root / name) == checksum
        for name, checksum in summary.get("artifacts", {}).items()
    )

def read_episode_summaries(output: Path) -> list[dict]:
    entries = []
    for path in sorted((output / "episodes").glob("*/episode.json")):
        entry = json.loads(path.read_text(encoding="utf-8"))
        if entry.get("schema") != "episode/3":
            raise ValueError(f"mixed schemas in {path}")
        entries.append(entry)
    return entries


def load_saved_dataset(output: Path) -> list[dict]:
    """Verify the complete saved processing snapshot before exporting any rows."""
    path = output / "manifest.json"
    if not path.is_file():
        raise ValueError(f"{output}: no saved dataset manifest; run build first")
    manifest = json.loads(path.read_text(encoding="utf-8"))
    if (not isinstance(manifest, dict) or manifest.get("schema") != "dataset/3"
            or not isinstance(manifest.get("episodes"), list) or not manifest["episodes"]):
        raise ValueError(f"{path}: expected a nonempty dataset/3 manifest")
    entries = read_episode_summaries(output)
    if entries != manifest["episodes"]:
        raise ValueError("saved episode summaries differ from the dataset manifest; run build or update first")
    for entry in entries:
        required = {"speakers.json", "utterances.json", f"tracks/{entry['reference_track']}.json"}
        required.update(f"tracks/{target}.json" for target in entry["target_tracks"])
        required.update(f"align/{entry['reference_track']}__{target}.json" for target in entry["target_tracks"])
        root = output / "episodes" / f"{entry['episode']:04d}"
        if not required <= entry.get("artifacts", {}).keys() or not artifacts_intact(root, entry):
            raise ValueError(f"episode {entry['episode']}: saved artifacts missing or modified; run a normal build first")
    return entries
