"""Validate saved tracks, ALASS corrections, decisions, and joined exports.

Usage: python3 scripts/subtitle_dataset.py validate
"""

from __future__ import annotations

import json
from collections import Counter
from pathlib import Path

from .ch_annotation_labels import validate_ch_annotation_labels
from .conventions import clean_ass_text, clean_srt_text, interpret_ch_lines, leading_marker
from .export import display_speakers, header_bindings, reading_items, reading_source_order
from .io import file_digest, read_jsonl
from .models import Track
from .identities import canonical_uuid, load_entry_registry
from .speakers import speaker_is_resolved, character_website, curated_annotation, speaker_decisions, speaker_label_keys
from .translation_overrides import validate_translation_overrides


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
    require(manifest["exports"].get("frontend") == "frontend/manifest.json", "missing frontend reading manifest")
    frontend = json.loads((web_output / "frontend/manifest.json").read_text(encoding="utf-8"))
    require(frontend.get("schema") == "frontend/2" and frontend.get("schema_version") == 2, "invalid frontend reading schema")
    frontend_episodes = {row["episode"]: row for row in frontend["episodes"]}
    require(len(frontend_episodes) == len(frontend["episodes"]) and set(frontend_episodes) == set(web_episodes),
            "missing/duplicate frontend reading episodes")
    item_counts, grouped_counts = Counter(), Counter()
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
        if "ch_annotation_labels" in summary["inputs"]:
            reviews = summary["inputs"]["ch_annotation_labels"]
            for track_id in summary["target_tracks"]:
                track = tracks[track_id]
                if track.convention != "zh_fansub":
                    continue
                source = json.loads((root / f"tracks/{track_id}.json").read_text(encoding="utf-8"))["source"]
                validate_ch_annotation_labels(track.cues, reviews, source["sha256"])
                for cue in track.cues:
                    expected = interpret_ch_lines(cue, clean_ass_text(cue.source["text"]), reviews.get(cue.id, {}))
                    require(cue.lines == expected, f"episode {episode}: Chinese annotation interpretation drift")
                    require(cue.kind != "dialogue" or cue.text,
                            f"episode {episode}: annotation-only Chinese cue treated as dialogue")
        all_cues = {cue.id: cue for track in tracks.values() for cue in track.cues}
        all_lines = {line.id: line for track in tracks.values() for cue in track.cues for line in cue.lines}
        reference_line_cues = {line.id: cue for cue in reference.cues for line in cue.lines}
        require(len(all_cues) == sum(len(track.cues) for track in tracks.values()), f"episode {episode}: duplicate cue ID")
        require(len(all_lines) == sum(len(cue.lines) for track in tracks.values() for cue in track.cues), f"episode {episode}: duplicate line ID")
        used_headers = set()
        for cue in reference.cues:
            positions = {line.id: index for index, line in enumerate(cue.lines)}
            for line in cue.lines:
                if line.header_line_id is None:
                    continue
                header = all_lines.get(line.header_line_id)
                require(header is not None and header.id in positions and positions[line.id] == positions[header.id] + 1
                        and not header.text and line.label is not None and header.label == line.label and header.label.type != "annotation"
                        and line.text and cue.kind == "dialogue" and header.id not in used_headers,
                        f"episode {episode}: invalid standalone speaker header")
                marker, remainder = leading_marker(clean_srt_text(header.raw))
                require(marker == line.label.raw and not remainder,
                        f"episode {episode}: header label differs from source")
                used_headers.add(header.id)
        require(sorted({all_lines[key].label.raw for key in used_headers}) == summary["inputs"].get("speaker_headers", []),
                f"episode {episode}: standalone header provenance drift")
        if registry is not None:
            for key, text in header_bindings(reference).items():
                require(key not in registered or registered[key]["text"] == text,
                        f"episode {episode}: hidden header UUID binding drift")
        decisions = json.loads((root / "speakers.json").read_text(encoding="utf-8"))["decisions"]
        decision_map = {row["line_id"]: row for row in decisions}
        require(len(decision_map) == len(decisions), f"episode {episode}: duplicate decision")
        source_dialogue = {
            line.id for cue in reference.cues if cue.kind == "dialogue"
            for line in cue.lines if line.text
        }
        labels = summary["inputs"].get("speaker_labels", {})
        curated_annotations = {key for key in source_dialogue if curated_annotation(all_lines[key].label, labels)}
        eligible_lines = source_dialogue - curated_annotations
        annotation_lines = {
            line.id: clean_srt_text(line.raw)
            for cue in reference.cues if cue.kind != "song" for line in cue.lines
            if line.id not in source_dialogue and clean_srt_text(line.raw)
            and (cue.kind in {"annotation", "sound"} or (line.label and line.label.type == "annotation"))
        }
        annotation_lines.update({key: all_lines[key].text for key in curated_annotations})
        expected_entries = eligible_lines | annotation_lines.keys()
        require(set(decision_map) == source_dialogue, f"episode {episode}: missing/extra decisions")
        expected_decisions = speaker_decisions(reference, summary["inputs"].get("overrides", {}), labels)
        require(decisions == expected_decisions, f"episode {episode}: speaker decision/label drift")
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
            manual = artifact.get("manual_overrides", {})
            expected_manual = summary["inputs"].get("translation_overrides", {}) if target.id == "zh-fansub" else {}
            require(manual == expected_manual, f"episode {episode}: manual translation rules drift")
            if manual:
                validate_translation_overrides(manual, reference, target,
                                               set(selections[target.id]["dialogue_cue_ids"]), eligible_lines)
                if registry is not None:
                    require(all(registered.get(key, {}).get("uuid") == row["uuid"] for key, row in manual.items()),
                            f"episode {episode}: manual translation UUID differs from registry")
            applied_manual = set()
            reference_ids = []
            target_ids = []
            target_cue_ids = {cue.id for cue in target.cues}
            require(set(selections[target.id]["dialogue_cue_ids"]) <=
                    {cue.id for cue in target.cues if cue.kind == "dialogue" and cue.text and cue.end_ms > cue.start_ms},
                    f"episode {episode}: non-dialogue Chinese cue selected for alignment")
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
                        explicit = assignment["method"] == "manual"
                        require(isinstance(refs, list) and all(isinstance(key, str) for key in refs)
                                and set(refs) <= link_lines and isinstance(targets, list)
                                and all(isinstance(key, str) for key in targets) and len(targets) == len(set(targets))
                                and set(targets) <= set(link["target"])
                                and (bool(refs and targets) or (explicit and bool(manual) and bool(refs or targets))),
                                f"episode {episode}: line assignment leaves its alignment group")
                        require(assignment["method"] in {"direct", "ordered", "timing", "shared", "manual"},
                                f"episode {episode}: unknown line assignment method")
                        require(explicit or (assignment["method"] == "shared") == (len(refs) > 1),
                                f"episode {episode}: invalid shared assignment")
                        require(assignment["method"] != "ordered" or len(refs) == len(targets) == 1,
                                f"episode {episode}: invalid ordered assignment")
                        if explicit:
                            require(bool(manual), f"episode {episode}: manual assignment lacks provenance")
                            if refs:
                                explicit_refs = set(refs) & manual.keys()
                                require((bool(explicit_refs) or not targets) and all(manual[key]["ch_cue_ids"] == targets for key in explicit_refs),
                                        f"episode {episode}: manual translation assignment differs from override")
                                applied_manual.update(explicit_refs)
                        assigned_lines.extend(refs)
                        assigned_targets.extend(targets)
                        spoken_refs = [key for key in refs if key in eligible_lines]
                        for line_id in spoken_refs if targets else []:
                            expected_translations.setdefault(line_id, {})[target.language] = {
                                "text": "\n".join(all_cues[key].text for key in targets),
                                "track_id": target.id, "cue_ids": targets, "alignment_id": link["id"],
                                "confidence": link["confidence"], "scope": "line" if len(spoken_refs) == 1 else "alignment_group",
                                "shared_with": [key for key in spoken_refs if key != line_id],
                                **({"method": "manual"} if line_id in manual else {}),
                            }
                    require(set(assigned_lines) == link_lines and len(assigned_lines) == len(link_lines)
                            and set(assigned_targets) == set(link["target"]),
                            f"episode {episode}: missing or duplicated line/target assignment")
                    if any(row["method"] == "ordered" for row in assignments) and not any(row["method"] == "manual" for row in assignments):
                        ordered_lines = {key for row in assignments if row["method"] == "ordered" for key in row["reference"]}
                        identities = [decision_map.get(key, {}).get("speakers", []) if not decision_map.get(key, {}).get("unresolved_speaker_labels") else [] for key in ordered_lines]
                        require(all(len(names) == 1 for names in identities) and len({names[0] for names in identities}) > 1,
                                f"episode {episode}: ordered pairing requires different resolved speakers")
                    stats["aligned"] += 1
                    if link["confidence"] < .5:
                        expected_review.add((episode, link["id"]))
                else:
                    require(not assignments, f"episode {episode}: unmatched group has translations")
                    if link["status"] == "reference_only":
                        require(link["reference"] and not link["target"], f"episode {episode}: invalid reference-only link")
                        unmatched_lines = {line.id for key in link["reference"] for line in all_cues[key].lines if line.text}
                        cleared = unmatched_lines & manual.keys()
                        require(all(manual[key]["ch_cue_ids"] == [] for key in cleared),
                                f"episode {episode}: manual translation missing from unmatched group")
                        applied_manual.update(cleared)
            require(applied_manual == set(manual), f"episode {episode}: missing manual translation assignment")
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
        require(len(exported) == len(expected_entries), f"episode {episode}: duplicate/missing web rows")
        require({row["id"] for row in exported} == expected_entries, f"episode {episode}: incomplete web export")
        source_order = reading_source_order(reference)
        require([row["id"] for row in exported] == [key for key in source_order if key in expected_entries],
                f"episode {episode}: web rows changed source order")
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
            dialogue = row["id"] in eligible_lines
            cue = reference_line_cues[row["id"]]
            require(row["track_id"] == reference.id and row["cue_id"] == cue.id
                    and row["start_ms"] == cue.start_ms and row["end_ms"] == cue.end_ms,
                    f"episode {episode}: exported source interval drift")
            require(row.get("kind") == ("dialogue" if dialogue else "annotation"), f"episode {episode}: incorrect entry kind")
            require(row["text"] == (all_lines[row["id"]].text if dialogue else annotation_lines[row["id"]]),
                    f"episode {episode}: exported text drift")
            label = all_lines[row["id"]].label
            require(row["speaker_labels"] == decision_map.get(row["id"], {}).get("speaker_labels", (list(speaker_label_keys(label.raw)) if label else [])),
                    f"episode {episode}: source speaker label drift")
            require(row.get("unresolved_speaker_labels", []) == decision_map.get(row["id"], {}).get("unresolved_speaker_labels", []),
                    f"episode {episode}: unresolved speaker-label drift")
            require(row.get("display_speakers") == display_speakers(row), f"episode {episode}: display speaker drift")
            if not dialogue:
                require(row["speakers"] == [] and row["speaker_source"] == "annotation" and row["translations"] == {}
                        and row["utterance_id"] is None, f"episode {episode}: annotation treated as speech")
                stats["annotation_entries"] += 1
                continue
            require(row["speakers"] == decision_map[row["id"]]["speakers"], f"episode {episode}: speaker drift")
            require(row["utterance_id"] in utterance_map, f"episode {episode}: dangling utterance")
            require(row["translations"] == expected_translations.get(row["id"], {}),
                    f"episode {episode}: translation differs from saved line assignment")
            if row["speakers"]:
                character_counts.update(row["speakers"])
                for name in row["speakers"]:
                    character_episodes.setdefault(name, set()).add(episode)
            if not speaker_is_resolved(row):
                expected_unknown.add(row["id"])
            expected_characters.update((name, row["id"]) for name in display_speakers(row))
            for name in display_speakers(row):
                option_counts[name] += 1
                option_episodes.setdefault(name, set()).add(episode)
        reading_entry = frontend_episodes[episode]
        require(reading_entry["reading"] == f"frontend/episodes/{episode:04d}/reading.json", f"episode {episode}: invalid reading path")
        reading_path = web_output / reading_entry["reading"]
        require(file_digest(reading_path) == reading_entry["sha256"], f"episode {episode}: modified reading view")
        reading = json.loads(reading_path.read_text(encoding="utf-8"))
        items = reading.get("items")
        require(isinstance(items, list), f"episode {episode}: missing reading items")
        by_uuid = {row["uuid"]: row for row in exported}
        flattened = []
        for item in items:
            require(isinstance(item, dict) and set(item) == {"kind", "members"}
                    and isinstance(item["members"], list) and item["members"], f"episode {episode}: invalid reading item")
            require(all(isinstance(key, str) and key in by_uuid and by_uuid[key]["kind"] == item["kind"]
                        for key in item["members"]), f"episode {episode}: invalid reading members")
            flattened.extend(item["members"])
        positions = {key: index for index, key in enumerate(source_order)}
        expected_order = [row["uuid"] for row in sorted(exported, key=lambda row: (row["start_ms"], positions[row["id"]]))]
        require(flattened == expected_order, f"episode {episode}: missing, duplicated or misordered reading members")
        require(reading == {
            "schema": "reading/1", "schema_version": 1, "episode": episode,
            "lines_sha256": web_entry["sha256"], "items": reading_items(exported, source_order),
        }, f"episode {episode}: unsafe or stale reading items")
        item_counts.update(item["kind"] for item in items)
        grouped_counts.update(item["kind"] for item in items if len(item["members"]) > 1)
        speech_counts = {"spoken_lines": len(eligible_lines),
                         "resolved_speaker_lines": sum(speaker_is_resolved(decision_map[key]) for key in eligible_lines),
                         "unresolved_speaker_lines": sum(not speaker_is_resolved(decision_map[key]) for key in eligible_lines)}
        require(all(summary["counts"][key] == value for key, value in speech_counts.items() if key in summary["counts"]),
                f"episode {episode}: speech count drift")
        stats["episodes"] += 1
        stats["spoken_lines"] += len(eligible_lines)
        stats["parse_issues"] += len(summary["parse_issues"])
    characters = read_jsonl(web_output / "character_index.jsonl")
    require(all(row.get("uuid") == public_ids.get(row["line_id"]) for row in characters), "character-index UUID drift")
    enabled = {row["name"] for row in manifest["character_presence"]["characters"] if character_website(row) == "on"}
    expected_characters = {(name, key) for name, key in expected_characters if name in enabled}
    actual_characters = {(row["character"], row["line_id"]) for row in characters}
    require(len(characters) == len(actual_characters) and actual_characters == expected_characters, "character index drift")
    require(manifest["exports"].get("character_catalog") == "characters.json", "missing character catalog reference")
    catalog = json.loads((web_output / "characters.json").read_text(encoding="utf-8"))
    presence = {row["name"]: sorted(set(row["episodes"]) & set(web_episodes))
                for row in manifest["character_presence"]["characters"]}
    names = (set(character_counts) | {name for name, episodes in presence.items() if episodes}) & enabled
    require(catalog == {
        "count": len(names),
        "characters": [
            {"name": name, "line_count": character_counts[name], "episode_count": len(character_episodes.get(name, set())),
             "episodes": sorted(character_episodes.get(name, set())), "marker_episodes": presence.get(name, [])}
            for name in sorted(names)
        ],
    }, "character catalog drift")
    options = json.loads((web_output / "speaker_index.json").read_text(encoding="utf-8"))
    option_counts = Counter({name: count for name, count in option_counts.items() if name in enabled})
    option_names = sorted(set(option_counts) | names)
    require(options == {"count": len(option_names), "options": [
        {"text": name, "line_count": option_counts[name], "episodes": sorted(option_episodes.get(name, set()))}
        for name in option_names
    ]}, "speaker selection index drift")
    unresolved = read_jsonl(web_output / "speaker_review.jsonl")
    require(all(row.get("uuid") == public_ids.get(row["line_id"]) for row in unresolved), "speaker-review UUID drift")
    require(len(unresolved) == len(expected_unknown) and {row["line_id"] for row in unresolved} == expected_unknown, "speaker-review index drift")
    review = read_jsonl(web_output / "alignment_review.jsonl")
    require(len(review) == len(expected_review) and {(row["episode"], row["id"]) for row in review} == expected_review, "alignment-review index drift")
    require(frontend["counts"] == {"items": sum(item_counts.values()), "dialogue_items": item_counts["dialogue"],
                                  "annotation_items": item_counts["annotation"], "grouped_dialogue_items": grouped_counts["dialogue"],
                                  "grouped_annotation_items": grouped_counts["annotation"]}, "frontend reading counts drift")
    require(set((web_output / "frontend/episodes").glob("*/*.json")) ==
            {web_output / row["reading"] for row in frontend["episodes"]}, "obsolete or missing generated reading files")
    stats.setdefault("annotation_entries", 0)
    stats.update(public_entries=len(seen_uuids), dialogue_entries=stats["spoken_lines"],
                 canonical_characters=len(names), character_references=len(characters),
                 unresolved_lines=len(unresolved), alignment_review=len(review), speaker_options=len(option_names))
    require(manifest["counts"] == {key: stats[key] for key in manifest["counts"]}, "web manifest count drift")
    return dict(stats)
