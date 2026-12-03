"""Rebuildable website rows and indexes, derived from saved episode artifacts."""

import json
from collections import Counter, defaultdict
from pathlib import Path

from .identities import EntryRegistry, canonical_uuid
from .io import digest, file_digest, load_saved_dataset, read_jsonl, write_json, write_jsonl
from .models import Track
from .speakers import speaker_label_keys


def web_lines(episode: int, reference: Track, targets: tuple[Track, ...], alignments: list[dict], decisions: list[dict]) -> list[dict]:
    decisions_by_line = {row["line_id"]: row for row in decisions}
    translations = {}
    for target, artifact in zip(targets, alignments, strict=True):
        target_cues = {cue.id: cue for cue in target.cues}
        for link in artifact["links"]:
            if link["status"] != "aligned":
                continue
            if not link.get("line_assignments"):
                raise ValueError(f"alignment {link['id']}: missing line assignments; rebuild the dataset")
            for assignment in link["line_assignments"]:
                shared_lines = assignment["reference"]
                text = "\n".join(target_cues[cue_id].text for cue_id in assignment["target"])
                for line_id in shared_lines:
                    translations.setdefault(line_id, {})[target.language] = {
                        "text": text, "track_id": target.id, "cue_ids": assignment["target"],
                        "alignment_id": link["id"], "confidence": link["confidence"],
                        "scope": "line" if len(shared_lines) == 1 else "alignment_group",
                        "shared_with": [item for item in shared_lines if item != line_id],
                    }
    rows = []
    for cue in reference.cues:
        for line in cue.lines:
            if line.id not in decisions_by_line:
                continue
            decision = decisions_by_line[line.id]
            rows.append({
                "id": line.id, "episode": episode, "track_id": reference.id,
                "cue_id": cue.id, "start_ms": cue.start_ms, "end_ms": cue.end_ms,
                "text": line.text, "speakers": decision["speakers"],
                "speaker_labels": list(speaker_label_keys(line.label.raw)) if line.label else [],
                "speaker_source": decision["source"],
                **({"channel": decision["channel"]} if "channel" in decision else {}),
                "translations": translations.get(line.id, {}), "utterance_id": line.id + ":U",
            })
    return rows


def episode_web_lines(root: Path, summary: dict) -> list[dict]:
    tracks = {
        path.stem: Track.from_dict(json.loads(path.read_text(encoding="utf-8"))["track"])
        for path in sorted((root / "tracks").glob("*.json"))
    }
    reference = tracks[summary["reference_track"]]
    targets = tuple(tracks[track_id] for track_id in summary["target_tracks"])
    alignments = [json.loads((root / f"align/{reference.id}__{target.id}.json").read_text(encoding="utf-8"))
                  for target in targets]
    decisions = json.loads((root / "speakers.json").read_text(encoding="utf-8"))["decisions"]
    return web_lines(summary["episode"], reference, targets, alignments, decisions)


