"""Reference-track orchestration; each target is aligned independently."""

from __future__ import annotations

from dataclasses import asdict, dataclass, replace
from pathlib import Path

from .ch_annotation_labels import validate_ch_annotation_labels
from .alignment import align_dialogue, alignment_confidence, assign_translation_lines
from .config import (
    DEFAULT_ALIGNMENT_CONFIG, DEFAULT_SELECTION_CONFIG, DEFAULT_TIMING_CONFIG,
    AlignmentConfig, SelectionConfig, TimingConfig,
)
from .conventions import CONVENTION_INTERPRETERS, TrackSelection, select_target_dialogue
from .io import digest, file_digest
from .models import Cue, Track
from .parsers import FORMAT_READERS
from .speakers import speaker_decisions, subtitle_utterances
from .timing import alass_identity, synchronize_target
from .translation_overrides import apply_translation_overrides


@dataclass(frozen=True)
class TrackSpec:
    id: str
    language: str
    role: str
    format: str
    convention: str | None


REFERENCE = TrackSpec("ja-cc", "ja", "reference", "srt", "ja_cc")
TARGET = TrackSpec("zh-fansub", "zh", "target", "ass", "zh_fansub")


def load_track(
    path: Path, episode: int, spec: TrackSpec, *, section_overrides: dict[str, str] | None = None,
    speaker_headers: frozenset[str] = frozenset(),
    ch_annotation_labels: dict[str, dict[str, dict]] | None = None,
) -> Track:
    if spec.format not in FORMAT_READERS:
        raise ValueError(f"unsupported subtitle format: {spec.format}")
    cues = FORMAT_READERS[spec.format](path, f"E{episode:04d}:{spec.id}")
    if spec.convention:
        if spec.convention not in CONVENTION_INTERPRETERS:
            raise ValueError(f"unsupported subtitle convention: {spec.convention}")
        if (section_overrides or ch_annotation_labels) and spec.convention != "zh_fansub":
            raise ValueError("Chinese section/annotation rules require zh_fansub")
        if spec.convention == "zh_fansub":
            if ch_annotation_labels:
                validate_ch_annotation_labels(cues, ch_annotation_labels, file_digest(path))
            cues = CONVENTION_INTERPRETERS[spec.convention](
                cues, section_overrides=section_overrides, ch_annotation_labels=ch_annotation_labels)
        elif spec.convention == "ja_cc":
            cues = CONVENTION_INTERPRETERS[spec.convention](cues, speaker_headers=speaker_headers)
        else:
            cues = CONVENTION_INTERPRETERS[spec.convention](cues)
    else:
        cues = tuple(replace(cue, kind="dialogue" if cue.text and cue.end_ms > cue.start_ms else "annotation") for cue in cues)
    return Track(spec.id, spec.language, spec.role, spec.format, spec.convention, cues)


def eligible_reference(track: Track) -> tuple[Cue, ...]:
    return tuple(cue for cue in track.cues if cue.kind == "dialogue" and cue.text and cue.end_ms > cue.start_ms)


def select_track(
    track: Track, config: SelectionConfig = DEFAULT_SELECTION_CONFIG, rule: dict | None = None,
) -> TrackSelection:
    if track.convention == "zh_fansub":
        selection = select_target_dialogue(track.cues, config, rule)
    else:
        if rule:
            raise ValueError(f"manual selection is unsupported for {track.convention}")
        # Generic tracks use every nonempty, positive-duration dialogue interval.
        selection = TrackSelection(eligible_reference(track))
    ranges = (rule or {}).get("exclude_cue_ranges", [])
    if not ranges:
        return selection
    # Ranges use raw source order, not selected timestamp order. Keep raw cues.
    positions = {cue.id: index for index, cue in enumerate(track.cues)}
    selected_ids = {cue.id for cue in selection.cues}
    excluded = set()
    for span in ranges:
        first, last = span["first"], span["last"]
        if first not in selected_ids or last not in selected_ids:
            raise ValueError(f"exclusion endpoints must be selected dialogue cues: {first}..{last}")
        if positions[first] > positions[last]:
            raise ValueError(f"exclusion range is reversed in source order: {first}..{last}")
        excluded.update(cue.id for cue in track.cues[positions[first]:positions[last] + 1])
    return replace(
        selection, cues=tuple(cue for cue in selection.cues if cue.id not in excluded),
        excluded_cue_ids=tuple(cue.id for cue in selection.cues if cue.id in excluded),
    )


