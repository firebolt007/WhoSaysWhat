"""Command dispatch and coordination of saved dataset stages."""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from concurrent.futures import ProcessPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path

from .ch_annotation_labels import load_ch_annotation_labels
from .config import AlignmentConfig, SelectionConfig, TimingConfig
from .corpus import discover_chinese, discover_japanese, load_corpus_config
from .export import check_output, export_web_dataset, header_bindings, source_rows
from .identities import EntryRegistry
from .io import append_jsonl, artifacts_intact, code_digest, digest, envelope, file_digest, load_saved_dataset, read_episode_summaries, write_json
from .models import Track
from .pipeline import REFERENCE, TARGET, build_episode, load_track, refine_alignment, split_combined_track
from .rules import load_manual_rules
from .speakers import speaker_is_resolved, include_override_labels, save_speaker_labels, collect_speaker_labels, load_overrides, load_speaker_labels, refresh_characters, scan_speaker_headers, speaker_decisions, speaker_label_keys, speaker_label_progress, subtitle_utterances
from .timing import alass_identity
from .translation_overrides import apply_translation_overrides, load_translation_overrides
from .validate import validate

ROOT = Path(__file__).resolve().parents[2]


def _configuration(args) -> tuple:
    corpus = load_corpus_config(args.corpus_config)
    return corpus, load_manual_rules(args.manual_rules, corpus.expected_episodes)


def _speaker_curation(args) -> tuple[dict, dict]:
    """Load selected speaker files; a None path disables that input."""
    for path in (args.speaker_labels, args.speaker_overrides):
        if path is not None and not path.is_file():
            raise ValueError(f"{path}: speaker curation file not found")
    labels = load_speaker_labels(args.speaker_labels) if args.speaker_labels is not None else {}
    overrides = load_overrides(args.speaker_overrides) if args.speaker_overrides is not None else {}
    if args.speaker_labels is not None:
        labels = include_override_labels(labels, overrides)
    return labels, overrides


def save_dataset_manifest(output: Path) -> list[dict]:
    """Finish the processing stage before any web files are exported."""
    entries = read_episode_summaries(output)
    write_json(output / "manifest.json", envelope(
        "dataset", digest([entry["input_fingerprint"] for entry in entries]), episodes=entries,
    ))
    return entries


def _dialogue_labels(reference: Track, labels: dict[str, dict], overrides: dict[str, dict]) -> dict[str, dict]:
    used = {
        marker for cue in reference.cues if cue.kind == "dialogue"
        for line in cue.lines if line.text and line.label and line.label.type != "annotation"
        for marker in speaker_label_keys(line.label.raw)
    }
    used.update(key for row in overrides.values() for marker in row["speakers"] for key in speaker_label_keys(marker))
    return {marker: {"type": row["type"], "speakers": row["speakers"]}
            for marker, row in labels.items() if marker in used}


