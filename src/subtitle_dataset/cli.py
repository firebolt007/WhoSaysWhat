"""Build v3 beside v2, cache unchanged episodes, and publish JSONL views."""

from __future__ import annotations

import json
import re
from collections import Counter
from concurrent.futures import ProcessPoolExecutor, as_completed
from dataclasses import asdict
from pathlib import Path

from .config import DEFAULT_ALIGNMENT_CONFIG, DEFAULT_TIMING_CONFIG
from .corpus import discover_chinese, discover_japanese, load_corpus_config
from .export import web_lines
from .io import code_digest, digest, file_digest, read_jsonl, write_json, write_jsonl
from .pipeline import REFERENCE, TARGET, build_episode, load_track, split_combined_track
from .speakers import load_overrides


def envelope(schema: str, fingerprint: str, **values) -> dict:
    return {"schema": schema + "/3", "schema_version": 3, "input_fingerprint": fingerprint, **values}


def _episode(job: tuple) -> tuple[dict, bool]:
    episode, netflix, reference_path, target_source, output, overrides, base_inputs, force = job
    
    # get the input fingerprint and the path
    reference_hash = file_digest(reference_path)
    target_hash = file_digest(target_source.path)
    inputs = {
        **base_inputs, "episode": episode, "netflix_episode": netflix,
        "reference": {"path": str(reference_path), "sha256": reference_hash},
        "target": {"path": str(target_source.path), "sha256": target_hash, "combined_part": target_source.combined_part},
        "overrides": overrides,
    }
    fingerprint = digest(inputs)
    episode_dir = output / "episodes" / f"{episode:04d}"
    summary_path = episode_dir / "episode.json"
    alignment_cache = {}
    if not force and summary_path.exists():
        existing = json.loads(summary_path.read_text(encoding="utf-8"))
        intact = bool(existing.get("artifacts")) and all(
            (episode_dir / name).is_file() and file_digest(episode_dir / name) == checksum
            for name, checksum in existing.get("artifacts", {}).items()
        )
        if existing.get("input_fingerprint") == fingerprint and intact:
            return existing, True
        if intact:
            for path in (episode_dir / "align").glob("*.json"):
                artifact = json.loads(path.read_text(encoding="utf-8"))
                alignment_cache[artifact["target_track"]] = artifact

    reference = load_track(reference_path, episode, REFERENCE)
    target = load_track(target_source.path, episode, TARGET)
    boundary = None
    if target_source.combined_part is not None:
        ref_end = max(cue.end_ms for cue in reference.cues)
        evidence = [cue for cue in target.cues if "legacy_v2_id" in cue.source]
        reference_end = ref_end if target_source.combined_part == 1 else max(cue.end_ms for cue in evidence) - ref_end
        target, boundary = split_combined_track(target, target_source.combined_part, reference_end)
    data = build_episode(episode, reference, (target,), overrides, alignment_cache)
    artifact_names = []

    def save(name: str, value: dict) -> None:
        write_json(episode_dir / name, value)
        artifact_names.append(name)

    for track in (reference, target):
        source_info = inputs["reference" if track.role == "reference" else "target"]
        save(f"tracks/{track.id}.json", envelope(
            "track", fingerprint, episode=episode, source=source_info, track=track.to_dict(),
            selection=data["selections"].get(track.id), timeline_offset_ms=boundary if track.role == "target" and target_source.combined_part == 2 else 0,
        ))
    for alignment in data["alignments"]:
        name = f"align/{alignment['reference_track']}__{alignment['target_track']}.json"
        save(name, {**alignment, "schema_version": 3, "input_fingerprint": fingerprint, "episode": episode})
    save("speakers.json", envelope("speakers", fingerprint, episode=episode, decisions=data["decisions"]))
    save("utterances.json", envelope("utterances", fingerprint, episode=episode,
        segmentation="subtitle_speech_units", utterances=data["utterances"]))
    rows = web_lines(episode, reference, (target,), data["alignments"], data["decisions"])
    write_jsonl(episode_dir / "lines.jsonl", rows)
    artifact_names.append("lines.jsonl")
    links = data["alignments"][0]["links"]
    parse_issues = [
        {"track_id": track.id, "cue_id": cue.id, "issue": cue.source["parse_issue"]}
        for track in (reference, target) for cue in track.cues if "parse_issue" in cue.source
    ]
    counts = {
        "reference_cues": len(reference.cues), "target_cues": len(target.cues),
        "spoken_lines": len(rows), "resolved_speaker_lines": sum(bool(row["speakers"]) for row in rows),
        "unresolved_speaker_lines": sum(not row["speakers"] for row in rows),
        **dict(Counter(link["status"] for link in links)),
        "low_confidence_alignments": sum(link["status"] == "aligned" and link["confidence"] < .5 for link in links),
    }
    summary = envelope(
        "episode", fingerprint, episode=episode, netflix_episode=netflix,
        reference_track=reference.id, target_tracks=[target.id], timeline="reference_ms",
        inputs=inputs, combined_boundary_ms=boundary, counts=counts, parse_issues=parse_issues,
        artifacts={name: file_digest(episode_dir / name) for name in artifact_names},
    )
    # Written last: a failed intermediate write cannot look like a complete build.
    write_json(summary_path, summary)
    return summary, False


