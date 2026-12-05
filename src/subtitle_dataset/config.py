"""Parameters for cue selection, ALASS synchronization, and cue matching."""

from dataclasses import dataclass

@dataclass(frozen=True)
class SelectionConfig:
    rollback_ms: int = 300_000
    minimum_kana_count: int = 20
    minimum_kana_ratio: float = 0.08


@dataclass(frozen=True)
class TimingConfig:
    executable: str = "alass-cli"
    split_penalty: float = 7.0
    interval_ms: int = 1
    speed_optimization: float = 1.0
    guess_fps: bool = True
    timeout_seconds: int = 120


@dataclass(frozen=True)
class AlignmentConfig:
    ordered_overlap_tolerance_ms: int = 250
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


DEFAULT_SELECTION_CONFIG = SelectionConfig()
DEFAULT_TIMING_CONFIG = TimingConfig()
DEFAULT_ALIGNMENT_CONFIG = AlignmentConfig()
ALIGNMENT_REVIEW_CONFIDENCE = 0.5
