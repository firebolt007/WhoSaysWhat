"""Rebuildable website rows and indexes, derived from saved episode artifacts."""

import json
from collections import Counter, defaultdict
from pathlib import Path

from .conventions import clean_srt_text
from .identities import EntryRegistry, canonical_uuid
from .io import digest, file_digest, load_saved_dataset, read_jsonl, write_json, write_jsonl
from .models import Track
from .speakers import character_website, speaker_is_resolved, speaker_label_keys


def header_bindings(reference: Track) -> dict[str, str]:
    """Preserve UUID bindings for source header rows hidden from the web view."""
    headers = {line.header_line_id for cue in reference.cues for line in cue.lines if line.header_line_id}
    return {line.id: clean_srt_text(line.raw) for cue in reference.cues for line in cue.lines if line.id in headers}


def reading_source_order(reference: Track) -> list[str]:
    headers = header_bindings(reference)
    return [line.id for cue in reference.cues for line in cue.lines if line.id not in headers]


def source_rows(reference: Track) -> list[dict]:
    """Exportable source entries, independent of speakers and translations."""
    rows = []
    for cue in reference.cues:
        if cue.kind == "song":
            continue
        for line in cue.lines:
            if cue.kind == "dialogue" and line.text:
                kind, text = "dialogue", line.text
            elif cue.kind in {"annotation", "sound"} or (line.label and line.label.type == "annotation"):
                kind, text = "annotation", clean_srt_text(line.raw)
            else:
                continue
            if text:
                rows.append({
                    "id": line.id, "track_id": reference.id,
                    "cue_id": cue.id, "kind": kind, "start_ms": cue.start_ms, "end_ms": cue.end_ms,
                    "text": text, "speaker_labels": list(speaker_label_keys(line.label.raw)) if line.label else [],
                })
    return rows


def display_speakers(row: dict) -> list[str]:
    """Canonical names first, then unresolved labels; annotations have no speaker."""
    if row.get("kind") == "annotation" or row.get("source") == "annotation":
        return []
    return list(dict.fromkeys([*row["speakers"], *row.get("unresolved_speaker_labels", [])]))


def web_lines(episode: int, reference: Track, targets: tuple[Track, ...], alignments: list[dict], decisions: list[dict]) -> list[dict]:
    decisions_by_line = {row["line_id"]: row for row in decisions}
    annotations = {row["line_id"] for row in decisions if row["source"] == "annotation"}
    translations = {}
    for target, artifact in zip(targets, alignments, strict=True):
        target_cues = {cue.id: cue for cue in target.cues}
        for link in artifact["links"]:
            if link["status"] != "aligned":
                continue
            if not link.get("line_assignments"):
                raise ValueError(f"alignment {link['id']}: missing line assignments; rebuild the dataset")
            for assignment in link["line_assignments"]:
                if not assignment["target"]:
                    continue
                shared_lines = [key for key in assignment["reference"] if key not in annotations]
                text = "\n".join(target_cues[cue_id].text for cue_id in assignment["target"])
                for line_id in shared_lines:
                    translations.setdefault(line_id, {})[target.language] = {
                        "text": text, "track_id": target.id, "cue_ids": assignment["target"],
                        "alignment_id": link["id"], "confidence": link["confidence"],
                        "scope": "line" if len(shared_lines) == 1 else "alignment_group",
                        "shared_with": [item for item in shared_lines if item != line_id],
                        **({"method": "manual"} if line_id in artifact.get("manual_overrides", {}) else {}),
                    }
    rows = []
    for row in source_rows(reference):
        if row["id"] in annotations:
            row["kind"] = "annotation"
        dialogue = row["kind"] == "dialogue"
        decision = decisions_by_line[row["id"]] if dialogue else {"speakers": [], "source": "annotation"}
        rows.append({
            **row, "episode": episode, "speaker_labels": decision.get("speaker_labels", row["speaker_labels"]), "speakers": decision["speakers"], "speaker_source": decision["source"],
            "display_speakers": display_speakers(decision),
            **({"unresolved_speaker_labels": decision["unresolved_speaker_labels"]} if decision.get("unresolved_speaker_labels") else {}),
            **({"channel": decision["channel"]} if "channel" in decision else {}),
            "translations": translations.get(row["id"], {}) if dialogue else {},
            "utterance_id": row["id"] + ":U" if dialogue else None,
        })
    return rows


