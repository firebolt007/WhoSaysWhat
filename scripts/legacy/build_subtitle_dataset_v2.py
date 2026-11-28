#!/usr/bin/env python3
"""Schema-v2 compatibility builder, retained for migration comparisons.

The parsers are generic.  Timing calibration and alignment are calculated
independently for every episode.
"""

from __future__ import annotations

import argparse
import bisect
import json
import math
import re
import statistics
import sys
from collections import Counter
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Literal, Sequence


SRT_TIME_RE = re.compile(
    r"(?P<start>\d{1,2}:\d{2}:\d{2}[,.]\d{1,3})\s*-->\s*"
    r"(?P<end>\d{1,2}:\d{2}:\d{2}[,.]\d{1,3})"
)
JAPANESE_FILE_RE = re.compile(r"\.S(?P<season>\d+)E(?P<episode>\d+)\.", re.IGNORECASE)
ASS_TAG_RE = re.compile(r"\{[^}]*}")
READING_RE = re.compile(r"\([^()]*\)")
KANA_RE = re.compile(r"[\u3040-\u30ff]")

SOUND_MARKER_RE = re.compile(
    r"(?:音|鳴き|拍手|ざわめき|チャイム|ノック|着信|ベル|サイレン|"
    r"ため息|うめき|悲鳴|歓声|笑い|せき|咳|くしゃみ|テレビ|ラジオ|"
    r"アナウンス|ナレーション|歌|一同ざわつく|銃声|泣き声|ほえる声|"
    r"騒ぎ声|うなり声|グズる声|声色変わる|げっぷ)"
)

PAIR_EPISODE_RE = re.compile(r"\[(\d+)\((\d{3})\)\]")
SINGLE_EPISODE_RE = re.compile(r"\[(\d{3})\]")


@dataclass
class JapaneseLine:
    text: str
    character: str | None
    marker: str | None
    marker_type: str | None
    raw: str


@dataclass
class JapaneseCue:
    id: str
    source_index: str
    start_ms: int
    end_ms: int
    kind: str
    lines: list[JapaneseLine]
    raw_lines: list[str]

    @property
    def text(self) -> str:
        return "\n".join(line.text for line in self.lines if line.text).strip()


@dataclass
class ChineseEvent:
    id: str
    start_ms: int
    end_ms: int
    kind: str
    style: str
    actor: str
    text: str
    raw_text: str


@dataclass(frozen=True)
class ChineseSource:
    path: Path
    combined_part: int | None = None


@dataclass(frozen=True)
class ReferenceSeason:
    season: int
    overall_start: int
    overall_end: int

    def overall_episode(self, local_episode: int) -> int:
        overall = self.overall_start + local_episode - 1
        if not self.overall_start <= overall <= self.overall_end:
            raise ValueError(
                f"S{self.season:02}E{local_episode:02} is outside configured "
                f"overall range {self.overall_start}-{self.overall_end}"
            )
        return overall


@dataclass(frozen=True)
class ChineseSourceRule:
    directory: str
    numbering: Literal["stated", "local_offset"] | None = None
    overall_start: int | None = None
    overall_end: int | None = None
    local_offset: int | None = None
    name_contains: str | None = None
    name_excludes: str | None = None
    combined_parts: tuple[int, ...] = ()
    allowed_stated_mismatches: tuple[tuple[int, int], ...] = ()

    def matches(self, relative: Path) -> bool:
        return (
            relative.parts
            and relative.parts[0] == self.directory
            and (self.name_contains is None or self.name_contains in relative.name)
            and (self.name_excludes is None or self.name_excludes not in relative.name)
        )


@dataclass(frozen=True)
class CorpusConfig:
    reference_seasons: tuple[ReferenceSeason, ...]
    chinese_source_rules: tuple[ChineseSourceRule, ...]

    @property
    def expected_episodes(self) -> set[int]:
        expected: set[int] = set()
        for season in self.reference_seasons:
            expected.update(range(season.overall_start, season.overall_end + 1))
        return expected

    def reference_season(self, season: int) -> ReferenceSeason:
        matches = [item for item in self.reference_seasons if item.season == season]
        if len(matches) != 1:
            raise ValueError(f"no unique reference-season mapping for S{season:02}")
        return matches[0]

    def chinese_rule(self, relative: Path) -> ChineseSourceRule | None:
        matches = [rule for rule in self.chinese_source_rules if rule.matches(relative)]
        if len(matches) > 1:
            raise ValueError(f"multiple Chinese source rules match {relative}")
        return matches[0] if matches else None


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


@dataclass
class Alignment:
    japanese: list[JapaneseCue]
    chinese: list[ChineseEvent]
    cost: float


@dataclass
class TimingAnchor:
    at_ms: int
    offset_ms: int
    support: int


@dataclass
class TimingModel:
    global_offset_ms: int
    anchors: list[TimingAnchor]

    def offset_at(self, timestamp_ms: int) -> int:
        if not self.anchors:
            return self.global_offset_ms
        low, high = 0, len(self.anchors)
        while low < high:
            middle = (low + high) // 2
            if self.anchors[middle].at_ms < timestamp_ms:
                low = middle + 1
            else:
                high = middle
        if low == 0:
            return self.anchors[0].offset_ms
        if low == len(self.anchors):
            return self.anchors[-1].offset_ms
        before, after = self.anchors[low - 1], self.anchors[low]
        return (
            before.offset_ms
            if timestamp_ms - before.at_ms <= after.at_ms - timestamp_ms
            else after.offset_ms
        )