def split_combined_track(
    track: Track, part: int, reference_end_ms: int,
    minimum_ms: int = 1_200_000, maximum_ms: int = 1_680_000, minimum_gap_ms: int = 5_000,
) -> tuple[Track, int]:
    # Comments and empty/invalid events cannot establish a broadcast-break gap.
    evidence = sorted(
        (cue for cue in track.cues if cue.source.get("event_type") == "dialogue"
         and cue.text and cue.end_ms > cue.start_ms),
        key=lambda cue: cue.start_ms,
    )
    if part == 2 and evidence:
        reference_end_ms = max(cue.end_ms for cue in evidence) - reference_end_ms
    candidates = []
    for previous, current in zip(evidence, evidence[1:]):
        gap = current.start_ms - previous.end_ms
        if minimum_ms <= current.start_ms <= maximum_ms and gap >= minimum_gap_ms:
            candidates.append((abs(previous.end_ms - reference_end_ms), -gap, current.start_ms))
    if not candidates:
        raise ValueError("could not locate configured combined-episode split")
    boundary = min(candidates)[2]
    if part not in (1, 2):
        raise ValueError(f"unsupported combined part {part}")
    selected = []
    for cue in track.cues:
        if part == 1 and cue.start_ms < boundary:
            selected.append(cue)
        elif part == 2 and cue.start_ms >= boundary:
            selected.append(replace(cue, start_ms=cue.start_ms - boundary, end_ms=cue.end_ms - boundary))
    return replace(track, cues=tuple(selected)), boundary


def alignment_input_fingerprint(
    reference: Track, target: Track, selection: TrackSelection,
    timing_config: TimingConfig = DEFAULT_TIMING_CONFIG,
    alignment_config: AlignmentConfig = DEFAULT_ALIGNMENT_CONFIG,
) -> str:
    directory = Path(__file__).parent
    return digest({
        "reference": [(cue.id, cue.start_ms, cue.end_ms, [line.id for line in cue.lines if line.text])
                      for cue in eligible_reference(reference)],
        "target": [(cue.id, cue.start_ms, cue.end_ms) for cue in selection.cues],
        "timing_config": asdict(timing_config),
        "alignment_config": asdict(alignment_config),
        "timing_engine": alass_identity(timing_config.executable),
        "algorithm": {name: file_digest(directory / name) for name in ("timing.py", "alignment.py", "config.py")},
    })


def alignment_links(reference_cues: tuple[Cue, ...], synchronized: tuple[Cue, ...], alignment_config: AlignmentConfig) -> list[dict]:
    """Automatic matching/refinement, independent of calibration and manual rules."""
    alignments = align_dialogue(reference_cues, synchronized, alignment_config)
    links = []
    for match in alignments:
        ref_ids = [cue.id for cue in match.reference]
        target_ids = [cue.id for cue in match.target]
        # Content-derived link IDs survive unrelated insertions elsewhere.
        link_id = "A-" + digest([ref_ids, target_ids])[:24]
        links.append({
            "id": link_id, "reference": ref_ids, "target": target_ids,
            "status": "aligned" if ref_ids and target_ids else "reference_only" if ref_ids else "target_only",
            "confidence": alignment_confidence(match), "cost": round(match.cost, 3),
            "line_assignments": assign_translation_lines(match.reference, match.target,
                                                          overlap_tolerance_ms=alignment_config.ordered_overlap_tolerance_ms),
        })
    return links


def alignment_artifact(
    reference: Track, target: Track, selection: TrackSelection,
    timing_config: TimingConfig, alignment_config: AlignmentConfig,
) -> dict:
    reference_cues = eligible_reference(reference)
    synchronized, timing = synchronize_target(reference_cues, selection.cues, timing_config)
    links = alignment_links(reference_cues, synchronized, alignment_config)
    return {
        "schema": "alignment/3", "reference_track": reference.id, "target_track": target.id,
        "alignment_input_fingerprint": alignment_input_fingerprint(reference, target, selection, timing_config, alignment_config),
        "method": {"name": "alass-dp", "timing_config": asdict(timing_config), "alignment_config": asdict(alignment_config)},
        "timing": timing,
        "links": links,
    }


