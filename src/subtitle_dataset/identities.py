"""Persistent public identities, separate from rebuildable source-position IDs."""

import fcntl
import re
from pathlib import Path
from uuid import UUID, uuid4

from .io import file_digest, read_jsonl, write_jsonl


def canonical_uuid(value: str) -> str:
    try:
        parsed = UUID(value)
    except (ValueError, TypeError, AttributeError) as error:
        raise ValueError(f"invalid public UUID: {value!r}") from error
    if str(parsed) != value:
        raise ValueError(f"public UUID must use canonical lowercase format: {value!r}")
    return value


def load_entry_registry(directory: Path) -> dict[int, list[dict]]:
    episodes = {}
    owners = set()
    for path in sorted(directory.glob("*.jsonl")):
        if not re.fullmatch(r"\d{4}", path.stem):
            raise ValueError(f"invalid identity registry filename: {path.name}")
        episode = int(path.stem)
        records = read_jsonl(path)
        line_ids = set()
        for record in records:
            if set(record) != {"uuid", "line_id", "text"} or not isinstance(record["text"], str):
                raise ValueError(f"{path}: expected uuid, line_id, and text")
            public_id = canonical_uuid(record["uuid"])
            if public_id in owners:
                raise ValueError(f"duplicate public UUID in registry: {public_id}")
            owners.add(public_id)
            line_id = record["line_id"]
            if line_id is not None:
                if not isinstance(line_id, str) or not line_id.startswith(f"E{episode:04d}:"):
                    raise ValueError(f"{path}: line ID does not belong to episode {episode}")
                if line_id in line_ids:
                    raise ValueError(f"{path}: duplicate source line ID {line_id}")
                line_ids.add(line_id)
        episodes[episode] = records
    return episodes


class EntryRegistry:
    """One writer for the complete build; workers never allocate public IDs."""

    def __init__(self, directory: Path):
        self.directory = directory
        self.records = {}
        self.reserved = set()
        self._lock = None

    def __enter__(self):
        self.directory.mkdir(parents=True, exist_ok=True)
        self._lock = (self.directory / ".lock").open("a")
        fcntl.flock(self._lock, fcntl.LOCK_EX)
        try:
            self.records = load_entry_registry(self.directory)
            self.reserved = {record["uuid"] for records in self.records.values() for record in records}
        except Exception:
            self.__exit__(None, None, None)
            raise
        return self

    def __exit__(self, *_):
        if self._lock is not None:
            self._lock.close()
            self._lock = None

    def check_published(self, output: Path, entries: list[dict]) -> None:
        """Do not overwrite published exports if their identity ledger was lost."""
        known = {entry["episode"]: entry for entry in entries}
        # A missing manifest must not hide previously published UUIDs.
        for path in (output / "episodes").glob("*/lines.jsonl"):
            if re.fullmatch(r"\d{4}", path.parent.name) is None:
                raise ValueError(f"invalid published episode directory: {path.parent}")
            episode = int(path.parent.name)
            known.setdefault(episode, {"episode": episode})
        for entry in known.values():
            episode = entry["episode"]
            path = self.directory / f"{episode:04d}.jsonl"
            marker = entry.get("public_ids")
            if marker and path.is_file() and file_digest(path) == marker["registry_sha256"]:
                continue
            rows = read_jsonl(output / "episodes" / f"{episode:04d}" / "lines.jsonl")
            published = {canonical_uuid(row["uuid"]) for row in rows if "uuid" in row}
            available = {record["uuid"] for record in self.records.get(episode, [])}
            if (marker and not path.is_file()) or published - available:
                raise ValueError(f"episode {episode}: public UUID registry was lost or changed; restore it before rebuilding")
            bindings = {record["line_id"]: record for record in self.records.get(episode, []) if record["line_id"] is not None}
            if any(row.get("id") not in bindings or bindings[row["id"]]["uuid"] != row.get("uuid")
                   or bindings[row["id"]]["text"] != row.get("text") for row in rows):
                raise ValueError(f"episode {episode}: public UUID registry was lost or changed; UUID bindings do not match published rows")

    def assign(self, episode: int, rows: list[dict], *, hidden: dict[str, str] | None = None) -> list[dict]:
        records = self.records.get(episode, [])
        by_line = {record["line_id"]: record for record in records if record["line_id"] is not None}
        hidden = hidden or {}
        for key, text in hidden.items():
            if key in by_line and by_line[key]["text"] != text:
                raise ValueError(f"{key}: hidden header text changed; reconcile its registry binding")
        seen = set()
        # Validate all existing bindings before allocating or saving anything.
        for row in rows:
            line_id = row["id"]
            if line_id in seen or not line_id.startswith(f"E{episode:04d}:"):
                raise ValueError(f"episode {episode}: duplicate or misplaced source line ID {line_id}")
            seen.add(line_id)
            existing = by_line.get(line_id)
            if existing is not None and existing["text"] != row["text"]:
                raise ValueError(f"{line_id}: text changed; reconcile its registry binding while preserving the public UUID")
            if "uuid" in row and (existing is None or canonical_uuid(row["uuid"]) != existing["uuid"]):
                raise ValueError(f"{line_id}: exported UUID differs from its saved registry binding")
        # Hidden headers still exist in the source. Keep bindings so changing a
        # classification can restore their original UUIDs without reconciliation.
        missing = set(by_line) - seen - hidden.keys()
        added = seen - set(by_line)
        if missing and added:
            raise ValueError(f"episode {episode}: source IDs changed; reconcile registry line_id bindings before assigning new UUIDs")
        # Retire deleted entries without freeing their UUIDs for reuse.
        updated = [{**record, "line_id": None} if record["line_id"] in missing else record for record in records]
        result = []
        for row in rows:
            record = by_line.get(row["id"])
            if record is None:
                public_id = str(uuid4())
                while public_id in self.reserved:
                    public_id = str(uuid4())
                self.reserved.add(public_id)
                record = {"uuid": public_id, "line_id": row["id"], "text": row["text"]}
                updated.append(record)
                by_line[row["id"]] = record
            result.append({**row, "uuid": record["uuid"]})
        if updated != records or episode not in self.records:
            write_jsonl(self.directory / f"{episode:04d}.jsonl", updated)
            self.records[episode] = updated
        return result