def timestamp_ms(value: str) -> int:
    value = value.strip().replace(",", ".")
    hours, minutes, seconds = value.split(":")
    return round((int(hours) * 3600 + int(minutes) * 60 + float(seconds)) * 1000)


def read_subtitle_text(path: Path) -> str:
    """Decode UTF-8 and UTF-16 subtitle files without losing structure."""
    data = path.read_bytes()
    if data.startswith((b"\xff\xfe", b"\xfe\xff")):
        return data.decode("utf-16", errors="replace")
    if data.startswith(b"\xef\xbb\xbf"):
        return data.decode("utf-8-sig", errors="replace")
    # Accommodate UTF-16 files whose byte-order mark was stripped.
    if len(data) >= 4 and (data[1] == data[3] == 0 or data[0] == data[2] == 0):
        encoding = "utf-16-le" if data[1] == 0 else "utf-16-be"
        return data.decode(encoding, errors="replace")
    return data.decode("utf-8", errors="replace")


def leading_marker(text: str) -> tuple[str | None, str]:
    """Return a balanced leading (...) or （...） marker and remaining text."""
    if not text or text[0] not in "（(":
        return None, text
    opening = text[0]
    closing = "）" if opening == "（" else ")"
    depth = 0
    for index, char in enumerate(text):
        if char == opening:
            depth += 1
        elif char == closing:
            depth -= 1
            if depth == 0:
                return text[1:index].strip(), text[index + 1 :].lstrip()
    return None, text


def normalize_character(marker: str) -> str:
    name = READING_RE.sub("", marker)
    return re.sub(r"\s+", "", name).strip("：: ")


def marker_type(marker: str) -> str:
    return "annotation" if SOUND_MARKER_RE.search(marker) else "speaker"


def parse_japanese_lines(raw_lines: Sequence[str]) -> tuple[str, list[JapaneseLine]]:
    parsed: list[JapaneseLine] = []
    has_song = any("♪" in line or line.strip() in {"～♪", "♪～"} for line in raw_lines)

    for raw in raw_lines:
        # Netflix SRT exports occasionally contain ASS positioning overrides.
        visible = ASS_TAG_RE.sub("", raw).strip()
        marker, remainder = leading_marker(visible)
        if marker is not None:
            kind = marker_type(marker)
            character = normalize_character(marker) if kind == "speaker" else None
            parsed.append(
                JapaneseLine(
                    text=remainder,
                    character=character or None,
                    marker=marker,
                    marker_type=kind,
                    raw=raw,
                )
            )
            continue

        # A physical SRT line without a marker is normally a wrapped
        # continuation of the preceding line inside this same cue.
        if parsed and parsed[-1].marker_type != "annotation":
            parsed[-1].text = f"{parsed[-1].text}\n{visible}".strip()
            parsed[-1].raw = f"{parsed[-1].raw}\n{raw}"
        else:
            parsed.append(JapaneseLine(visible, None, None, None, raw))

    if has_song:
        kind = "song"
    elif parsed and all(line.marker_type == "annotation" for line in parsed):
        kind = "sound_effect"
    else:
        kind = "dialogue"
    return kind, parsed


def parse_srt(path: Path) -> list[JapaneseCue]:
    content = read_subtitle_text(path)
    blocks = re.split(r"\r?\n\s*\r?\n", content.strip())
    cues: list[JapaneseCue] = []
    for block in blocks:
        lines = block.splitlines()
        if len(lines) < 2:
            continue
        time_line_index = next((i for i, line in enumerate(lines[:3]) if "-->" in line), None)
        if time_line_index is None:
            continue
        match = SRT_TIME_RE.search(lines[time_line_index])
        if not match:
            continue
        raw_lines = lines[time_line_index + 1 :]
        if not raw_lines:
            continue
        kind, parsed_lines = parse_japanese_lines(raw_lines)
        source_index = lines[time_line_index - 1].strip() if time_line_index else str(len(cues) + 1)
        cues.append(
            JapaneseCue(
                id=f"JP{len(cues) + 1:04d}",
                source_index=source_index,
                start_ms=timestamp_ms(match.group("start")),
                end_ms=timestamp_ms(match.group("end")),
                kind=kind,
                lines=parsed_lines,
                raw_lines=raw_lines,
            )
        )

    return cues


def make_line_id(episode: int, cue_id: str, line_index: int) -> str:
    """Return an episode-qualified ID stable across alignment revisions."""
    return f"E{episode:04d}-{cue_id}-L{line_index:02d}"


def apply_speaker_overrides(
    episode: int,
    cues: Sequence[JapaneseCue],
    overrides: dict[str, str],
) -> None:
    """Apply separately reviewed speaker decisions without changing extraction."""
    for cue in cues:
        for line_index, line in enumerate(cue.lines, start=1):
            override = overrides.get(make_line_id(episode, cue.id, line_index))
            if override is not None:
                line.character = override


def clean_ass_text(text: str) -> str:
    text = ASS_TAG_RE.sub("", text)
    text = text.replace(r"\N", "\n").replace(r"\n", "\n").replace(r"\h", " ")
    return text.strip()