def refine_alignment(artifact: dict, reference: Track, target: Track, decisions: list[dict],
                     *, translation_rules: dict | None = None) -> dict:
    """Refresh speaker-dependent assignments on the saved calibrated clock.

    Manual rules can reconnect DP groups. Restore automatic groups in that case,
    refine with current identities, then reapply explicit corrections last.
    No synchronization or new per-line timestamps are involved.
    """
    corrected = artifact["timing"]["corrected_times"]
    targets = {cue.id: replace(cue, start_ms=corrected[cue.id][0], end_ms=corrected[cue.id][1])
               if cue.id in corrected else cue for cue in target.cues}
    references = {cue.id: cue for cue in reference.cues}
    config = AlignmentConfig(**artifact.get("method", {}).get("alignment_config", {}))
    rules = artifact.get("manual_overrides", {}) if translation_rules is None else translation_rules
    links = artifact["links"]
    if artifact.get("manual_overrides"):
        synchronized = tuple(targets[cue.id] for cue in sorted(target.cues, key=lambda cue: (cue.start_ms, cue.end_ms, cue.id)) if cue.id in corrected)
        links = alignment_links(eligible_reference(reference), synchronized, config)
    identities = {row["line_id"]: row["speakers"] if not row.get("unresolved_speaker_labels") else []
                  for row in decisions if row["source"] != "annotation"}
    refined = [{**link, "line_assignments": assign_translation_lines(
        tuple(references[key] for key in link["reference"]), tuple(targets[key] for key in link["target"]),
        speakers=identities, overlap_tolerance_ms=config.ordered_overlap_tolerance_ms)} for link in links]
    result = {key: value for key, value in artifact.items() if key != "manual_overrides"}
    result["links"] = refined
    return apply_translation_overrides(result, reference, target, rules, set(identities))


def build_episode(
    episode: int, reference: Track, targets: tuple[Track, ...], overrides: dict[str, dict],
    alignment_cache: dict[str, dict] | None = None,
    *, selection_config: SelectionConfig = DEFAULT_SELECTION_CONFIG,
    speaker_labels: dict[str, dict] | None = None,
    selection_rules: dict[str, dict] | None = None,
    timing_config: TimingConfig = DEFAULT_TIMING_CONFIG,
    alignment_config: AlignmentConfig = DEFAULT_ALIGNMENT_CONFIG,
) -> dict:
    if reference.role != "reference" or any(track.role != "target" for track in targets):
        raise ValueError("reference must have role='reference'; every target must have role='target'")
    if len({track.id for track in (reference, *targets)}) != len(targets) + 1:
        raise ValueError("track IDs must be unique")
    target_languages = [track.language for track in targets]
    if len(set(target_languages)) != len(target_languages):
        raise ValueError("web export currently supports one target track per language")
    decisions = speaker_decisions(reference, overrides, speaker_labels)
    alignment_data = []
    selections = {}
    selection_rules = selection_rules or {}
    if set(selection_rules) - {target.id for target in targets}:
        raise ValueError("manual selection rules refer to unknown target tracks")
    for target in targets:
        selection = select_track(target, selection_config, selection_rules.get(target.id))
        candidate = (alignment_cache or {}).get(target.id)
        if candidate and candidate.get("alignment_input_fingerprint") == alignment_input_fingerprint(reference, target, selection, timing_config, alignment_config):
            alignment = candidate
        else:
            alignment = alignment_artifact(reference, target, selection, timing_config, alignment_config)
        alignment_data.append(refine_alignment(alignment, reference, target, decisions, translation_rules={}))
        selections[target.id] = {
            "dialogue_cue_ids": [cue.id for cue in selection.cues],
            "excluded_language_styles": list(selection.excluded_language_styles),
            "excluded_secondary_styles": list(selection.excluded_secondary_styles),
            "excluded_decorative_count": selection.excluded_decorative_count,
            "method": selection.method,
            "runs": list(selection.runs),
            "excluded_cue_ids": list(selection.excluded_cue_ids),
        }
    return {
        "episode": episode, "reference": reference, "targets": targets,
        "alignments": alignment_data, "selections": selections,
        "decisions": decisions, "utterances": subtitle_utterances(reference, decisions),
    }