def rebuild_indexes(dataset: Path, output: Path, entries: list[dict], characters: dict) -> dict:
    character_refs, speaker_review, alignment_review = [], [], []
    seen_uuids, seen_lines = set(), set()
    name_counts, character_counts = Counter(), Counter()
    name_episodes, character_episodes = defaultdict(set), defaultdict(set)
    for entry in entries:
        episode = entry["episode"]
        for row in read_jsonl(output / "episodes" / f"{episode:04d}" / "lines.jsonl"):
            public_id = canonical_uuid(row["uuid"])
            if public_id in seen_uuids or row["id"] in seen_lines:
                raise ValueError(f"duplicate exported UUID or source line ID: {row['id']}")
            seen_uuids.add(public_id)
            seen_lines.add(row["id"])
            ref = {key: row[key] for key in ("uuid", "episode", "track_id", "cue_id", "start_ms", "end_ms")}
            ref["line_id"] = row["id"]
            if not row["speakers"]:
                speaker_review.append(ref)
            for name in row["speakers"]:
                character_refs.append({"character": name, **ref})
                character_counts[name] += 1
                character_episodes[name].add(episode)
            # One dropdown option per text, and one match per line even if
            # that text occurs in both source names and canonical assignments.
            for name in set(row["speakers"]) | set(row["speaker_labels"]):
                name_counts[name] += 1
                name_episodes[name].add(episode)
        root = dataset / "episodes" / f"{episode:04d}"
        for path in sorted((root / "align").glob("*.json")):
            artifact = json.loads(path.read_text(encoding="utf-8"))
            alignment_review.extend({"episode": episode,
                "reference_track": artifact["reference_track"], "target_track": artifact["target_track"],
                **link} for link in artifact["links"] if link["status"] == "aligned" and link["confidence"] < .5)
    available = {entry["episode"] for entry in entries}
    presence = {row["name"]: sorted(set(row["episodes"]) & available) for row in characters["characters"]}
    names = set(character_counts) | {name for name, episodes in presence.items() if episodes}
    write_json(output / "characters.json", {"count": len(names), "characters": [
        {"name": name, "line_count": character_counts[name],
         "episode_count": len(character_episodes[name]), "episodes": sorted(character_episodes[name]),
         "marker_episodes": presence.get(name, [])} for name in sorted(names)
    ]})
    write_json(output / "speaker_index.json", {"count": len(name_counts), "options": [
        {"text": name, "line_count": name_counts[name], "episodes": sorted(name_episodes[name])}
        for name in sorted(name_counts)
    ]})
    character_refs.sort(key=lambda row: (row["character"], row["episode"], row["start_ms"], row["line_id"]))
    write_jsonl(output / "character_index.jsonl", character_refs)
    write_jsonl(output / "speaker_review.jsonl", speaker_review)
    write_jsonl(output / "alignment_review.jsonl", alignment_review)
    return {"public_entries": len(seen_uuids), "canonical_characters": len(names),
            "character_references": len(character_refs), "unresolved_lines": len(speaker_review),
            "alignment_review": len(alignment_review), "speaker_options": len(name_counts)}


def check_output(output: Path, web_output: Path, registry: EntryRegistry) -> None:
    # An explicit path containing the v2 export is an accidental destructive migration.
    if (output / "episodes").exists() and list((output / "episodes").glob("*.json")):
        raise ValueError(f"{output} contains v2 episode files; choose a separate v3 output directory")
    if (output.resolve() == web_output.resolve() or output.resolve() in web_output.resolve().parents
            or web_output.resolve() in output.resolve().parents):
        raise ValueError("canonical dataset and web views must use separate directories")
    web_manifest_path = web_output / "manifest.json"
    published_entries = []
    if web_manifest_path.exists():
        web_manifest = json.loads(web_manifest_path.read_text(encoding="utf-8"))
        if web_manifest.get("schema") != "web/1":
            raise ValueError("web output contains an unsupported manifest schema")
        published_entries = web_manifest["episodes"]
    registry.check_published(web_output, published_entries)


def export_web_dataset(output: Path, web_output: Path, registry: EntryRegistry, characters: dict) -> dict:
    """Publish one web row copy, derived only from saved canonical artifacts."""
    check_output(output, web_output, registry)
    entries = load_saved_dataset(output)
    web_entries = []
    for entry in entries:
        root = output / "episodes" / f"{entry['episode']:04d}"
        rows = episode_web_lines(root, entry)
        public_rows = registry.assign(entry["episode"], rows)
        name = f"episodes/{entry['episode']:04d}/lines.jsonl"
        write_jsonl(web_output / name, public_rows)
        web_entries.append({
            **{key: entry[key] for key in ("episode", "netflix_episode", "input_fingerprint", "counts")},
            "lines": name, "sha256": file_digest(web_output / name),
            "public_ids": {"schema": "entry_ids/1",
                           "registry_sha256": file_digest(registry.directory / f"{entry['episode']:04d}.jsonl")},
        })
    indexes = rebuild_indexes(output, web_output, entries, characters)
    exports = {"characters": "character_index.jsonl", "character_catalog": "characters.json",
               "speaker_options": "speaker_index.json",
               "speaker_review": "speaker_review.jsonl", "alignment_review": "alignment_review.jsonl"}
    manifest = {
        "schema": "web/1", "schema_version": 1,
        "input_fingerprint": digest([web_entries, characters]),
        "dataset_sha256": file_digest(output / "manifest.json"),
        "character_presence": characters,
        "identity": {"schema": "entry_ids/1", "field": "uuid"},
        "episodes": web_entries, "exports": exports,
        "artifacts": {name: file_digest(web_output / name) for name in exports.values()},
        "counts": indexes,
    }
    write_json(web_output / "manifest.json", manifest)
    return indexes