def ass_event_kind(style: str, text: str) -> str:
    normalized = style.lower().lstrip("*").replace(" ", "")
    if (
        "song" in normalized
        or normalized.startswith(("op", "ed"))
        or re.search(r"(?:op|ed)(?:cn|jp|chs|cht|\d)", normalized)
        or "♪" in text
    ):
        return "song"
    if any(word in normalized for word in ("zhushi", "note", "subhead", "banner", "staff")):
        return "annotation"
    if re.search(r"(?:本字幕|字幕组|字幕組|仅供|僅供|严禁|嚴禁|译注|譯註|^注[：:]|^■+$)", text):
        return "annotation"
    return "dialogue"


def parse_ass(path: Path) -> list[ChineseEvent]:
    content = read_subtitle_text(path)
    in_events = False
    fields: list[str] = []
    events: list[ChineseEvent] = []

    for raw_line in content.splitlines():
        stripped = raw_line.strip()
        if stripped.startswith("["):
            in_events = stripped.lower() == "[events]"
            continue
        if not in_events:
            continue
        if stripped.lower().startswith("format:"):
            fields = [field.strip().lower() for field in stripped.split(":", 1)[1].split(",")]
            continue
        if not stripped.lower().startswith("dialogue:") or not fields:
            continue

        values = stripped.split(":", 1)[1].lstrip().split(",", len(fields) - 1)
        if len(values) != len(fields):
            continue
        event = dict(zip(fields, values))
        try:
            start_ms = timestamp_ms(event["start"])
            end_ms = timestamp_ms(event["end"])
        except (KeyError, ValueError):
            continue
        raw_text = event.get("text", "")
        text = clean_ass_text(raw_text)
        if not text or end_ms <= start_ms:
            continue
        style = event.get("style", "")
        events.append(
            ChineseEvent(
                id=f"ZH{len(events) + 1:04d}",
                start_ms=start_ms,
                end_ms=end_ms,
                kind=ass_event_kind(style, text),
                style=style,
                actor=event.get("name", "").strip(),
                text=text,
                raw_text=raw_text,
            )
        )
    return events


def load_corpus_config(path: Path) -> CorpusConfig:
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError as error:
        raise ValueError(f"corpus config was not found: {path}") from error
    except json.JSONDecodeError as error:
        raise ValueError(f"invalid corpus config {path}: {error.msg}") from error
    if not isinstance(raw, dict) or raw.get("schema_version") != 1:
        raise ValueError(f"{path}: expected schema_version 1")

    try:
        seasons = tuple(
            ReferenceSeason(
                season=int(item["season"]),
                overall_start=int(item["overall_start"]),
                overall_end=int(item["overall_end"]),
            )
            for item in raw["reference_seasons"]
        )
        rules = tuple(
            ChineseSourceRule(
                directory=str(item["directory"]),
                numbering=item.get("numbering"),
                overall_start=item.get("overall_start"),
                overall_end=item.get("overall_end"),
                local_offset=item.get("local_offset"),
                name_contains=item.get("name_contains"),
                name_excludes=item.get("name_excludes"),
                combined_parts=tuple(item.get("combined_parts", ())),
                allowed_stated_mismatches=tuple(
                    (int(entry["local"]), int(entry["stated"]))
                    for entry in item.get("allowed_stated_mismatches", ())
                ),
            )
            for item in raw["chinese_source_rules"]
        )
    except (KeyError, TypeError, ValueError) as error:
        raise ValueError(f"invalid corpus config {path}: {error}") from error

    if not seasons or len({item.season for item in seasons}) != len(seasons):
        raise ValueError(f"{path}: reference seasons must be non-empty and unique")
    expected = set()
    for season in seasons:
        if season.overall_start > season.overall_end:
            raise ValueError(f"{path}: invalid range for Netflix season {season.season}")
        range_episodes = set(range(season.overall_start, season.overall_end + 1))
        if expected & range_episodes:
            raise ValueError(f"{path}: overlapping reference-season ranges")
        expected.update(range_episodes)
    for rule in rules:
        if rule.combined_parts:
            continue
        if rule.numbering not in {"stated", "local_offset"}:
            raise ValueError(f"{path}: {rule.directory} has invalid numbering")
        if rule.numbering == "local_offset" and rule.local_offset is None:
            raise ValueError(f"{path}: {rule.directory} local_offset is required")
    return CorpusConfig(seasons, rules)


def discover_japanese(
    directory: Path, corpus: CorpusConfig
) -> dict[int, tuple[str, Path]]:
    parsed: list[tuple[int, int, Path]] = []
    for path in directory.glob("*.srt"):
        match = JAPANESE_FILE_RE.search(path.name)
        if match:
            parsed.append((int(match.group("season")), int(match.group("episode")), path))
    parsed.sort(key=lambda item: (item[0], item[1]))
    result: dict[int, tuple[str, Path]] = {}
    seen: set[tuple[int, int]] = set()
    for season, episode, path in parsed:
        key = (season, episode)
        if key in seen:
            raise ValueError(f"duplicate Japanese episode S{season:02}E{episode:02}")
        seen.add(key)
        overall = corpus.reference_season(season).overall_episode(episode)
        if overall in result:
            raise ValueError(f"duplicate configured Japanese episode {overall}")
        result[overall] = (f"S{season:02}E{episode:02}", path)
    return result


