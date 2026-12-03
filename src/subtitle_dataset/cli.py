"""Build/cache episode artifacts and publish joined JSONL views."""

from __future__ import annotations

import json
import re
import sys
from collections import Counter
from concurrent.futures import ProcessPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path

from .config import AlignmentConfig, SelectionConfig, TimingConfig
from .corpus import discover_chinese, discover_japanese, load_corpus_config
from .export import episode_web_lines, rebuild_indexes
from .io import append_jsonl, code_digest, digest, file_digest, write_json, write_jsonl
from .identities import EntryRegistry
from .models import Track
from .pipeline import REFERENCE, TARGET, build_episode, load_track, split_combined_track
from .speakers import collect_speaker_labels, load_overrides, load_speaker_labels, refresh_characters, speaker_decisions, speaker_label_keys, speaker_label_progress, subtitle_utterances
from .rules import load_manual_rules
from .timing import alass_identity


def envelope(schema: str, fingerprint: str, **values) -> dict:
    return {"schema": schema + "/3", "schema_version": 3, "input_fingerprint": fingerprint, **values}


def _dialogue_labels(reference: Track, labels: dict[str, dict]) -> dict[str, dict]:
    used = {
        marker for cue in reference.cues if cue.kind == "dialogue"
        for line in cue.lines if line.text and line.label and line.label.type != "annotation"
        for marker in speaker_label_keys(line.label.raw)
    }
    return {marker: {"type": row["type"], "speakers": row["speakers"]}
            for marker, row in labels.items() if marker in used}


def _artifacts_intact(root: Path, summary: dict) -> bool:
    return bool(summary.get("artifacts")) and all(
        (root / name).is_file() and file_digest(root / name) == checksum
        for name, checksum in summary.get("artifacts", {}).items()
    )


