"""Validate persisted v3 references and optionally compare every link with v2.

Usage: python3 -m subtitle_dataset.validate dataset_v3 --v2 dataset
"""

from __future__ import annotations

import argparse
import json
from collections import Counter
from pathlib import Path

from .io import digest, file_digest, read_jsonl
from .models import Track


def require(condition, message):
    if not condition:
        raise ValueError(message)


def validate(output: Path, v2: Path | None = None) -> dict:
    manifest = json.loads((output / "manifest.json").read_text(encoding="utf-8"))
    require(manifest["schema"] == "manifest/3", "expected a v3 manifest")
    expected_characters = set()
    expected_unknown = set()
    expected_review = set()
    export_hashes = {}
    stats = Counter()
    for entry in manifest["episodes"]:
        episode = entry["episode"]
        root = output / "episodes" / f"{episode:04d}"
        summary = json.loads((root / "episode.json").read_text(encoding="utf-8"))
        require(summary["input_fingerprint"] == entry["input_fingerprint"], f"episode {episode}: stale manifest")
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
            if decision["source"] == "cc_label":
                require(line.label is not None and decision["speakers"] == list(line.label.names), f"episode {episode}: label drift")
            elif decision["source"] == "unresolved":
                require(not decision["speakers"], f"episode {episode}: fabricated speaker")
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
        for path in sorted((root / "align").glob("*.json")):
            artifact = json.loads(path.read_text(encoding="utf-8"))
            target = tracks[artifact["target_track"]]
            reference_ids = []
            target_ids = []
            for link in artifact["links"]:
                require(link["id"] not in alignment_links, f"episode {episode}: duplicate alignment ID")
                alignment_links[link["id"]] = link
                require(bool(link["reference"] or link["target"]), f"episode {episode}: empty alignment")
                reference_ids.extend(link["reference"])
                target_ids.extend(link["target"])
                for cue_id in (*link["reference"], *link["target"]):
                    require(cue_id in all_cues, f"episode {episode}: dangling alignment {cue_id}")
                if link["status"] == "aligned":
                    require(link["reference"] and link["target"], f"episode {episode}: invalid aligned link")
                    stats["aligned"] += 1
                    if link["confidence"] < .5:
                        expected_review.add((episode, link["id"]))
            require(len(reference_ids) == len(set(reference_ids)), f"episode {episode}: duplicate reference alignment")
            require(len(target_ids) == len(set(target_ids)), f"episode {episode}: duplicate target alignment")
            expected_reference = {cue.id for cue in reference.cues if cue.kind == "dialogue" and cue.text and cue.end_ms > cue.start_ms}
            require(set(reference_ids) == expected_reference, f"episode {episode}: missing reference alignment")
            require(set(target_ids) == set(selections[target.id]["dialogue_cue_ids"]), f"episode {episode}: missing target alignment")
            if v2 is not None and target.id == "zh-fansub":
                old = json.loads((v2 / "episodes" / f"{episode:04d}.json").read_text(encoding="utf-8"))
                actual = [([all_cues[item].source["legacy_v2_id"] for item in link["reference"]],
                           [all_cues[item].source["legacy_v2_id"] for item in link["target"]],
                           link["confidence"], link["cost"]) for link in artifact["links"]]
                expected = [([cue["id"] for cue in segment["japanese"]], [cue["id"] for cue in segment["chinese"]],
                            segment["alignment"]["confidence"], segment["alignment"]["cost"]) for segment in old["segments"]]
                require(actual == expected, f"episode {episode}: v2 alignment regression")
                require(artifact["timing"]["anchors"] == old["metadata"]["timing_anchors"], f"episode {episode}: v2 timing regression")
        exported = read_jsonl(root / "lines.jsonl")
        require({row["id"] for row in exported} == eligible_lines, f"episode {episode}: incomplete web export")
        for row in exported:
            require(row["id"] not in export_hashes, f"duplicate export line {row['id']}")
            export_hashes[row["id"]] = digest(row)
            require(row["text"] == all_lines[row["id"]].text, f"episode {episode}: exported text drift")
            require(row["speakers"] == decision_map[row["id"]]["speakers"], f"episode {episode}: speaker drift")
            require(row["utterance_id"] in utterance_map, f"episode {episode}: dangling utterance")
            for translation in row["translations"].values():
                require(translation["alignment_id"] in alignment_links, f"episode {episode}: dangling translation")
                require(translation["scope"] == "alignment_group", f"episode {episode}: unqualified translation")
                require(set(translation["shared_with"]) <= eligible_lines - {row["id"]}, f"episode {episode}: invalid shared translation")
            if row["speakers"]:
                expected_characters.update((name, row["id"]) for name in row["speakers"])
            else:
                expected_unknown.add(row["id"])
        stats["episodes"] += 1
        stats["spoken_lines"] += len(exported)
        stats["parse_issues"] += len(summary["parse_issues"])
    seen = set()
    with (output / "export" / "lines.jsonl").open(encoding="utf-8") as stream:
        for raw in stream:
            row = json.loads(raw)
            require(row["id"] not in seen, "duplicate global line")
            require(digest(row) == export_hashes.get(row["id"]), "global export drift")
            seen.add(row["id"])
    require(seen == set(export_hashes), "incomplete global export")
    characters = read_jsonl(output / "character_index.jsonl")
    actual_characters = {(row["character"], row["line_id"]) for row in characters}
    require(len(characters) == len(actual_characters) and actual_characters == expected_characters, "character index drift")
    unresolved = read_jsonl(output / "speaker_review.jsonl")
    require(len(unresolved) == len(expected_unknown) and {row["line_id"] for row in unresolved} == expected_unknown, "speaker-review index drift")
    review = read_jsonl(output / "alignment_review.jsonl")
    require(len(review) == len(expected_review) and {(row["episode"], row["id"]) for row in review} == expected_review, "alignment-review index drift")
    stats.update(character_references=len(characters), unresolved_lines=len(unresolved), alignment_review=len(review))
    return dict(stats)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--v2", type=Path)
    args = parser.parse_args()
    print(json.dumps(validate(args.output, args.v2), indent=2))


if __name__ == "__main__":
    main()