def rebuild_indexes(output: Path, entries: list[dict]) -> dict:
    def all_rows():
        for entry in entries:
            yield from read_jsonl(output / "episodes" / f"{entry['episode']:04d}" / "lines.jsonl")

    write_jsonl(output / "export" / "lines.jsonl", all_rows())
    character_refs, speaker_review, alignment_review = [], [], []
    for row in all_rows():
        ref = {key: row[key] for key in ("episode", "track_id", "cue_id", "start_ms", "end_ms")}
        ref["line_id"] = row["id"]
        if not row["speakers"]:
            speaker_review.append(ref)
        else:
            for name in row["speakers"]:
                character_refs.append({"character": name, **ref})
    for entry in entries:
        root = output / "episodes" / f"{entry['episode']:04d}"
        for path in sorted((root / "align").glob("*.json")):
            artifact = json.loads(path.read_text(encoding="utf-8"))
            alignment_review.extend({"episode": entry["episode"],
                "reference_track": artifact["reference_track"], "target_track": artifact["target_track"],
                **link} for link in artifact["links"] if link["status"] == "aligned" and link["confidence"] < .5)
    character_refs.sort(key=lambda row: (row["character"], row["episode"], row["start_ms"], row["line_id"]))
    write_jsonl(output / "character_index.jsonl", character_refs)
    write_jsonl(output / "speaker_review.jsonl", speaker_review)
    write_jsonl(output / "alignment_review.jsonl", alignment_review)
    return {"character_references": len(character_refs), "unresolved_lines": len(speaker_review), "alignment_review": len(alignment_review)}


def run(args) -> int:
    output = args.output or Path("dataset_v3")
    # An explicit path containing the v2 export is an accidental destructive migration.
    if (output / "episodes").exists() and list((output / "episodes").glob("*.json")):
        raise ValueError(f"{output} contains v2 episode files; choose a separate v3 output directory")
    corpus = load_corpus_config(args.corpus_config)
    reference_sources = discover_japanese(args.japanese_dir, corpus)
    target_sources = discover_chinese(args.chinese_dir, corpus)
    requested = sorted(corpus.expected_episodes) if args.all else [args.episode]
    for episode in requested:
        if episode not in reference_sources or episode not in target_sources:
            raise ValueError(f"episode {episode}: both configured source tracks are required")
    override_path = args.speaker_overrides or Path("curation/speaker_overrides.jsonl")
    overrides = load_overrides(override_path)
    grouped = {}
    for line_id, row in overrides.items():
        match = re.match(r"^E(\d{4})(?::|-)", line_id)
        if not match or int(match[1]) not in corpus.expected_episodes:
            raise ValueError(f"unknown override episode in {line_id}")
        grouped.setdefault(int(match[1]), {})[line_id] = row
    base_inputs = {
        "code_sha256": code_digest(), "corpus_config_sha256": file_digest(args.corpus_config),
        "timing_config": asdict(DEFAULT_TIMING_CONFIG), "alignment_config": asdict(DEFAULT_ALIGNMENT_CONFIG),
    }
    jobs = [(
        episode, *reference_sources[episode], target_sources[episode], output,
        grouped.get(episode, {}), base_inputs, args.force,
    ) for episode in requested]
    if args.jobs < 1:
        raise ValueError("--jobs must be positive")
    if args.jobs == 1:
        results = map(_episode, jobs)
        for entry, cached in results:
            print(f"episode {entry['episode']}: {'cached' if cached else 'built'}, {entry['counts'].get('aligned', 0)} aligned", flush=True)
    else:
        with ProcessPoolExecutor(max_workers=args.jobs) as executor:
            futures = [executor.submit(_episode, job) for job in jobs]
            for future in as_completed(futures):
                entry, cached = future.result()
                print(f"episode {entry['episode']}: {'cached' if cached else 'built'}, {entry['counts'].get('aligned', 0)} aligned", flush=True)
    entries = []
    for path in sorted((output / "episodes").glob("*/episode.json")):
        entry = json.loads(path.read_text(encoding="utf-8"))
        if entry.get("schema") != "episode/3":
            raise ValueError(f"mixed schemas in {path}")
        entries.append(entry)
    indexes = rebuild_indexes(output, entries)
    manifest = envelope("manifest", digest([entry["input_fingerprint"] for entry in entries]),
        episodes=[{key: entry[key] for key in ("episode", "netflix_episode", "input_fingerprint", "counts")} for entry in entries],
        exports={"lines": "export/lines.jsonl", "characters": "character_index.jsonl", "speaker_review": "speaker_review.jsonl", "alignment_review": "alignment_review.jsonl"},
        counts=indexes)
    write_json(output / "manifest.json", manifest)
    print(f"v3 complete: {len(entries)} episodes; {indexes}", flush=True)
    return 0