def load_episode_web_data(root: Path, summary: dict) -> dict:
    tracks = {
        path.stem: Track.from_dict(json.loads(path.read_text(encoding="utf-8"))["track"])
        for path in sorted((root / "tracks").glob("*.json"))
    }
    reference = tracks[summary["reference_track"]]
    targets = tuple(tracks[track_id] for track_id in summary["target_tracks"])
    alignments = [json.loads((root / f"align/{reference.id}__{target.id}.json").read_text(encoding="utf-8"))
                  for target in targets]
    decisions = json.loads((root / "speakers.json").read_text(encoding="utf-8"))["decisions"]
    return {"episode": summary["episode"], "reference": reference, "targets": targets,
            "alignments": alignments, "decisions": decisions}


def episode_web_lines(root: Path, summary: dict) -> list[dict]:
    return web_lines(**load_episode_web_data(root, summary))


def reading_items(rows: list[dict], source_order: list[str]) -> list[dict]:
    """A complete timeline: timestamp order, then source order for ties.

    Every entry appears once. Merge only adjacent eligible entries in both
    timeline and original source order; never infer or combine speakers.
    """
    positions = {key: index for index, key in enumerate(source_order)}
    items = []
    previous_key, previous_position = None, -2
    for row in sorted(rows, key=lambda row: (row["start_ms"], positions[row["id"]])):
        key = None
        if row["kind"] == "annotation":
            key = ("annotation",)
        elif display_speakers(row) and row["translations"]:
            translations = row["translations"]
            if all(tr["scope"] == "alignment_group" and tr["shared_with"] for tr in translations.values()):
                key = ("dialogue", tuple(sorted(display_speakers(row))), tuple(
                    (language, tr["alignment_id"], tr["track_id"], tuple(tr["cue_ids"]),
                     tuple(sorted([row["id"], *tr["shared_with"]])))
                    for language, tr in sorted(translations.items())
                ))
        position = positions[row["id"]]
        if key is not None and key == previous_key and position == previous_position + 1:
            items[-1]["members"].append(row["uuid"])
        else:
            items.append({"kind": row["kind"], "members": [row["uuid"]]})
        previous_key, previous_position = key, position
    return items


