"""Named parameters; defaults preserve the v2 timing algorithm."""

from dataclasses import dataclass

@dataclass(frozen=True)
class TimingConfig:
    global_search_radius_ms: int = 300_000
    offset_bin_ms: int = 100
    refinement_radius_ms: int = 700
    minimum_refinements: int = 5
    window_ms: int = 30_000
    step_ms: int = 15_000
    local_search_radius_ms: int = 30_000
    minimum_window_cues: int = 2
    candidate_mode_count: int = 20
    local_onset_tolerance_ms: int = 600
    local_onset_decay_ms: int = 400
    duration_smoothing_ms: int = 300
    support_tolerance_ms: int = 250
    state_tolerance_ms: int = 1_500
    global_state_distance_ms: int = 12_000
    minimum_persistent_windows: int = 3
    minimum_far_persistent_windows: int = 4
    minimum_edge_windows: int = 2
    minimum_cold_open_support: int = 2


@dataclass(frozen=True)
class AlignmentConfig:
    maximum_midpoint_difference_ms: int = 8_000
    minimum_group_coverage: float = 0.55
    minimum_member_coverage: float = 0.10
    duration_smoothing_ms: int = 300
    midpoint_scale_ms: int = 1_200
    gap_scale_ms: int = 800
    duration_penalty_weight: float = 0.7
    group_penalty: float = 0.18
    overlap_reward: float = 0.8
    skip_reference_cost: float = 2.15
    skip_target_cost: float = 2.05
    group_sizes: tuple[tuple[int, int], ...] = (
        (1, 1), (1, 2), (2, 1), (1, 3), (3, 1), (1, 4), (4, 1)
    )


DEFAULT_TIMING_CONFIG = TimingConfig()
DEFAULT_ALIGNMENT_CONFIG = AlignmentConfig()
ALIGNMENT_REVIEW_CONFIDENCE = 0.5