def discover_chinese(directory: Path, corpus: CorpusConfig) -> dict[int, ChineseSource]:
    result: dict[int, ChineseSource] = {}
    for path in directory.rglob("*.ass"):
        relative = path.relative_to(directory)
        if relative.parts and relative.parts[0] == "[SUB]劇場版":
            continue
        rule = corpus.chinese_rule(relative)
        if rule is None:
            continue
        if rule.combined_parts:
            for part in rule.combined_parts:
                if part in result:
                    raise ValueError(f"duplicate Chinese episode {part}: {path.name!r}")
                result[part] = ChineseSource(path, part)
            continue

        pair = PAIR_EPISODE_RE.search(path.name)
        single = SINGLE_EPISODE_RE.search(path.name)
        stated_overall: int | None = None
        if pair is not None:
            local, stated_overall = map(int, pair.groups())
        elif single is not None:
            local = None
            stated_overall = int(single.group(1))
        else:
            continue

        if rule.numbering == "stated":
            overall = stated_overall
        else:
            if local is None or rule.local_offset is None:
                raise ValueError(f"{path.name!r}: expected [local(overall)] numbering")
            overall = rule.local_offset + local
            if stated_overall != overall and (local, stated_overall) not in rule.allowed_stated_mismatches:
                raise ValueError(
                    f"{path.name}: stated episode {stated_overall} disagrees with "
                    f"configured mapping {overall}; add an explicit exception if intentional"
                )
        if rule.overall_start is not None and rule.overall_end is not None:
            if not rule.overall_start <= overall <= rule.overall_end:
                raise ValueError(
                    f"{path.name!r}: resolved episode {overall} outside configured range "
                    f"{rule.overall_start}-{rule.overall_end}"
                )

        if overall in result:
            raise ValueError(
                f"duplicate Chinese episode {overall}: {result[overall].path.name!r} and {path.name!r}"
            )
        result[overall] = ChineseSource(path)
    return result


def split_combined_events(
    events: list[ChineseEvent], part: int, reference_first_episode_end_ms: int
) -> tuple[list[ChineseEvent], int]:
    """Split the episode 1-2 television special at its central broadcast break."""
    ordered = sorted(events, key=lambda event: event.start_ms)
    candidates: list[tuple[int, int, int]] = []
    for previous, current in zip(ordered, ordered[1:]):
        gap = current.start_ms - previous.end_ms
        if 20 * 60_000 <= current.start_ms <= 28 * 60_000 and gap >= 5_000:
            # The right boundary follows the last event of episode 1.  This
            # distinguishes it from ordinary commercial gaps nearby.
            candidates.append(
                (abs(previous.end_ms - reference_first_episode_end_ms), -gap, current.start_ms)
            )
    if not candidates:
        raise ValueError("could not locate the episode 1-2 split point")
    _, _, boundary = min(candidates)

    selected: list[ChineseEvent] = []
    for event in events:
        if part == 1 and event.start_ms < boundary:
            selected.append(event)
        elif part == 2 and event.start_ms >= boundary:
            copy = ChineseEvent(**asdict(event))
            copy.start_ms -= boundary
            copy.end_ms -= boundary
            selected.append(copy)
    return selected, boundary


def select_chinese_dialogue(
    events: Sequence[ChineseEvent],
) -> tuple[list[ChineseEvent], list[str], list[str], int]:
    """Select the primary Chinese dialogue track from a styled ASS file.

    Fansub ASS files often contain recap cards, titles, signs, translator notes,
    and Japanese reference tracks alongside the spoken Chinese subtitles.  In
    this corpus the spoken track consistently uses ``Default`` or
    ``*Default``.  Feeding every unknown style to the aligner causes decorative
    events to be mistaken for dialogue.
    """
    by_style: dict[str, list[ChineseEvent]] = {}
    for event in events:
        if event.kind == "dialogue" and event.text:
            by_style.setdefault(event.style, []).append(event)

    japanese_styles: set[str] = set()
    for style, styled_events in by_style.items():
        text = "".join(event.text for event in styled_events)
        visible = sum(character.isalnum() for character in text)
        kana = len(KANA_RE.findall(text))
        if kana >= 20 and kana / max(1, visible) >= 0.08:
            japanese_styles.add(style)

    language_filtered = [
        event
        for event in events
        if event.kind == "dialogue" and event.text and event.style not in japanese_styles
    ]
    primary_styles = {
        event.style
        for event in language_filtered
        if event.style.lower().lstrip("*").strip() == "default"
        or event.style.lower().lstrip("*").strip().startswith("default -")
    }
    if not primary_styles and language_filtered:
        counts = Counter(event.style for event in language_filtered)
        primary_styles = {counts.most_common(1)[0][0]}

    primary_candidates = [
        event for event in language_filtered if event.style in primary_styles
    ]

    # Typesetting overlays sometimes reuse the Default style but appear in a
    # separate source block before the actual transcript.  The spoken track is
    # the longest run whose timestamps progress forward in source-file order.
    runs: list[list[ChineseEvent]] = []
    for event in primary_candidates:
        # Small source-order rollbacks are common when translator notes are
        # appended after nearby dialogue.  Only a reset of five minutes or
        # more is evidence of a separate full-file typesetting block.
        if runs and event.start_ms + 300_000 >= runs[-1][-1].start_ms:
            runs[-1].append(event)
        else:
            runs.append([event])
    selected = max(
        runs,
        key=lambda run: (
            len(run),
            max(item.end_ms for item in run) - min(item.start_ms for item in run),
        ),
        default=[],
    )
    selected = sorted(selected, key=lambda event: (event.start_ms, event.end_ms, event.id))
    excluded_decorative_count = len(primary_candidates) - len(selected)
    secondary_styles = sorted(
        {event.style for event in language_filtered if event.style not in primary_styles}
    )
    return selected, sorted(japanese_styles), secondary_styles, excluded_decorative_count


