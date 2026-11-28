"""Timing calibration over generic Cue records. Defaults reproduce v2."""

from __future__ import annotations

import bisect
import math
import statistics
from collections import Counter
from dataclasses import replace
from typing import Sequence

from .config import TimingConfig, DEFAULT_TIMING_CONFIG
from .models import Cue, TimingAnchor, TimingModel


def estimate_offset(
    reference: Sequence[Cue],
    target: Sequence[Cue],
    config: TimingConfig = DEFAULT_TIMING_CONFIG,
) -> int:
    """Estimate milliseconds to add to reference times to reach the ASS timeline."""
    if not reference or not target:
        return 0
    ordered_target = sorted(target, key=lambda event: (event.start_ms, event.end_ms))
    target_starts = [event.start_ms for event in ordered_target]
    bins: Counter[int] = Counter()
    # Some releases differ by a ten-second title card or broadcast break.
    # A wider search still produces a strong onset-difference mode while
    # avoiding the false small offset caused by nearby unrelated dialogue.
    search_radius = config.global_search_radius_ms
    for cue in reference:
        left = bisect.bisect_left(target_starts, cue.start_ms - search_radius)
        right = bisect.bisect_right(target_starts, cue.start_ms + search_radius)
        for start in target_starts[left:right]:
            difference = start - cue.start_ms
            bins[round(difference / config.offset_bin_ms) * config.offset_bin_ms] += 1
    if not bins:
        return 0
    bin_size = config.offset_bin_ms
    best = max(
        bins,
        key=lambda value: bins[value - bin_size] + 2 * bins[value] + bins[value + bin_size],
    )

    refinements: list[int] = []
    for cue in reference:
        target = cue.start_ms + best
        position = bisect.bisect_left(target_starts, target)
        choices = target_starts[max(0, position - 1) : position + 2]
        if choices:
            nearest = min(choices, key=lambda value: abs(value - target))
            if abs(nearest - target) <= config.refinement_radius_ms:
                refinements.append(nearest - cue.start_ms)
    return (
        round(statistics.median(refinements))
        if len(refinements) >= config.minimum_refinements
        else best
    )


