"""Validate saved tracks, ALASS corrections, decisions, and joined exports.

Usage: PYTHONPATH=src python3 -m subtitle_dataset.validate data/dataset_v3 --web-output data/views/web
"""

from __future__ import annotations

import argparse
import json
from collections import Counter
from pathlib import Path

from .io import file_digest, read_jsonl
from .models import Track
from .identities import canonical_uuid, load_entry_registry
from .speakers import canonical_speakers, speaker_label_keys


def require(condition, message):
    if not condition:
        raise ValueError(message)


def validate(output: Path, web_output: Path, entry_registry: Path | None = None) -> dict:
    dataset_manifest = json.loads((output / "manifest.json").read_text(encoding="utf-8"))
    require(dataset_manifest["schema"] == "dataset/3", "expected a v3 canonical dataset manifest")
    manifest = json.loads((web_output / "manifest.json").read_text(encoding="utf-8"))
    require(manifest["schema"] == "web/1", "expected a web/1 manifest")
    require(manifest["dataset_sha256"] == file_digest(output / "manifest.json"), "web views refer to a different dataset")
    for name, checksum in manifest["artifacts"].items():
        require(file_digest(web_output / name) == checksum, f"modified web artifact {name}")
    require(not (output / "export").exists(), "obsolete global export remains in the canonical dataset")
    require(manifest.get("identity") == {"schema": "entry_ids/1", "field": "uuid"}, "missing public UUID schema")
    registry = load_entry_registry(entry_registry) if entry_registry is not None else None
    public_ids, seen_uuids = {}, set()
    expected_characters = set()
    character_counts = Counter()
    character_episodes = {}
    option_counts = Counter()
    option_episodes = {}
    expected_unknown = set()
    expected_review = set()
    web_episodes = {row["episode"]: row for row in manifest["episodes"]}
    require(len(web_episodes) == len(manifest["episodes"]), "duplicate web episode")
    require(set(web_episodes) == {row["episode"] for row in dataset_manifest["episodes"]}, "missing/extra web episodes")
    stats = Counter()
    for entry in dataset_manifest["episodes"]:
        episode = entry["episode"]
        root = output / "episodes" / f"{episode:04d}"
        summary = json.loads((root / "episode.json").read_text(encoding="utf-8"))
        require(summary == entry, f"episode {episode}: stale canonical manifest")
        require(not (root / "lines.jsonl").exists(), f"episode {episode}: obsolete duplicate web lines")
        web_entry = web_episodes[episode]
        require(web_entry["input_fingerprint"] == summary["input_fingerprint"]
                and web_entry["counts"] == summary["counts"], f"episode {episode}: stale web view")
        require(web_entry.get("public_ids", {}).get("schema") == "entry_ids/1", f"episode {episode}: missing public UUID metadata")
        if registry is not None:
            registry_path = entry_registry / f"{episode:04d}.jsonl"
            require(episode in registry and file_digest(registry_path) == web_entry["public_ids"]["registry_sha256"],
                    f"episode {episode}: public UUID registry changed")
            registered = {record["line_id"]: record for record in registry[episode] if record["line_id"] is not None}
        for name, expected_hash in summary["artifacts"].items():
            require(file_digest(root / name) == expected_hash, f"episode {episode}: modified artifact {name}")
        tracks = {}
        selections = {}
        for path in sorted((root / "tracks").glob("*.json")):
            artifact = json.loads(path.read_text(encoding="utf-8"))
            track = Track.from_dict(artifact["track"])
            tracks[track.id] = track
            selections[track.id] = artifact["selection"]
        reference = tracks[summary["reference_track"]]
        all_cues = {cue.id: cue for track in tracks.values() for cue in track.cues}
        all_lines = {line.id: line for track in tracks.values() for cue in track.cues for line in cue.lines}
        require(len(all_cues) == sum(len(track.cues) for track in tracks.values()), f"episode {episode}: duplicate cue ID")
        require(len(all_lines) == sum(len(cue.lines) for track in tracks.values() for cue in track.cues), f"episode {episode}: duplicate line ID")
        decisions = json.loads((root / "speakers.json").read_text(encoding="utf-8"))["decisions"]
        decision_map = {row["line_id"]: row for row in decisions}
        require(len(decision_map) == len(decisions), f"episode {episode}: duplicate decision")
        eligible_lines = {
            line.id for cue in reference.cues if cue.kind == "dialogue"
            for line in cue.lines if line.text
        }
        require(set(decision_map) == eligible_lines, f"episode {episode}: missing/extra decisions")
        for decision in decisions:
            line = all_lines[decision["line_id"]]
            if decision["source"] in {"label_registry", "unresolved"}:
                names = canonical_speakers(line.label, summary["inputs"].get("speaker_labels", {}))
                require(decision["speakers"] == names
                        and decision["source"] == ("label_registry" if names else "unresolved"),
                        f"episode {episode}: canonical label drift")
            else:
                require(decision["source"] == "override" and "review" in decision, f"episode {episode}: missing override provenance")
        utterances = json.loads((root / "utterances.json").read_text(encoding="utf-8"))["utterances"]
        utterance_map = {row["id"]: row for row in utterances}
        spans = Counter()
        for utterance in utterances:
            for part in utterance["parts"]:
                require(part["line_id"] in eligible_lines, f"episode {episode}: invalid utterance line")
                require(0 <= part["start"] < part["end"] <= len(all_lines[part["line_id"]].text), f"episode {episode}: invalid span")
                spans[part["line_id"]] += 1
        require(set(spans) == eligible_lines and all(n == 1 for n in spans.values()), f"episode {episode}: overlapping/missing speech units")
        alignment_links = {}
        expected_translations = {}
        for path in sorted((root / "align").glob("*.json")):
            artifact = json.loads(path.read_text(encoding="utf-8"))
            target = tracks[artifact["target_track"]]
            reference_ids = []
            target_ids = []
            target_cue_ids = {cue.id for cue in target.cues}
            reference_cue_ids = {cue.id for cue in reference.cues}
            for link in artifact["links"]:
                require(link["id"] not in alignment_links, f"episode {episode}: duplicate alignment ID")
                alignment_links[link["id"]] = link
                require(bool(link["reference"] or link["target"]), f"episode {episode}: empty alignment")
                reference_ids.extend(link["reference"])
                target_ids.extend(link["target"])
                for cue_id in (*link["reference"], *link["target"]):
                    require(cue_id in all_cues, f"episode {episode}: dangling alignment {cue_id}")
                require(set(link["reference"]) <= reference_cue_ids and set(link["target"]) <= target_cue_ids,
                        f"episode {episode}: alignment refers to the wrong track")
                assignments = link.get("line_assignments")
                require(isinstance(assignments, list), f"episode {episode}: missing line assignments; rebuild episode")
                if link["status"] == "aligned":
                    require(link["reference"] and link["target"], f"episode {episode}: invalid aligned link")
                    link_lines = {line.id for key in link["reference"] for line in all_cues[key].lines if line.text}
                    assigned_lines, assigned_targets = [], []
                    for assignment in assignments:
                        require(isinstance(assignment, dict) and set(assignment) == {"reference", "target", "method"},
                                f"episode {episode}: invalid line assignment")
                        refs, targets = assignment["reference"], assignment["target"]
                        require(isinstance(refs, list) and refs and all(isinstance(key, str) for key in refs)
                                and set(refs) <= link_lines and isinstance(targets, list) and targets
                                and all(isinstance(key, str) for key in targets) and set(targets) <= set(link["target"]),
                                f"episode {episode}: line assignment leaves its alignment group")
                        require(assignment["method"] in {"direct", "ordered", "timing", "shared"},
                                f"episode {episode}: unknown line assignment method")
                        require((assignment["method"] == "shared") == (len(refs) > 1),
                                f"episode {episode}: invalid shared assignment")
                        require(assignment["method"] != "ordered" or len(refs) == len(targets) == 1,
                                f"episode {episode}: invalid ordered assignment")
                        assigned_lines.extend(refs)
                        assigned_targets.extend(targets)
                        for line_id in refs:
                            expected_translations.setdefault(line_id, {})[target.language] = {
                                "text": "\n".join(all_cues[key].text for key in targets),
                                "track_id": target.id, "cue_ids": targets, "alignment_id": link["id"],
                                "confidence": link["confidence"], "scope": "line" if len(refs) == 1 else "alignment_group",
                                "shared_with": [key for key in refs if key != line_id],
                            }
                    require(set(assigned_lines) == link_lines and len(assigned_lines) == len(link_lines)
                            and set(assigned_targets) == set(link["target"]) and len(assigned_targets) == len(link["target"]),
                            f"episode {episode}: missing or duplicated line/target assignment")
                    stats["aligned"] += 1
                    if link["confidence"] < .5:
                        expected_review.add((episode, link["id"]))
                else:
                    require(not assignments, f"episode {episode}: unmatched group has translations")
            require(len(reference_ids) == len(set(reference_ids)), f"episode {episode}: duplicate reference alignment")
            require(len(target_ids) == len(set(target_ids)), f"episode {episode}: duplicate target alignment")
            expected_reference = {cue.id for cue in reference.cues if cue.kind == "dialogue" and cue.text and cue.end_ms > cue.start_ms}
            require(set(reference_ids) == expected_reference, f"episode {episode}: missing reference alignment")
            require(set(target_ids) == set(selections[target.id]["dialogue_cue_ids"]), f"episode {episode}: missing target alignment")
            excluded = selections[target.id].get("excluded_cue_ids", [])
            require(len(excluded) == len(set(excluded)) and set(excluded) <= {cue.id for cue in target.cues}
                    and not set(excluded).intersection(target_ids), f"episode {episode}: invalid manual cue exclusions")
            timing = artifact["timing"]
            require(timing.get("schema") == "synchronization/1" and timing.get("engine", {}).get("name") == "alass",
                    f"episode {episode}: obsolete synchronization artifact; rebuild episode")
            require(timing.get("direction") == "target_to_reference" and timing.get("timeline") == "reference_ms",
                    f"episode {episode}: incorrect synchronization direction")
            corrected = timing["corrected_times"]
            expected_corrected = set(selections[target.id]["dialogue_cue_ids"]) if expected_reference else set()
            require(set(corrected) == expected_corrected, f"episode {episode}: missing/extra synchronized cues")
            for times in corrected.values():
                require(isinstance(times, list) and len(times) == 2 and all(type(value) is int for value in times)
                        and 0 <= times[0] <= times[1], f"episode {episode}: invalid synchronized interval")
        require(web_entry["lines"] == f"episodes/{episode:04d}/lines.jsonl", f"episode {episode}: invalid web file path")
        web_path = web_output / web_entry["lines"]
        require(file_digest(web_path) == web_entry["sha256"], f"episode {episode}: modified web lines")
        exported = read_jsonl(web_path)
        require(len(exported) == len(eligible_lines), f"episode {episode}: duplicate/missing web rows")
        require({row["id"] for row in exported} == eligible_lines, f"episode {episode}: incomplete web export")
        for row in exported:
            require(row["id"] not in public_ids, f"duplicate export line {row['id']}")
            public_id = canonical_uuid(row.get("uuid"))
            require(public_id not in seen_uuids, f"duplicate exported public UUID: {public_id}")
            seen_uuids.add(public_id)
            public_ids[row["id"]] = public_id
            if registry is not None:
                record = registered.get(row["id"])
                require(record is not None and record["uuid"] == public_id and record["text"] == row["text"],
                        f"episode {episode}: exported UUID differs from its registry binding")
            require(row["text"] == all_lines[row["id"]].text, f"episode {episode}: exported text drift")
            require(row["speakers"] == decision_map[row["id"]]["speakers"], f"episode {episode}: speaker drift")
            label = all_lines[row["id"]].label
            require(row["speaker_labels"] == (list(speaker_label_keys(label.raw)) if label else []),
                    f"episode {episode}: source speaker label drift")
            require(row["utterance_id"] in utterance_map, f"episode {episode}: dangling utterance")
            require(row["translations"] == expected_translations.get(row["id"], {}),
                    f"episode {episode}: translation differs from saved line assignment")
            if row["speakers"]:
                expected_characters.update((name, row["id"]) for name in row["speakers"])
                character_counts.update(row["speakers"])
                for name in row["speakers"]:
                    character_episodes.setdefault(name, set()).add(episode)
            else:
                expected_unknown.add(row["id"])
            for name in set(row["speakers"]) | set(row["speaker_labels"]):
                option_counts[name] += 1
                option_episodes.setdefault(name, set()).add(episode)
        stats["episodes"] += 1
        stats["spoken_lines"] += len(exported)
        stats["parse_issues"] += len(summary["parse_issues"])
    characters = read_jsonl(web_output / "character_index.jsonl")
    require(all(row.get("uuid") == public_ids.get(row["line_id"]) for row in characters), "character-index UUID drift")
    actual_characters = {(row["character"], row["line_id"]) for row in characters}
    require(len(characters) == len(actual_characters) and actual_characters == expected_characters, "character index drift")
    require(manifest["exports"].get("character_catalog") == "characters.json", "missing character catalog reference")
    catalog = json.loads((web_output / "characters.json").read_text(encoding="utf-8"))
    presence = {row["name"]: sorted(set(row["episodes"]) & set(web_episodes))
                for row in manifest["character_presence"]["characters"]}
    names = set(character_counts) | {name for name, episodes in presence.items() if episodes}
    require(catalog == {
        "count": len(names),
        "characters": [
            {"name": name, "line_count": character_counts[name], "episode_count": len(character_episodes.get(name, set())),
             "episodes": sorted(character_episodes.get(name, set())), "marker_episodes": presence.get(name, [])}
            for name in sorted(names)
        ],
    }, "character catalog drift")
    options = json.loads((web_output / "speaker_index.json").read_text(encoding="utf-8"))
    require(options == {"count": len(option_counts), "options": [
        {"text": name, "line_count": option_counts[name], "episodes": sorted(option_episodes[name])}
        for name in sorted(option_counts)
    ]}, "speaker selection index drift")
    unresolved = read_jsonl(web_output / "speaker_review.jsonl")
    require(all(row.get("uuid") == public_ids.get(row["line_id"]) for row in unresolved), "speaker-review UUID drift")
    require(len(unresolved) == len(expected_unknown) and {row["line_id"] for row in unresolved} == expected_unknown, "speaker-review index drift")
    review = read_jsonl(web_output / "alignment_review.jsonl")
    require(len(review) == len(expected_review) and {(row["episode"], row["id"]) for row in review} == expected_review, "alignment-review index drift")
    stats.update(public_entries=len(seen_uuids), canonical_characters=len(names), character_references=len(characters),
                 unresolved_lines=len(unresolved), alignment_review=len(review), speaker_options=len(option_counts))
    require(manifest["counts"] == {key: stats[key] for key in manifest["counts"]}, "web manifest count drift")
    return dict(stats)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--web-output", type=Path, default=Path("data/views/web"))
    parser.add_argument("--entry-registry", type=Path, help="also verify bindings against the persistent UUID registry")
    args = parser.parse_args()
    print(json.dumps(validate(args.output, args.web_output, args.entry_registry), indent=2))


if __name__ == "__main__":
    main()
