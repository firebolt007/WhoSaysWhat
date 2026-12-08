"""Dynamic programming over a reference track and any target language."""

from __future__ import annotations

import math
from typing import Sequence

from .config import AlignmentConfig, DEFAULT_ALIGNMENT_CONFIG
from .models import Alignment, Cue


def interval(items: Sequence[Cue]) -> tuple[int, int]:
    return min(item.start_ms for item in items), max(item.end_ms for item in items)


def assign_translation_lines(
    reference: Sequence[Cue], target: Sequence[Cue], *,
    speakers: dict[str, list[str]] | None = None,
    overlap_tolerance_ms: int = DEFAULT_ALIGNMENT_CONFIG.ordered_overlap_tolerance_ms,
) -> list[dict]:
    """Refine a cue group without splitting text or inventing line timestamps.

    Timing separates disconnected overlap components. Equal counts of
    chronologically ordered dialogue lines/cues with small overlaps are paired by
    order only when every line has one known speaker and the group spans speakers.
    All other multi-line components keep a shared translation.
    """
    speakers = speakers or {}
    line_ids = [line.id for cue in reference for line in cue.lines if line.text]
    target_ids = [cue.id for cue in target]
    if not line_ids or not target_ids:
        return []
    if len(line_ids) == 1:
        return [{"reference": line_ids, "target": target_ids, "method": "direct"}]
    shared = [{"reference": line_ids, "target": target_ids, "method": "shared"}]
    if len(target_ids) == 1:
        return shared
    if len(reference) > 1:
        # Connect only intervals with positive overlap, on the corrected clock.
        neighbors = {index: set() for index in range(len(reference) + len(target))}
        for i, ref in enumerate(reference):
            for j, cue in enumerate(target, len(reference)):
                if max(ref.start_ms, cue.start_ms) < min(ref.end_ms, cue.end_ms):
                    neighbors[i].add(j)
                    neighbors[j].add(i)
        pending = set(neighbors)
        components = []
        while pending:
            component, stack = set(), [min(pending)]
            while stack:
                node = stack.pop()
                if node not in component:
                    component.add(node)
                    stack.extend(neighbors[node] - component)
            pending.difference_update(component)
            refs = [cue for i, cue in enumerate(reference) if i in component]
            targets = [cue for j, cue in enumerate(target, len(reference)) if j in component]
            components.append((refs, targets))
        if any(not refs or not targets for refs, targets in components):
            return shared
        if len(components) > 1:
            assignments = []
            for refs, targets in components:
                for assignment in assign_translation_lines(refs, targets, speakers=speakers, overlap_tolerance_ms=overlap_tolerance_ms):
                    assignments.append({**assignment, "method": "timing" if assignment["method"] == "direct" else assignment["method"]})
            return assignments
    sequential = lambda cues: all(a.start_ms < b.start_ms and a.end_ms <= b.start_ms + overlap_tolerance_ms
                                  for a, b in zip(cues, cues[1:]))
    identities = [speakers.get(key, []) for key in line_ids]
    different_known_speakers = all(len(names) == 1 for names in identities) and len({names[0] for names in identities}) > 1
    if different_known_speakers and len(line_ids) == len(target_ids) and sequential(reference) and sequential(target):
        return [{"reference": [line_id], "target": [cue_id], "method": "ordered"}
                for line_id, cue_id in zip(line_ids, target_ids)]
    return shared