def estimate_offset(
    japanese: Sequence[JapaneseCue],
    chinese: Sequence[ChineseEvent],
    config: TimingConfig = DEFAULT_TIMING_CONFIG,
) -> int:
    """Estimate milliseconds to add to Japanese times to reach the ASS timeline."""
    if not japanese or not chinese:
        return 0
    ordered_chinese = sorted(chinese, key=lambda event: (event.start_ms, event.end_ms))
    chinese_starts = [event.start_ms for event in ordered_chinese]
    bins: Counter[int] = Counter()
    # Some releases differ by a ten-second title card or broadcast break.
    # A wider search still produces a strong onset-difference mode while
    # avoiding the false small offset caused by nearby unrelated dialogue.
    search_radius = config.global_search_radius_ms
    for cue in japanese:
        left = bisect.bisect_left(chinese_starts, cue.start_ms - search_radius)
        right = bisect.bisect_right(chinese_starts, cue.start_ms + search_radius)
        for start in chinese_starts[left:right]:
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
    for cue in japanese:
        target = cue.start_ms + best
        position = bisect.bisect_left(chinese_starts, target)
        choices = chinese_starts[max(0, position - 1) : position + 2]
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
    japanese: Sequence[JapaneseCue],
    chinese: Sequence[ChineseEvent],
    config: TimingConfig = DEFAULT_TIMING_CONFIG,
) -> TimingModel:
    global_offset = estimate_offset(japanese, chinese, config)
    if not japanese or not chinese:
        return TimingModel(global_offset, [])

    window_ms = config.window_ms
    step_ms = config.step_ms
    search_radius = config.local_search_radius_ms
    ordered_chinese = sorted(
        chinese, key=lambda event: (event.start_ms, event.end_ms)
    )
    chinese_starts = [event.start_ms for event in ordered_chinese]
    anchors: list[TimingAnchor] = []
    final_start = max(cue.start_ms for cue in japanese)

    for window_start in range(0, final_start + step_ms, step_ms):
        window_cues = [
            cue
            for cue in japanese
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
                    chinese_starts, cue.start_ms + center - search_radius
                )
                right = bisect.bisect_right(
                    chinese_starts, cue.start_ms + center + search_radius
                )
                candidate_indexes.update(range(left, right))
            for candidate_index in candidate_indexes:
                start = chinese_starts[candidate_index]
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
                position = bisect.bisect_left(chinese_starts, target)
                choices: list[float] = []
                for candidate_index in range(
                    max(0, position - 2), min(len(ordered_chinese), position + 3)
                ):
                    event = ordered_chinese[candidate_index]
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

    stabilized = [TimingAnchor(**asdict(anchor)) for anchor in anchors]
    if not valid_runs:
        for anchor in stabilized:
            anchor.offset_ms = global_offset
    else:
        for index, anchor in enumerate(stabilized):
            containing = next(
                (run for run in valid_runs if run[0] <= index < run[1]), None
            )
            if containing is not None:
                anchor.offset_ms = containing[2]
                continue
            nearest = min(
                valid_runs,
                key=lambda run: min(abs(index - run[0]), abs(index - (run[1] - 1))),
            )
            anchor.offset_ms = nearest[2]
    return TimingModel(global_offset, stabilized)


def timing_offset(timing: int | TimingModel, timestamp_ms: int) -> int:
    return timing if isinstance(timing, int) else timing.offset_at(timestamp_ms)


def interval(items: Sequence[JapaneseCue | ChineseEvent], offset: int = 0) -> tuple[int, int]:
    return min(item.start_ms for item in items) + offset, max(item.end_ms for item in items) + offset


