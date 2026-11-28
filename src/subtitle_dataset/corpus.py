"""Corpus-specific discovery kept separate from parsing and alignment."""

import json
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

JAPANESE_FILE_RE = re.compile(r"\.S(?P<season>\d+)E(?P<episode>\d+)\.", re.IGNORECASE)
PAIR_EPISODE_RE = re.compile(r"\[(\d+)\((\d{3})\)\]")
SINGLE_EPISODE_RE = re.compile(r"\[(\d{3})\]")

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