def match_cost(
    reference: Sequence[Cue],
    target: Sequence[Cue],
    config: AlignmentConfig = DEFAULT_ALIGNMENT_CONFIG,
) -> float:
    jp_start, jp_end = interval(reference)
    zh_start, zh_end = interval(target)
    if any(cue.end_ms <= cue.start_ms for cue in (*reference, *target)):
        return math.inf
    jp_duration = max(1, jp_end - jp_start)
    zh_duration = max(1, zh_end - zh_start)
    midpoint_difference = abs((jp_start + jp_end) - (zh_start + zh_end)) / 2
    if midpoint_difference > config.maximum_midpoint_difference_ms:
        return math.inf
    overlap = max(0, min(jp_end, zh_end) - max(jp_start, zh_start))
    gap = max(0, max(jp_start, zh_start) - min(jp_end, zh_end))
    if len(reference) > 1 or len(target) > 1:
        # A real split/merge should span approximately the same time on both
        # tracks.  Without this guard, untranslated cries immediately before
        # a translated line can be absorbed into that line merely to avoid
        # the dynamic-programming skip cost.
        group_coverage = overlap / max(jp_duration, zh_duration)
        if group_coverage < config.minimum_group_coverage:
            return math.inf
        if len(reference) > 1:
            for cue in reference:
                cue_start, cue_end = cue.start_ms, cue.end_ms
                cue_overlap = max(
                    0, min(cue_end, zh_end) - max(cue_start, zh_start)
                )
                if (
                    cue_overlap / max(1, cue_end - cue_start)
                    < config.minimum_member_coverage
                ):
                    return math.inf
        if len(target) > 1:
            for event in target:
                event_overlap = max(
                    0, min(jp_end, event.end_ms) - max(jp_start, event.start_ms)
                )
                if (
                    event_overlap / max(1, event.end_ms - event.start_ms)
                    < config.minimum_member_coverage
                ):
                    return math.inf
    duration_penalty = abs(
        math.log(
            (jp_duration + config.duration_smoothing_ms)
            / (zh_duration + config.duration_smoothing_ms)
        )
    )
    overlap_reward = overlap / min(jp_duration, zh_duration)
    group_penalty = config.group_penalty * (len(reference) + len(target) - 2)
    return max(
        0.0,
        midpoint_difference / config.midpoint_scale_ms
        + gap / config.gap_scale_ms
        + duration_penalty * config.duration_penalty_weight
        + group_penalty
        - overlap_reward * config.overlap_reward,
    )


def align_dialogue(
    reference: Sequence[Cue],
    target: Sequence[Cue],
    config: AlignmentConfig = DEFAULT_ALIGNMENT_CONFIG,
) -> list[Alignment]:
    n, m = len(reference), len(target)
    infinity = math.inf
    dp = [[infinity] * (m + 1) for _ in range(n + 1)]
    back: list[list[tuple[int, int, int, int, float] | None]] = [
        [None] * (m + 1) for _ in range(n + 1)
    ]
    dp[0][0] = 0.0
    skip_reference = config.skip_reference_cost
    skip_target = config.skip_target_cost
    # A direct 2-to-2 transition tends to merge two otherwise good 1-to-1
    # matches.  Genuine subtitle splitting is represented by 1-to-many or
    # many-to-1 transitions instead.
    group_sizes = config.group_sizes

    for i in range(n + 1):
        for j in range(m + 1):
            current = dp[i][j]
            if math.isinf(current):
                continue
            if i < n and current + skip_reference < dp[i + 1][j]:
                dp[i + 1][j] = current + skip_reference
                back[i + 1][j] = (i, j, 1, 0, skip_reference)
            if j < m and current + skip_target < dp[i][j + 1]:
                dp[i][j + 1] = current + skip_target
                back[i][j + 1] = (i, j, 0, 1, skip_target)
            for jp_count, zh_count in group_sizes:
                if i + jp_count > n or j + zh_count > m:
                    continue
                cost = match_cost(
                    reference[i : i + jp_count],
                    target[j : j + zh_count],
                    config,
                )
                if math.isinf(cost):
                    continue
                candidate = current + cost
                if candidate < dp[i + jp_count][j + zh_count]:
                    dp[i + jp_count][j + zh_count] = candidate
                    back[i + jp_count][j + zh_count] = (i, j, jp_count, zh_count, cost)

    aligned: list[Alignment] = []
    i, j = n, m
    while i or j:
        step = back[i][j]
        if step is None:
            raise RuntimeError(f"alignment backtrace failed at {i}, {j}")
        previous_i, previous_j, jp_count, zh_count, cost = step
        aligned.append(
            Alignment(
                reference=tuple(reference[previous_i : previous_i + jp_count]),
                target=tuple(target[previous_j : previous_j + zh_count]),
                cost=cost,
            )
        )
        i, j = previous_i, previous_j
    aligned.reverse()
    return aligned


def alignment_confidence(alignment: Alignment) -> float:
    if not alignment.reference or not alignment.target:
        return 0.0
    jp_start, jp_end = interval(alignment.reference)
    zh_start, zh_end = interval(alignment.target)
    midpoint_difference = abs((jp_start + jp_end) - (zh_start + zh_end)) / 2
    overlap = max(0, min(jp_end, zh_end) - max(jp_start, zh_start))
    minimum_duration = max(1, min(jp_end - jp_start, zh_end - zh_start))
    time_score = math.exp(-midpoint_difference / 1_500)
    overlap_score = min(1.0, overlap / minimum_duration)
    group_penalty = 0.04 * (len(alignment.reference) + len(alignment.target) - 2)
    return round(max(0.0, min(1.0, 0.55 * time_score + 0.45 * overlap_score - group_penalty)), 3)