def shifted_japanese_interval(
    items: Sequence[JapaneseCue], timing: int | TimingModel
) -> tuple[int, int]:
    starts: list[int] = []
    ends: list[int] = []
    for cue in items:
        offset = timing_offset(timing, (cue.start_ms + cue.end_ms) // 2)
        starts.append(cue.start_ms + offset)
        ends.append(cue.end_ms + offset)
    return min(starts), max(ends)


def match_cost(
    japanese: Sequence[JapaneseCue],
    chinese: Sequence[ChineseEvent],
    timing: int | TimingModel,
    config: AlignmentConfig = DEFAULT_ALIGNMENT_CONFIG,
) -> float:
    jp_start, jp_end = shifted_japanese_interval(japanese, timing)
    zh_start, zh_end = interval(chinese)
    jp_duration = max(1, jp_end - jp_start)
    zh_duration = max(1, zh_end - zh_start)
    midpoint_difference = abs((jp_start + jp_end) - (zh_start + zh_end)) / 2
    if midpoint_difference > config.maximum_midpoint_difference_ms:
        return math.inf
    overlap = max(0, min(jp_end, zh_end) - max(jp_start, zh_start))
    gap = max(0, max(jp_start, zh_start) - min(jp_end, zh_end))
    if len(japanese) > 1 or len(chinese) > 1:
        # A real split/merge should span approximately the same time on both
        # tracks.  Without this guard, untranslated cries immediately before
        # a translated line can be absorbed into that line merely to avoid
        # the dynamic-programming skip cost.
        group_coverage = overlap / max(jp_duration, zh_duration)
        if group_coverage < config.minimum_group_coverage:
            return math.inf
        if len(japanese) > 1:
            for cue in japanese:
                cue_start, cue_end = shifted_japanese_interval([cue], timing)
                cue_overlap = max(
                    0, min(cue_end, zh_end) - max(cue_start, zh_start)
                )
                if (
                    cue_overlap / max(1, cue_end - cue_start)
                    < config.minimum_member_coverage
                ):
                    return math.inf
        if len(chinese) > 1:
            for event in chinese:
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
    group_penalty = config.group_penalty * (len(japanese) + len(chinese) - 2)
    return max(
        0.0,
        midpoint_difference / config.midpoint_scale_ms
        + gap / config.gap_scale_ms
        + duration_penalty * config.duration_penalty_weight
        + group_penalty
        - overlap_reward * config.overlap_reward,
    )


def align_dialogue(
    japanese: Sequence[JapaneseCue],
    chinese: Sequence[ChineseEvent],
    timing: int | TimingModel,
    config: AlignmentConfig = DEFAULT_ALIGNMENT_CONFIG,
) -> list[Alignment]:
    n, m = len(japanese), len(chinese)
    infinity = math.inf
    dp = [[infinity] * (m + 1) for _ in range(n + 1)]
    back: list[list[tuple[int, int, int, int, float] | None]] = [
        [None] * (m + 1) for _ in range(n + 1)
    ]
    dp[0][0] = 0.0
    skip_japanese = config.skip_reference_cost
    skip_chinese = config.skip_target_cost
    # A direct 2-to-2 transition tends to merge two otherwise good 1-to-1
    # matches.  Genuine subtitle splitting is represented by 1-to-many or
    # many-to-1 transitions instead.
    group_sizes = config.group_sizes

    for i in range(n + 1):
        for j in range(m + 1):
            current = dp[i][j]
            if math.isinf(current):
                continue
            if i < n and current + skip_japanese < dp[i + 1][j]:
                dp[i + 1][j] = current + skip_japanese
                back[i + 1][j] = (i, j, 1, 0, skip_japanese)
            if j < m and current + skip_chinese < dp[i][j + 1]:
                dp[i][j + 1] = current + skip_chinese
                back[i][j + 1] = (i, j, 0, 1, skip_chinese)
            for jp_count, zh_count in group_sizes:
                if i + jp_count > n or j + zh_count > m:
                    continue
                cost = match_cost(
                    japanese[i : i + jp_count],
                    chinese[j : j + zh_count],
                    timing,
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
                japanese=list(japanese[previous_i : previous_i + jp_count]),
                chinese=list(chinese[previous_j : previous_j + zh_count]),
                cost=cost,
            )
        )
        i, j = previous_i, previous_j
    aligned.reverse()
    return aligned


def alignment_confidence(alignment: Alignment, timing: int | TimingModel) -> float:
    if not alignment.japanese or not alignment.chinese:
        return 0.0
    jp_start, jp_end = shifted_japanese_interval(alignment.japanese, timing)
    zh_start, zh_end = interval(alignment.chinese)
    midpoint_difference = abs((jp_start + jp_end) - (zh_start + zh_end)) / 2
    overlap = max(0, min(jp_end, zh_end) - max(jp_start, zh_start))
    minimum_duration = max(1, min(jp_end - jp_start, zh_end - zh_start))
    time_score = math.exp(-midpoint_difference / 1_500)
    overlap_score = min(1.0, overlap / minimum_duration)
    group_penalty = 0.04 * (len(alignment.japanese) + len(alignment.chinese) - 2)
    return round(max(0.0, min(1.0, 0.55 * time_score + 0.45 * overlap_score - group_penalty)), 3)


def japanese_cue_dict(cue: JapaneseCue, episode: int) -> dict[str, object]:
    return {
        "id": cue.id,
        "source_index": cue.source_index,
        "begin_ms": cue.start_ms,
        "end_ms": cue.end_ms,
        "type": cue.kind,
        "lines": [
            {
                "id": make_line_id(episode, cue.id, line_index),
                "text": line.text,
                "character": line.character,
                "marker": line.marker,
                "marker_type": line.marker_type,
                "raw": line.raw,
            }
            for line_index, line in enumerate(cue.lines, start=1)
        ],
    }


def chinese_event_dict(event: ChineseEvent) -> dict[str, object]:
    return {
        "id": event.id,
        "begin_ms": event.start_ms,
        "end_ms": event.end_ms,
        "type": event.kind,
        "style": event.style,
        "actor": event.actor,
        "text": event.text,
        "raw_text": event.raw_text,
    }