def estimate_timing_model(
    reference: Sequence[Cue],
    target: Sequence[Cue],
    config: TimingConfig = DEFAULT_TIMING_CONFIG,
) -> TimingModel:
    global_offset = estimate_offset(reference, target, config)
    if not reference or not target:
        return TimingModel(global_offset, ())

    window_ms = config.window_ms
    step_ms = config.step_ms
    search_radius = config.local_search_radius_ms
    ordered_target = sorted(
        target, key=lambda event: (event.start_ms, event.end_ms)
    )
    target_starts = [event.start_ms for event in ordered_target]
    anchors: list[TimingAnchor] = []
    final_start = max(cue.start_ms for cue in reference)

    for window_start in range(0, final_start + step_ms, step_ms):
        window_cues = [
            cue
            for cue in reference
            if window_start <= cue.start_ms < window_start + window_ms
        ]
        if len(window_cues) < config.minimum_window_cues:
            continue
        bins: Counter[int] = Counter()
        differences: list[int] = []
        search_centers = [global_offset]
        if abs(global_offset) > search_radius:
            # Preserve a possible pre-edit near-zero section before a large
            # insertion/removal establishes the dominant global offset.
            search_centers.append(0)
        for cue in window_cues:
            candidate_indexes: set[int] = set()
            for center in search_centers:
                left = bisect.bisect_left(
                    target_starts, cue.start_ms + center - search_radius
                )
                right = bisect.bisect_right(
                    target_starts, cue.start_ms + center + search_radius
                )
                candidate_indexes.update(range(left, right))
            for candidate_index in candidate_indexes:
                start = target_starts[candidate_index]
                difference = start - cue.start_ms
                differences.append(difference)
                bins[
                    round(difference / config.offset_bin_ms) * config.offset_bin_ms
                ] += 1
        if not bins:
            continue
        candidate_modes = sorted(
            bins,
            key=lambda value: (
                bins[value - config.offset_bin_ms]
                + 2 * bins[value]
                + bins[value + config.offset_bin_ms]
            ),
            reverse=True,
        )[: config.candidate_mode_count]

        def local_mode_score(mode: int) -> float:
            score = 0.0
            for cue in window_cues:
                target = cue.start_ms + mode
                position = bisect.bisect_left(target_starts, target)
                choices: list[float] = []
                for candidate_index in range(
                    max(0, position - 2), min(len(ordered_target), position + 3)
                ):
                    event = ordered_target[candidate_index]
                    onset_error = abs((event.start_ms - cue.start_ms) - mode)
                    if onset_error > config.local_onset_tolerance_ms:
                        continue
                    cue_duration = cue.end_ms - cue.start_ms
                    event_duration = event.end_ms - event.start_ms
                    duration_similarity = math.exp(
                        -abs(
                            math.log(
                                (cue_duration + config.duration_smoothing_ms)
                                / (event_duration + config.duration_smoothing_ms)
                            )
                        )
                    )
                    choices.append(
                        math.exp(-onset_error / config.local_onset_decay_ms)
                        * duration_similarity
                    )
                if choices:
                    score += max(choices)
            return score - 0.25 * min(
                2.0, abs(mode - global_offset) / config.global_state_distance_ms
            )

        best = max(candidate_modes, key=local_mode_score)
        supporting = [
            value
            for value in differences
            if abs(value - best) <= config.support_tolerance_ms
        ]
        if not supporting:
            continue
        anchors.append(
            TimingAnchor(
                at_ms=window_start + window_ms // 2,
                offset_ms=round(statistics.median(supporting)),
                support=len(supporting),
            )
        )

    # Keep only persistent timing states.  A valid state lasts at least three
    # overlapping windows, or two windows when it touches an episode edge.
    # This removes isolated modes caused by unrelated nearby subtitle starts.
    runs: list[tuple[int, int]] = []
    for index, anchor in enumerate(anchors):
        if runs:
            run_start, _ = runs[-1]
            run_median = statistics.median(
                item.offset_ms for item in anchors[run_start:index]
            )
        else:
            run_median = math.inf
        if runs and abs(anchor.offset_ms - run_median) <= config.state_tolerance_ms:
            runs[-1] = (runs[-1][0], index + 1)
        else:
            runs.append((index, index + 1))

    valid_runs: list[tuple[int, int, int]] = []
    for start, end in runs:
        length = end - start
        run_offset = round(
            statistics.median(item.offset_ms for item in anchors[start:end])
        )
        distance_from_global = abs(run_offset - global_offset)
        # Three overlapping windows are enough for ordinary timing drift, but
        # a very large alternative offset needs to persist longer.  Short
        # three-window runs can otherwise lock onto later dialogue in an
        # action-heavy cold open (episode 304 is a representative example).
        persistent = length >= config.minimum_persistent_windows and (
            distance_from_global <= config.global_state_distance_ms
            or length >= config.minimum_far_persistent_windows
        )
        supported_edge = (
            (start == 0 or end == len(anchors))
            and length >= config.minimum_edge_windows
            and distance_from_global <= config.global_state_distance_ms
        )
        # A cold open can contain only two translated cues before an edit
        # changes the timing.  That produces one 30-second anchor, but it is
        # still useful when both onsets support it.  Limit this exception to
        # the very first window so isolated modes later in an episode remain
        # rejected.
        supported_cold_open = (
            start == 0
            and length == 1
            and anchors[start].at_ms <= window_ms // 2
            and anchors[start].support >= config.minimum_cold_open_support
            and distance_from_global <= config.global_state_distance_ms
        )
        if persistent or supported_edge or supported_cold_open:
            valid_runs.append(
                (
                    start,
                    end,
                    run_offset,
                )
            )

    stabilized: list[TimingAnchor] = []
    for index, anchor in enumerate(anchors):
        if not valid_runs:
            offset = global_offset
        else:
            containing = next(
                (run for run in valid_runs if run[0] <= index < run[1]), None
            )
            selected = containing or min(
                valid_runs,
                key=lambda run: min(abs(index - run[0]), abs(index - (run[1] - 1))),
            )
            offset = selected[2]
        stabilized.append(replace(anchor, offset_ms=offset))
    return TimingModel(global_offset, tuple(stabilized))


def timing_offset(timing: int | TimingModel, timestamp_ms: int) -> int:
    return timing if isinstance(timing, int) else timing.offset_at(timestamp_ms)


def interval(items: Sequence[Cue], offset: int = 0) -> tuple[int, int]:
    return min(item.start_ms for item in items) + offset, max(item.end_ms for item in items) + offset


def shifted_reference_interval(
    items: Sequence[Cue], timing: int | TimingModel
) -> tuple[int, int]:
    starts: list[int] = []
    ends: list[int] = []
    for cue in items:
        offset = timing_offset(timing, (cue.start_ms + cue.end_ms) // 2)
        starts.append(cue.start_ms + offset)
        ends.append(cue.end_ms + offset)
    return min(starts), max(ends)