def rebuild_indexes(dataset: Path, output: Path, entries: list[dict], characters: dict) -> dict:
    enabled = {row["name"] for row in characters["characters"] if character_website(row) == "on"}
    character_refs, speaker_review, alignment_review = [], [], []
    seen_uuids, seen_lines = set(), set()
    entry_kinds = Counter()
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
            entry_kinds[row["kind"]] += 1
            if row["kind"] != "dialogue":
                continue
            ref = {key: row[key] for key in ("uuid", "episode", "track_id", "cue_id", "start_ms", "end_ms")}
            ref["line_id"] = row["id"]
            if not speaker_is_resolved(row):
                speaker_review.append(ref)
            for name in row["speakers"]:
                character_counts[name] += 1
                character_episodes[name].add(episode)
            # Selection is limited to enabled canonical registry names; display stays complete.
            for name in display_speakers(row):
                if name not in enabled:
                    continue
                character_refs.append({"character": name, **ref})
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
    names = (set(character_counts) | {name for name, episodes in presence.items() if episodes}) & enabled
    write_json(output / "characters.json", {"count": len(names), "characters": [
        {"name": name, "line_count": character_counts[name],
         "episode_count": len(character_episodes[name]), "episodes": sorted(character_episodes[name]),
         "marker_episodes": presence.get(name, [])} for name in sorted(names)
    ]})
    option_names = sorted(set(name_counts) | names)
    write_json(output / "speaker_index.json", {"count": len(option_names), "options": [
        {"text": name, "line_count": name_counts[name], "episodes": sorted(name_episodes[name])}
        for name in option_names
    ]})
    character_refs.sort(key=lambda row: (row["character"], row["episode"], row["start_ms"], row["line_id"]))
    write_jsonl(output / "character_index.jsonl", character_refs)
    write_jsonl(output / "speaker_review.jsonl", speaker_review)
    write_jsonl(output / "alignment_review.jsonl", alignment_review)
    return {"public_entries": len(seen_uuids), "dialogue_entries": entry_kinds["dialogue"],
            "annotation_entries": entry_kinds["annotation"], "canonical_characters": len(names),
            "character_references": len(character_refs), "unresolved_lines": len(speaker_review),
            "alignment_review": len(alignment_review), "speaker_options": len(option_names)}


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
    for row in characters["characters"]:
        character_website(row)
    check_output(output, web_output, registry)
    entries = load_saved_dataset(output)
    web_entries = []
    frontend_entries, item_counts, grouped_counts = [], Counter(), Counter()
    for entry in entries:
        root = output / "episodes" / f"{entry['episode']:04d}"
        data = load_episode_web_data(root, entry)
        rows = web_lines(**data)
        public_rows = registry.assign(entry["episode"], rows, hidden=header_bindings(data["reference"]))
        name = f"episodes/{entry['episode']:04d}/lines.jsonl"
        write_jsonl(web_output / name, public_rows)
        lines_hash = file_digest(web_output / name)
        source_order = reading_source_order(data["reference"])
        items = reading_items(public_rows, source_order)
        item_counts.update(item["kind"] for item in items)
        grouped_counts.update(item["kind"] for item in items if len(item["members"]) > 1)
        reading_path = f"frontend/episodes/{entry['episode']:04d}/reading.json"
        write_json(web_output / reading_path, {
            "schema": "reading/1", "schema_version": 1, "episode": entry["episode"],
            "lines_sha256": lines_hash, "items": items,
        })
        frontend_entries.append({"episode": entry["episode"], "reading": reading_path,
                                 "sha256": file_digest(web_output / reading_path)})
        web_entries.append({
            **{key: entry[key] for key in ("episode", "netflix_episode", "input_fingerprint", "counts")},
            "lines": name, "sha256": lines_hash,
            "public_ids": {"schema": "entry_ids/1",
                           "registry_sha256": file_digest(registry.directory / f"{entry['episode']:04d}.jsonl")},
        })
    indexes = rebuild_indexes(output, web_output, entries, characters)
    write_json(web_output / "frontend/manifest.json", {
        "schema": "frontend/2", "schema_version": 2,
        "episodes": frontend_entries,
        "counts": {"items": sum(item_counts.values()), "dialogue_items": item_counts["dialogue"],
                   "annotation_items": item_counts["annotation"], "grouped_dialogue_items": grouped_counts["dialogue"],
                   "grouped_annotation_items": grouped_counts["annotation"]},
    })
    exports = {"characters": "character_index.jsonl", "character_catalog": "characters.json",
               "speaker_options": "speaker_index.json",
               "speaker_review": "speaker_review.jsonl", "alignment_review": "alignment_review.jsonl",
               "frontend": "frontend/manifest.json"}
    manifest = {
        "schema": "web/1", "schema_version": 1,
        "input_fingerprint": digest([web_entries, characters, file_digest(web_output / "frontend/manifest.json")]),
        "dataset_sha256": file_digest(output / "manifest.json"),
        "character_presence": characters,
        "identity": {"schema": "entry_ids/1", "field": "uuid"},
        "episodes": web_entries, "exports": exports,
        "artifacts": {name: file_digest(web_output / name) for name in exports.values()},
        "counts": indexes,
    }
    write_json(web_output / "manifest.json", manifest)
    # This directory contains generated views only. After the replacement
    # manifests are published, prune stale frontend reading files. Per-episode
    # lines.jsonl files are kept: check_published uses them to protect UUIDs.
    expected = {web_output / entry["reading"] for entry in frontend_entries}
    for path in (web_output / "frontend/episodes").glob("*/*.json"):
        if path not in expected:
            path.unlink()
    return indexes