def build_episode(
    episode: int,
    japanese_entry: tuple[str, Path],
    chinese_source: ChineseSource,
    speaker_overrides: dict[str, str] | None = None,
) -> dict[str, object]:
    netflix_episode, japanese_path = japanese_entry
    japanese_all = parse_srt(japanese_path)
    apply_speaker_overrides(episode, japanese_all, speaker_overrides or {})
    chinese_all = parse_ass(chinese_source.path)
    combined_boundary = None
    if chinese_source.combined_part is not None:
        japanese_end_ms = max(cue.end_ms for cue in japanese_all)
        reference_end_ms = (
            japanese_end_ms
            if chinese_source.combined_part == 1
            else max(event.end_ms for event in chinese_all) - japanese_end_ms
        )
        chinese_all, combined_boundary = split_combined_events(
            chinese_all, chinese_source.combined_part, reference_end_ms
        )

    japanese_dialogue = [cue for cue in japanese_all if cue.kind == "dialogue" and cue.text]
    (
        chinese_dialogue,
        excluded_japanese_styles,
        excluded_secondary_styles,
        excluded_decorative_events,
    ) = select_chinese_dialogue(chinese_all)
    timing_model = estimate_timing_model(japanese_dialogue, chinese_dialogue)
    offset_ms = timing_model.global_offset_ms
    alignments = align_dialogue(japanese_dialogue, chinese_dialogue, timing_model)
    dialogue_lines = [
        line
        for cue in japanese_dialogue
        for line in cue.lines
        if line.text
    ]

    segments: list[dict[str, object]] = []
    for index, alignment in enumerate(alignments, start=1):
        if alignment.japanese:
            begin_ms, end_ms = interval(alignment.japanese)
        else:
            zh_begin, zh_end = interval(alignment.chinese)
            local_offset = timing_model.offset_at((zh_begin + zh_end) // 2)
            begin_ms, end_ms = zh_begin - local_offset, zh_end - local_offset
        status = (
            "aligned"
            if alignment.japanese and alignment.chinese
            else "japanese_only"
            if alignment.japanese
            else "chinese_only"
        )
        segments.append(
            {
                "id": f"E{episode:04d}-A{index:04d}",
                "begin_ms": begin_ms,
                "end_ms": end_ms,
                "japanese": [
                    japanese_cue_dict(cue, episode) for cue in alignment.japanese
                ],
                "chinese": [chinese_event_dict(event) for event in alignment.chinese],
                "alignment": {
                    "status": status,
                    "confidence": alignment_confidence(alignment, timing_model),
                    "cost": round(alignment.cost, 3),
                },
            }
        )

    return {
        "schema_version": 2,
        "metadata": {
            "episode": episode,
            "netflix_episode": netflix_episode,
            "segment_timeline": "japanese_ms",
            "japanese_source": str(japanese_path),
            "chinese_source": str(chinese_source.path),
            "japanese_to_chinese_offset_ms": offset_ms,
            "timing_model": "piecewise_nearest_anchor",
            "timing_anchors": [asdict(anchor) for anchor in timing_model.anchors],
            "combined_episode_boundary_ms": combined_boundary,
            "excluded_japanese_ass_styles": excluded_japanese_styles,
            "excluded_secondary_ass_styles": excluded_secondary_styles,
            "selected_chinese_ass_styles": sorted(
                {event.style for event in chinese_dialogue}
            ),
            "excluded_decorative_ass_events": excluded_decorative_events,
            "counts": {
                "japanese_cues": len(japanese_all),
                "japanese_dialogue_cues": len(japanese_dialogue),
                "japanese_dialogue_lines": len(dialogue_lines),
                "explicit_character_lines": sum(
                    line.marker_type == "speaker" and line.character is not None
                    for line in dialogue_lines
                ),
                "character_assigned_lines": sum(
                    line.character is not None for line in dialogue_lines
                ),
                "unresolved_character_lines": sum(
                    line.character is None for line in dialogue_lines
                ),
                "chinese_events": len(chinese_all),
                "chinese_dialogue_events": len(chinese_dialogue),
                "segments": len(segments),
                "aligned_segments": sum(
                    segment["alignment"]["status"] == "aligned" for segment in segments
                ),
            },
        },
        "segments": segments,
        "non_dialogue": {
            "japanese": [
                japanese_cue_dict(cue, episode)
                for cue in japanese_all
                if cue.kind != "dialogue"
            ],
            "chinese": [
                chinese_event_dict(event)
                for event in chinese_all
                if event.kind != "dialogue"
            ],
        },
    }


def write_json(path: Path, value: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(
        json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    temporary.replace(path)


def write_jsonl(path: Path, rows: Sequence[dict[str, object]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(
        "".join(json.dumps(row, ensure_ascii=False) + "\n" for row in rows),
        encoding="utf-8",
    )
    temporary.replace(path)


def load_speaker_overrides(path: Path) -> dict[str, str]:
    """Load reviewed speakers from JSONL; blank lines are allowed."""
    if not path.exists():
        return {}
    overrides: dict[str, str] = {}
    for line_number, raw_line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        if not raw_line.strip():
            continue
        try:
            row = json.loads(raw_line)
        except json.JSONDecodeError as error:
            raise ValueError(f"{path}:{line_number}: invalid JSON: {error.msg}") from error
        if not isinstance(row, dict):
            raise ValueError(f"{path}:{line_number}: expected a JSON object")
        line_id = row.get("line_id")
        character = row.get("character")
        if not isinstance(line_id, str) or not line_id:
            raise ValueError(f"{path}:{line_number}: line_id must be a non-empty string")
        if not isinstance(character, str) or not character.strip():
            raise ValueError(f"{path}:{line_number}: character must be a non-empty string")
        if line_id in overrides:
            raise ValueError(f"{path}:{line_number}: duplicate override for {line_id}")
        overrides[line_id] = character.strip()
    return overrides


def write_character_indexes(output: Path) -> tuple[int, int, int]:
    """Write reference-only character and deterministic review indexes."""
    character_rows: list[dict[str, object]] = []
    unresolved_rows: list[dict[str, object]] = []
    alignment_review_rows: list[dict[str, object]] = []
    for episode_path in sorted((output / "episodes").glob("*.json")):
        episode_data = json.loads(episode_path.read_text(encoding="utf-8"))
        metadata = episode_data["metadata"]
        episode = int(metadata["episode"])
        for segment in episode_data["segments"]:
            alignment = segment["alignment"]
            if (
                alignment["status"] == "aligned"
                and alignment["confidence"] < ALIGNMENT_REVIEW_CONFIDENCE
            ):
                alignment_review_rows.append(
                    {
                        "episode": episode,
                        "segment_id": segment["id"],
                        "begin_ms": segment["begin_ms"],
                        "end_ms": segment["end_ms"],
                        "confidence": alignment["confidence"],
                        "reference_cue_ids": [
                            cue["id"] for cue in segment["japanese"]
                        ],
                        "target_event_ids": [
                            event["id"] for event in segment["chinese"]
                        ],
                    }
                )
            for cue in segment["japanese"]:
                for line in cue["lines"]:
                    if not line["text"]:
                        continue
                    reference = {
                        "line_id": line["id"],
                        "episode": episode,
                        "segment_id": segment["id"],
                        "cue_id": cue["id"],
                        "begin_ms": cue["begin_ms"],
                        "end_ms": cue["end_ms"],
                    }
                    if line["character"] is None:
                        unresolved_rows.append(reference)
                    else:
                        character_rows.append(
                            {"character": line["character"], **reference}
                        )

    character_rows.sort(
        key=lambda row: (
            str(row["character"]),
            int(row["episode"]),
            int(row["begin_ms"]),
            str(row["line_id"]),
        )
    )
    unresolved_rows.sort(
        key=lambda row: (
            int(row["episode"]),
            int(row["begin_ms"]),
            str(row["line_id"]),
        )
    )
    alignment_review_rows.sort(
        key=lambda row: (
            int(row["episode"]),
            int(row["begin_ms"]),
            str(row["segment_id"]),
        )
    )
    write_jsonl(output / "character_index.jsonl", character_rows)
    write_jsonl(output / "speaker_review.jsonl", unresolved_rows)
    write_jsonl(output / "alignment_review.jsonl", alignment_review_rows)
    return len(character_rows), len(unresolved_rows), len(alignment_review_rows)


def update_manifest(path: Path, new_entries: list[dict[str, object]], replace_all: bool) -> None:
    entries_by_episode: dict[int, dict[str, object]] = {}
    if not replace_all and path.exists():
        try:
            existing = json.loads(path.read_text(encoding="utf-8"))
            entries_by_episode = {
                int(entry["episode"]): entry
                for entry in existing
                if isinstance(entry, dict) and "episode" in entry
            }
        except (OSError, ValueError, TypeError):
            entries_by_episode = {}
    for entry in new_entries:
        entries_by_episode[int(entry["episode"])] = entry
    write_json(path, [entries_by_episode[key] for key in sorted(entries_by_episode)])


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    selection = parser.add_mutually_exclusive_group(required=True)
    selection.add_argument("--episode", type=int, help="overall episode number")
    selection.add_argument("--all", action="store_true", help="process every mapped episode")
    parser.add_argument("--japanese-dir", type=Path, default=Path("gintama_cc"))
    parser.add_argument("--chinese-dir", type=Path, default=Path("gintama_subt"))
    parser.add_argument(
        "--corpus-config",
        type=Path,
        default=Path("corpus_config.json"),
        help="source-of-truth episode and subtitle mapping",
    )
    parser.add_argument("--output", type=Path, default=Path("dataset"))
    parser.add_argument(
        "--speaker-overrides",
        type=Path,
        help="reviewed speaker assignments in JSONL (default: OUTPUT/speaker_overrides.jsonl)",
    )
    return parser.parse_args()


def main(args: argparse.Namespace | None = None) -> int:
    args = args or parse_args()
    try:
        corpus = load_corpus_config(args.corpus_config)
        japanese = discover_japanese(args.japanese_dir, corpus)
        chinese = discover_chinese(args.chinese_dir, corpus)
        override_path = args.speaker_overrides or args.output / "speaker_overrides.jsonl"
        speaker_overrides = load_speaker_overrides(override_path)
        requested = sorted(corpus.expected_episodes) if args.all else [args.episode]
        if args.all:
            missing_japanese = sorted(corpus.expected_episodes - set(japanese))
            missing_chinese = sorted(corpus.expected_episodes - set(chinese))
            if missing_japanese or missing_chinese:
                parts: list[str] = []
                if missing_japanese:
                    parts.append(f"Japanese: {missing_japanese}")
                if missing_chinese:
                    parts.append(f"Chinese: {missing_chinese}")
                raise ValueError("configured episodes are missing source files (" + "; ".join(parts) + ")")
        manifest: list[dict[str, object]] = []
        for episode in requested:
            if episode not in japanese:
                raise ValueError(f"Japanese subtitle for episode {episode} was not found")
            if episode not in chinese:
                raise ValueError(f"Chinese subtitle for episode {episode} was not found")
            data = build_episode(
                episode,
                japanese[episode],
                chinese[episode],
                speaker_overrides,
            )
            destination = args.output / "episodes" / f"{episode:04d}.json"
            write_json(destination, data)
            metadata = data["metadata"]
            manifest.append(metadata)
            print(
                f"episode {episode}: {metadata['counts']['aligned_segments']} aligned segments, "
                f"offset {metadata['japanese_to_chinese_offset_ms']:+d} ms -> {destination}",
                flush=True,
            )
        update_manifest(args.output / "manifest.json", manifest, replace_all=args.all)
        indexed, unresolved, low_confidence = write_character_indexes(args.output)
        print(
            f"character index: {indexed} resolved lines; "
            f"speaker review queue: {unresolved} unresolved lines; "
            f"alignment review queue: {low_confidence} low-confidence segments",
            flush=True,
        )
        return 0
    except (OSError, ValueError, RuntimeError) as error:
        print(f"error: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