def _episode(job: tuple) -> tuple[dict, bool]:
    episode, netflix, reference_path, target_source, output, overrides, base_inputs, force = job
    # get the input fingerprint and the path
    reference_hash = file_digest(reference_path)
    target_hash = file_digest(target_source.path)
    timing_config = TimingConfig(**base_inputs.get("timing_config", {}))
    selection_rules = base_inputs.get("selection_rules", {})
    for track_id, rule in selection_rules.items():
        if track_id != TARGET.id:
            raise ValueError(f"episode {episode}: unknown target track {track_id}")
        if rule["source_sha256"] != target_hash:
            raise ValueError(f"episode {episode}: source changed; review manual selection rules")
        if rule.get("reference_sha256", reference_hash) != reference_hash:
            raise ValueError(f"episode {episode}: reference changed; review manual selection rules")
    reference = load_track(reference_path, episode, REFERENCE)
    inputs = {
        **base_inputs, "episode": episode, "netflix_episode": netflix,
        "speaker_labels": _dialogue_labels(reference, base_inputs.get("speaker_labels", {})),
        "reference": {"path": str(reference_path), "sha256": reference_hash},
        "target": {"path": str(target_source.path), "sha256": target_hash, "combined_part": target_source.combined_part},
        "overrides": overrides,
        "timing_engine": alass_identity(timing_config.executable),
    }
    fingerprint = digest(inputs)
    episode_dir = output / "episodes" / f"{episode:04d}"
    summary_path = episode_dir / "episode.json"
    alignment_cache = {}
    if not force and summary_path.exists():
        existing = json.loads(summary_path.read_text(encoding="utf-8"))
        intact = _artifacts_intact(episode_dir, existing)
        if existing.get("input_fingerprint") == fingerprint and intact:
            return existing, True
        if intact:
            for path in (episode_dir / "align").glob("*.json"):
                artifact = json.loads(path.read_text(encoding="utf-8"))
                alignment_cache[artifact["target_track"]] = artifact

    target = load_track(target_source.path, episode, TARGET,
                        section_overrides=selection_rules.get(TARGET.id, {}).get("section_overrides"))
    boundary = None
    if target_source.combined_part is not None:
        ref_end = max(cue.end_ms for cue in reference.cues)
        target, boundary = split_combined_track(target, target_source.combined_part, ref_end)
    data = build_episode(
        episode, reference, (target,), overrides, alignment_cache,
        selection_config=SelectionConfig(**base_inputs.get("selection_config", {})),
        selection_rules=selection_rules,
        timing_config=timing_config,
        alignment_config=AlignmentConfig(**base_inputs.get("alignment_config", {})),
        speaker_labels=inputs["speaker_labels"],
    )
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
    links = data["alignments"][0]["links"]
    parse_issues = [
        {"track_id": track.id, "cue_id": cue.id, "issue": cue.source["parse_issue"]}
        for track in (reference, target) for cue in track.cues if "parse_issue" in cue.source
    ]
    counts = {
        "reference_cues": len(reference.cues), "target_cues": len(target.cues),
        "spoken_lines": len(data["decisions"]),
        "resolved_speaker_lines": sum(bool(row["speakers"]) for row in data["decisions"]),
        "unresolved_speaker_lines": sum(not row["speakers"] for row in data["decisions"]),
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


def read_episode_summaries(output: Path) -> list[dict]:
    entries = []
    for path in sorted((output / "episodes").glob("*/episode.json")):
        entry = json.loads(path.read_text(encoding="utf-8"))
        if entry.get("schema") != "episode/3":
            raise ValueError(f"mixed schemas in {path}")
        entries.append(entry)
    return entries


def publish_dataset(output: Path, web_output: Path, entries: list[dict],
                    registry: EntryRegistry, characters: dict) -> dict:
    """Publish one web row copy, derived only from saved canonical artifacts."""
    dataset_manifest = envelope("dataset", digest([entry["input_fingerprint"] for entry in entries]),
                                episodes=entries)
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
    write_json(output / "manifest.json", dataset_manifest)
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


def run(args) -> int:
    if not args.update_speakers:
        return _run_command(args)
    record = {"timestamp": datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
              "operation": "update-speakers", "changes": []}
    try:
        result = _run_command(args, record["changes"])
    except Exception as error:
        record.update(result="failure", error=str(error))
        try:
            append_jsonl(args.update_log, record)
        except OSError as log_error:
            print(f"could not write update history: {log_error}", file=sys.stderr)
        raise
    record["result"] = "success"
    append_jsonl(args.update_log, record)
    return result


def _run_command(args, changes: list[dict] | None = None) -> int:
    corpus = load_corpus_config(args.corpus_config)
    manual = load_manual_rules(args.manual_rules, corpus.expected_episodes)
    if args.collect_speakers:
        sources = discover_japanese(args.japanese_dir, corpus)
        progress = collect_speaker_labels(
            sources, manual["speaker_labels_path"],
        )
        refresh_characters(sources, load_speaker_labels(manual["speaker_labels_path"]),
                           load_overrides(manual["speaker_overrides_path"]), manual["characters_path"])
        print(json.dumps({"file": str(manual["speaker_labels_path"]), **progress}, ensure_ascii=False, indent=2))
        return 0
    with EntryRegistry(manual["entry_registry_path"]) as registry:
        if args.update_speakers:
            return _update_speakers(args, corpus, manual, registry, changes)
        return _run(args, corpus, manual, registry)


def _check_output(output: Path, web_output: Path, registry: EntryRegistry) -> None:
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


def _group_overrides(overrides: dict[str, dict], expected_episodes: set[int]) -> dict[int, dict]:
    grouped = {}
    for line_id, row in overrides.items():
        match = re.match(r"^E(\d{4}):", line_id)
        if not match or int(match[1]) not in expected_episodes:
            raise ValueError(f"unknown override episode in {line_id}")
        grouped.setdefault(int(match[1]), {})[line_id] = row
    return grouped


def _speaker_state(decision: dict) -> dict:
    state = {"speakers": decision["speakers"], "source": decision["source"]}
    review = decision.get("review", {})
    state.update({key: review[key] for key in ("confidence", "method") if key in review})
    return state


def _update_speakers(args, corpus, manual: dict, registry: EntryRegistry, changes: list[dict]) -> int:
    """Reapply curation to saved evidence, without raw parsing or alignment."""
    output = args.output or Path("data/dataset_v3")
    _check_output(output, args.web_output, registry)
    entries = read_episode_summaries(output)
    if not entries:
        raise ValueError("no saved v3 episodes; build the dataset before --update-speakers")
    built = {entry["episode"] for entry in entries}
    if built - corpus.expected_episodes:
        raise ValueError("saved episodes do not match the corpus configuration")
    requested = built if args.episode is None else {args.episode}
    if requested - built:
        raise ValueError(f"no saved episode {args.episode}; build it before --update-speakers")
    overrides = load_overrides(manual["speaker_overrides_path"])
    grouped = _group_overrides(overrides, corpus.expected_episodes)
    labels = load_speaker_labels(manual["speaker_labels_path"])
    speaker_code = code_digest()
    sources, updates = {}, []
    # Preflight every saved artifact and every requested override before writes.
    for entry in entries:
        episode = entry["episode"]
        root = output / "episodes" / f"{episode:04d}"
        required = {"speakers.json", "utterances.json", f"tracks/{entry['reference_track']}.json"}
        required.update(f"tracks/{target}.json" for target in entry["target_tracks"])
        required.update(f"align/{entry['reference_track']}__{target}.json" for target in entry["target_tracks"])
        if not required <= entry.get("artifacts", {}).keys() or not _artifacts_intact(root, entry):
            raise ValueError(f"episode {episode}: saved artifacts missing or modified; run a normal build first")
        path = root / f"tracks/{entry['reference_track']}.json"
        sources[episode] = (entry["netflix_episode"], path)
        reference = Track.from_dict(json.loads(path.read_text(encoding="utf-8"))["track"])
        spoken = {line.id: line.text for cue in reference.cues if cue.kind == "dialogue"
                  for line in cue.lines if line.text}
        registered = {row["line_id"]: row["text"] for row in registry.records.get(episode, [])
                      if row["line_id"] is not None}
        if spoken != registered:
            raise ValueError(f"episode {episode}: saved UUID bindings do not match the track; restore the registry or run a normal build")
        if episode not in requested:
            continue
        inputs = {**entry["inputs"], "speaker_labels": _dialogue_labels(reference, labels),
                  "overrides": grouped.get(episode, {}), "speaker_code_sha256": speaker_code}
        fingerprint = digest(inputs)
        if not args.force and entry["input_fingerprint"] == fingerprint:
            continue
        decisions = speaker_decisions(reference, inputs["overrides"], inputs["speaker_labels"])
        previous = json.loads((root / "speakers.json").read_text(encoding="utf-8"))["decisions"]
        before = {row["line_id"]: _speaker_state(row) for row in previous}
        after = {row["line_id"]: _speaker_state(row) for row in decisions}
        line_changes = [{"line_id": key, "before": before.get(key), "after": after.get(key)}
                        for key in sorted(before.keys() | after.keys()) if before.get(key) != after.get(key)]
        updates.append((entry, inputs, fingerprint, decisions, subtitle_utterances(reference, decisions), line_changes))
    for entry, inputs, fingerprint, decisions, utterances, line_changes in updates:
        root = output / "episodes" / f"{entry['episode']:04d}"
        artifacts = dict(entry["artifacts"])
        for name, value in (
            ("speakers.json", envelope("speakers", fingerprint, episode=entry["episode"], decisions=decisions)),
            ("utterances.json", envelope("utterances", fingerprint, episode=entry["episode"],
                                         segmentation="subtitle_speech_units", utterances=utterances)),
        ):
            write_json(root / name, value)
            if name == "speakers.json":
                # Count only completed writes, even if a later artifact or
                # website publication fails.
                changes.extend(line_changes)
            artifacts[name] = file_digest(root / name)
        updated = {**entry, "input_fingerprint": fingerprint, "inputs": inputs, "artifacts": artifacts,
                   "counts": {**entry["counts"], "spoken_lines": len(decisions),
                              "resolved_speaker_lines": sum(bool(row["speakers"]) for row in decisions),
                              "unresolved_speaker_lines": sum(not row["speakers"] for row in decisions)}}
        write_json(root / "episode.json", updated)
        print(f"episode {entry['episode']}: speakers updated", flush=True)
    saved_overrides = {key: row for key, row in overrides.items() if int(key[1:5]) in built}
    characters = refresh_characters(sources, labels, saved_overrides, manual["characters_path"], saved_tracks=True)
    indexes = publish_dataset(output, args.web_output, read_episode_summaries(output), registry, characters)
    print(f"speakers complete: {len(updates)} updated, {len(requested) - len(updates)} cached; {indexes}", flush=True)
    return 0


def _run(args, corpus, manual: dict, registry: EntryRegistry) -> int:
    output = args.output or Path("data/dataset_v3")
    _check_output(output, args.web_output, registry)
    reference_sources = discover_japanese(args.japanese_dir, corpus)
    target_sources = discover_chinese(args.chinese_dir, corpus)
    requested = sorted(corpus.expected_episodes) if args.all else [args.episode]
    for episode in requested:
        if episode not in reference_sources or episode not in target_sources:
            raise ValueError(f"episode {episode}: both configured source tracks are required")
    overrides = load_overrides(manual["speaker_overrides_path"])
    labels = load_speaker_labels(manual["speaker_labels_path"])
    print("speaker labels: " + json.dumps(speaker_label_progress(labels), ensure_ascii=False), flush=True)
    grouped = _group_overrides(overrides, corpus.expected_episodes)
    characters = refresh_characters(reference_sources, labels, overrides, manual["characters_path"])
    base_inputs = {
        "code_sha256": code_digest(), "corpus_config_sha256": file_digest(args.corpus_config),
        "speaker_labels": {marker: {"type": row["type"], "speakers": row["speakers"]} for marker, row in labels.items()},
        **{key: manual[key] for key in ("selection_config", "timing_config", "alignment_config")},
    }
    jobs = [(
        episode, *reference_sources[episode], target_sources[episode], output,
        grouped.get(episode, {}), {**base_inputs, "selection_rules": manual["episodes"].get(episode, {})}, args.force,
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
    entries = read_episode_summaries(output)
    indexes = publish_dataset(output, args.web_output, entries, registry, characters)
    print(f"v3 complete: {len(entries)} episodes; {indexes}", flush=True)
    return 0