def build_episode_files(job: tuple) -> tuple[dict, bool]:
    episode, netflix, reference_path, target_source, output, overrides, base_inputs, force = job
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
    reference = load_track(reference_path, episode, REFERENCE,
                           speaker_headers=frozenset(base_inputs.get("speaker_headers", [])))
    inputs = {
        **base_inputs, "episode": episode, "netflix_episode": netflix,
        "speaker_headers": sorted({line.label.raw for cue in reference.cues for line in cue.lines if line.header_line_id}),
        "speaker_labels": _dialogue_labels(reference, base_inputs.get("speaker_labels", {}), overrides),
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
        intact = artifacts_intact(episode_dir, existing)
        if existing.get("input_fingerprint") == fingerprint and intact:
            return existing, True
        if intact:
            for path in (episode_dir / "align").glob("*.json"):
                artifact = json.loads(path.read_text(encoding="utf-8"))
                alignment_cache[artifact["target_track"]] = artifact

    target = load_track(target_source.path, episode, TARGET,
                        section_overrides=selection_rules.get(TARGET.id, {}).get("section_overrides"),
                        ch_annotation_labels=base_inputs.get("ch_annotation_labels", {}))
    boundary = None
    if target_source.combined_part is not None:
        ref_end = max(cue.end_ms for cue in reference.cues)
        target, boundary = split_combined_track(target, target_source.combined_part, ref_end)
        if set(base_inputs.get("ch_annotation_labels", {})) - {cue.id for cue in target.cues}:
            raise ValueError(f"episode {episode}: Chinese annotation review refers to the other combined episode part")
    data = build_episode(
        episode, reference, (target,), overrides, alignment_cache,
        selection_config=SelectionConfig(**base_inputs.get("selection_config", {})),
        selection_rules=selection_rules,
        timing_config=timing_config,
        alignment_config=AlignmentConfig(**base_inputs.get("alignment_config", {})),
        speaker_labels=inputs["speaker_labels"],
    )
    translation_rules = base_inputs.get("translation_overrides", {})
    spoken_ids = {row["line_id"] for row in data["decisions"] if row["source"] != "annotation"}
    data["alignments"] = [apply_translation_overrides(artifact, reference, target, translation_rules, spoken_ids)
                          for artifact, target in zip(data["alignments"], data["targets"], strict=True)]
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
    speech = [row for row in data["decisions"] if row["source"] != "annotation"]
    counts = {
        "reference_cues": len(reference.cues), "target_cues": len(target.cues),
        "spoken_lines": len(speech),
        "resolved_speaker_lines": sum(speaker_is_resolved(row) for row in speech),
        "unresolved_speaker_lines": sum(not speaker_is_resolved(row) for row in speech),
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


def _group_overrides(overrides: dict[str, dict], expected_episodes: set[int]) -> dict[int, dict]:
    grouped = {}
    for line_id, row in overrides.items():
        match = re.match(r"^E(\d{4}):", line_id)
        if not match or int(match[1]) not in expected_episodes:
            raise ValueError(f"unknown override episode in {line_id}")
        grouped.setdefault(int(match[1]), {})[line_id] = row
    return grouped


def _speaker_state(decision: dict) -> dict:
    state = {"speakers": decision["speakers"], "source": decision["source"],
             "speaker_labels": decision.get("speaker_labels", []),
             "unresolved_speaker_labels": decision.get("unresolved_speaker_labels", [])}
    review = decision.get("review", {})
    state.update({key: review[key] for key in ("confidence", "method") if key in review})
    return state


def update_dataset(args, changes: list[dict]) -> int:
    """Recompute saved speaker decisions from the selected speaker curation files.

    --speaker_labels/--speaker_overrides default to the curation/ files. Rewrite
    decisions, utterances, line assignments and web views; preserve tracks and calibration.
    """
    corpus, manual = _configuration(args)
    with EntryRegistry(manual["entry_registry_path"]) as registry:
        output = args.output
        check_output(output, args.web_output, registry)
        entries = load_saved_dataset(output)
        built = {entry["episode"] for entry in entries}
        if built - corpus.expected_episodes:
            raise ValueError("saved episodes do not match the corpus configuration")
        requested = built if args.episode is None else {args.episode}
        if requested - built:
            raise ValueError(f"no saved episode {args.episode}; run build before update")
        labels, overrides = _speaker_curation(args)
        grouped = _group_overrides(overrides, corpus.expected_episodes)
        speaker_code = code_digest()
        sources, updates = {}, []
        # Preflight every saved artifact and every requested override before writes.
        for entry in entries:
            episode = entry["episode"]
            root = output / "episodes" / f"{episode:04d}"
            path = root / f"tracks/{entry['reference_track']}.json"
            sources[episode] = (entry["netflix_episode"], path)
            reference = Track.from_dict(json.loads(path.read_text(encoding="utf-8"))["track"])
            spoken = {line.id: line.text for cue in reference.cues if cue.kind == "dialogue"
                      for line in cue.lines if line.text}
            registered = {row["line_id"]: row["text"] for row in registry.records.get(episode, [])
                          if row["line_id"] is not None}
            exportable = {row["id"]: row["text"] for row in source_rows(reference)}
            exportable.update(header_bindings(reference))
            if (spoken != {key: value for key, value in registered.items() if key in spoken}
                    or any(exportable.get(key) != value for key, value in registered.items())):
                raise ValueError(f"episode {episode}: saved UUID bindings do not match the track; restore the registry or run a normal build")
            if episode not in requested:
                continue
            inputs = {**entry["inputs"], "speaker_labels": _dialogue_labels(reference, labels, grouped.get(episode, {})),
                      "overrides": grouped.get(episode, {}), "speaker_code_sha256": speaker_code}
            fingerprint = digest(inputs)
            if not args.force and entry["input_fingerprint"] == fingerprint:
                continue
            decisions = speaker_decisions(reference, inputs["overrides"], inputs["speaker_labels"])
            spoken_ids = {row["line_id"] for row in decisions if row["source"] != "annotation"}
            if set(inputs.get("translation_overrides", {})) - spoken_ids:
                raise ValueError(f"episode {episode}: manual translation line became annotation; remove its translation correction and rebuild before update")
            alignment_updates = []
            previous_translations, current_translations = {}, {}
            for track_id in entry["target_tracks"]:
                name = f"align/{reference.id}__{track_id}.json"
                original = json.loads((root / name).read_text(encoding="utf-8"))
                target = Track.from_dict(json.loads((root / f"tracks/{track_id}.json").read_text(encoding="utf-8"))["track"])
                refined = refine_alignment(original, reference, target, decisions)
                for artifact, state in ((original, previous_translations), (refined, current_translations)):
                    for link in artifact["links"]:
                        for assignment in link["line_assignments"]:
                            for key in assignment["reference"]:
                                state.setdefault(key, {})[track_id] = {"cue_ids": assignment["target"], "method": assignment["method"]}
                if refined != original:
                    alignment_updates.append((name, {**refined, "input_fingerprint": fingerprint}))
            previous = json.loads((root / "speakers.json").read_text(encoding="utf-8"))["decisions"]
            source_labels = {line.id: list(speaker_label_keys(line.label.raw)) if line.label else []
                             for cue in reference.cues for line in cue.lines}
            before = {row["line_id"]: _speaker_state({**row, "speaker_labels": row.get("speaker_labels", source_labels.get(row["line_id"], []))})
                      for row in previous}
            after = {row["line_id"]: _speaker_state(row) for row in decisions}
            for state, translations in ((before, previous_translations), (after, current_translations)):
                for key in state:
                    state[key]["translations"] = translations.get(key, {})
            line_changes = [{"line_id": key, "before": before.get(key), "after": after.get(key)}
                            for key in sorted(before.keys() | after.keys()) if before.get(key) != after.get(key)]
            updates.append((entry, inputs, fingerprint, decisions, subtitle_utterances(reference, decisions), line_changes, alignment_updates))
        save_speaker_labels(args.speaker_labels, labels)
        for entry, inputs, fingerprint, decisions, utterances, line_changes, alignment_updates in updates:
            root = output / "episodes" / f"{entry['episode']:04d}"
            artifacts = dict(entry["artifacts"])
            for name, value in [
                *alignment_updates,
                ("speakers.json", envelope("speakers", fingerprint, episode=entry["episode"], decisions=decisions)),
                ("utterances.json", envelope("utterances", fingerprint, episode=entry["episode"],
                                             segmentation="subtitle_speech_units", utterances=utterances)),
            ]:
                write_json(root / name, value)
                if name == "speakers.json":
                    # Count only completed writes, even if a later artifact or
                    # website publication fails.
                    changes.extend(line_changes)
                artifacts[name] = file_digest(root / name)
            speech = [row for row in decisions if row["source"] != "annotation"]
            alignment = json.loads((root / f"align/{entry['reference_track']}__{entry['target_tracks'][0]}.json").read_text())
            alignment_counts = Counter(link["status"] for link in alignment["links"])
            alignment_counts["low_confidence_alignments"] = sum(link["status"] == "aligned" and link["confidence"] < .5 for link in alignment["links"])
            updated = {**entry, "input_fingerprint": fingerprint, "inputs": inputs, "artifacts": artifacts,
                       "counts": {**{k: v for k, v in entry["counts"].items() if k not in {"aligned", "reference_only", "target_only", "low_confidence_alignments"}},
                                  **alignment_counts, "spoken_lines": len(speech),
                                  "resolved_speaker_lines": sum(speaker_is_resolved(row) for row in speech),
                                  "unresolved_speaker_lines": sum(not speaker_is_resolved(row) for row in speech)}}
            write_json(root / "episode.json", updated)
            print(f"episode {entry['episode']}: speakers updated", flush=True)
        saved_overrides = {key: row for key, row in overrides.items() if int(key[1:5]) in built}
        characters = refresh_characters(sources, labels, saved_overrides, manual["characters_path"], saved_tracks=True)
        save_dataset_manifest(output)
        indexes = export_web_dataset(output, args.web_output, registry, characters)
        print(f"speakers complete: {len(updates)} updated, {len(requested) - len(updates)} cached; {indexes}", flush=True)
        return 0


def build_dataset(args) -> int:
    """Process raw subtitles with optional speaker curation, then save and export."""
    corpus, manual = _configuration(args)
    with EntryRegistry(manual["entry_registry_path"]) as registry:
        output = args.output
        check_output(output, args.web_output, registry)
        reference_sources = discover_japanese(args.japanese_dir, corpus)
        target_sources = discover_chinese(args.chinese_dir, corpus)
        requested = sorted(corpus.expected_episodes) if args.all else [args.episode]
        for episode in requested:
            if episode not in reference_sources or episode not in target_sources:
                raise ValueError(f"episode {episode}: both configured source tracks are required")
        translations = (load_translation_overrides(manual["translation_overrides_path"], registry.records, set(requested))
                        if args.manual_timing == "on" else {})
        labels, overrides = _speaker_curation(args)
        print("speaker labels: " + json.dumps(speaker_label_progress(labels), ensure_ascii=False), flush=True)
        grouped = _group_overrides(overrides, corpus.expected_episodes)
        ch_labels = load_ch_annotation_labels(args.ch_annotation_labels) if args.ch_annotation_labels is not None else {}
        ch_by_episode = {}
        for cue_id, entries in ch_labels.items():
            episode = int(cue_id[1:5])
            if episode not in corpus.expected_episodes:
                raise ValueError(f"Chinese annotation label refers to unknown episode: {episode}")
            ch_by_episode.setdefault(episode, {})[cue_id] = entries
        headers = scan_speaker_headers(reference_sources, labels)
        print(f"standalone speaker candidates: {len(headers)}", flush=True)
        base_inputs = {
            "speaker_headers": sorted(headers),
            "manual_timing": args.manual_timing == "on",
            "code_sha256": code_digest(), "corpus_config_sha256": file_digest(args.corpus_config),
            "speaker_labels": {marker: {"type": row["type"], "speakers": row["speakers"]} for marker, row in labels.items()},
            **{key: manual[key] for key in ("selection_config", "timing_config", "alignment_config")},
        }
        jobs = [(
            episode, *reference_sources[episode], target_sources[episode], output,
            grouped.get(episode, {}), {**base_inputs, "selection_rules": manual["episodes"].get(episode, {}),
                                     "ch_annotation_labels": ch_by_episode.get(episode, {}),
                                     "translation_overrides": translations.get(episode, {})}, args.force,
        ) for episode in requested]
        if args.jobs < 1:
            raise ValueError("--jobs must be positive")
        if args.jobs == 1:
            results = map(build_episode_files, jobs)
            for entry, cached in results:
                print(f"episode {entry['episode']}: {'cached' if cached else 'built'}, {entry['counts'].get('aligned', 0)} aligned", flush=True)
        else:
            with ProcessPoolExecutor(max_workers=args.jobs) as executor:
                futures = [executor.submit(build_episode_files, job) for job in jobs]
                for future in as_completed(futures):
                    entry, cached = future.result()
                    print(f"episode {entry['episode']}: {'cached' if cached else 'built'}, {entry['counts'].get('aligned', 0)} aligned", flush=True)
        save_speaker_labels(args.speaker_labels, labels)
        entries = save_dataset_manifest(output)
        sources = {entry["episode"]: (entry["netflix_episode"], output / "episodes" / f"{entry['episode']:04d}" / f"tracks/{entry['reference_track']}.json")
                   for entry in entries}
        saved_overrides = {key: row for key, row in overrides.items() if int(key[1:5]) in sources}
        characters = refresh_characters(sources, labels, saved_overrides, manual["characters_path"], saved_tracks=True)
        indexes = export_web_dataset(output, args.web_output, registry, characters)
        print(f"v3 complete: {len(entries)} episodes; {indexes}", flush=True)
        return 0


def collect_labels(args) -> int:
    """Refresh the editable speaker-label inventory and character presence."""
    corpus, manual = _configuration(args)
    sources = discover_japanese(args.japanese_dir, corpus)
    progress = collect_speaker_labels(sources, manual["speaker_labels_path"], load_overrides(manual["speaker_overrides_path"]))
    refresh_characters(sources, load_speaker_labels(manual["speaker_labels_path"]),
                       load_overrides(manual["speaker_overrides_path"]), manual["characters_path"])
    print(json.dumps({"file": str(manual["speaker_labels_path"]), **progress}, ensure_ascii=False, indent=2))
    return 0


def export_dataset(args) -> int:
    """Export saved decisions as-is; do not apply fresh speaker corrections."""
    _, manual = _configuration(args)
    characters = json.loads(manual["characters_path"].read_text(encoding="utf-8"))
    if not isinstance(characters, dict) or not isinstance(characters.get("characters"), list):
        raise ValueError(f"{manual['characters_path']}: expected a character catalog")
    with EntryRegistry(manual["entry_registry_path"]) as registry:
        counts = export_web_dataset(args.output, args.web_output, registry, characters)
    print(f"export complete: {counts}", flush=True)
    return 0


def validate_dataset(args) -> int:
    """Verify saved dataset, browser data and UUID bindings without writes."""
    print(json.dumps(validate(args.output, args.web_output, args.entry_registry), indent=2))
    return 0


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)

    configuration = argparse.ArgumentParser(add_help=False)
    configuration.add_argument("--corpus-config", type=Path, default=ROOT / "corpus_config.json")
    configuration.add_argument("--manual-rules", type=Path, default=ROOT / "curation/manual_rules.json")
    outputs = argparse.ArgumentParser(add_help=False)
    outputs.add_argument("--output", type=Path, default=ROOT / "data/dataset_v3", help="saved processing dataset")
    outputs.add_argument("--web-output", type=Path, default=ROOT / "data/views/web", help="generated browser data")

    build = commands.add_parser("build", parents=[configuration, outputs], description=build_dataset.__doc__,
                                help="process raw subtitles, save episodes, then export web data")
    build.set_defaults(handler=build_dataset)
    build.add_argument("--japanese-dir", type=Path, default=ROOT / "data/raw/gintama_cc")
    build.add_argument("--chinese-dir", type=Path, default=ROOT / "data/raw/gintama_subt")
    build.add_argument("--jobs", type=int, default=1, help="parallel episode builds")
    build.add_argument("--manual_timing", choices=("on", "off"), default="on",
                       help="apply UUID translation overrides (default: on); off restores automatic assignments")
    build.add_argument("--ch_annotation_labels", nargs="?", type=Path, default=None,
                       const=ROOT / "curation/ch_annotation_labels.json", metavar="PATH",
                       help="apply reviewed Chinese roles; no PATH uses curation/ch_annotation_labels.json; omitted uses automatic extraction only")
    update = commands.add_parser("update", parents=[configuration, outputs], description=update_dataset.__doc__,
                                 help="recompute speakers and line assignments, then export; reuse saved calibration")
    update.set_defaults(handler=update_dataset)
    update.add_argument("--update-log", type=Path, default=ROOT / "reports/dataset_updates.jsonl",
                        help="append timestamp and changed line IDs to this history")
    for command in (build, update):
        command.add_argument("--speaker_overrides", nargs="?", type=Path, default=ROOT / "curation/speaker_overrides.jsonl",
                             const=ROOT / "curation/speaker_overrides.jsonl", metavar="PATH",
                             help="line overrides; defaults to curation/speaker_overrides.jsonl")
        command.add_argument("--speaker_labels", nargs="?", type=Path, default=ROOT / "curation/speaker_labels.json",
                             const=ROOT / "curation/speaker_labels.json", metavar="PATH",
                             help="Japanese label mappings; defaults to curation/speaker_labels.json")
        scope = command.add_mutually_exclusive_group(required=command is build)
        scope.add_argument("--episode", type=int, help="overall episode number")
        scope.add_argument("--all", action="store_true", help="all source episodes (build) or saved episodes (update)")
        command.add_argument("--force", action="store_true", help="ignore unchanged-input caches")

    export = commands.add_parser("export", parents=[configuration, outputs], description=export_dataset.__doc__,
                                 help="regenerate web files from saved results; no raw subtitles or ALASS")
    export.set_defaults(handler=export_dataset)
    collect = commands.add_parser("collect-speakers", parents=[configuration], description=collect_labels.__doc__,
                                  help="refresh editable label inventory and character presence from Japanese sources")
    collect.add_argument("--japanese-dir", type=Path, default=ROOT / "data/raw/gintama_cc")
    collect.set_defaults(handler=collect_labels)
    check = commands.add_parser("validate", parents=[outputs], description=validate_dataset.__doc__,
                                help="verify saved dataset, web data and UUID bindings")
    check.add_argument("--entry-registry", type=Path, default=ROOT / "curation/entry_ids")
    check.set_defaults(handler=validate_dataset)
    return parser.parse_args(argv)


def run(args) -> int:
    """Dispatch one operation; updates retain their existing audit behavior."""
    if args.command != "update":
        return args.handler(args)
    record = {"timestamp": datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
              "operation": "update", "changes": []}
    try:
        result = args.handler(args, record["changes"])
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


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    try:
        return run(args)
    except (OSError, ValueError, RuntimeError) as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
