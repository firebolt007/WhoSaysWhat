"""Japanese CC and Chinese fansub conventions; generic readers stay independent."""

import re
from collections import Counter
from dataclasses import dataclass, replace
from typing import Sequence

from .config import DEFAULT_SELECTION_CONFIG, SelectionConfig
from .models import Cue, Label, Line

ASS_TAG_RE = re.compile(r"\{[^}]*}")
SRT_FONT_TAG_RE = re.compile(r"</?font\b[^>]*>", re.IGNORECASE)
MUSIC_PREFIX_RE = re.compile(r"^(?:♪\s*)+")
READING_RE = re.compile(r"\([^()]*\)")
KANA_RE = re.compile(r"[\u3040-\u30ff]")


def clean_srt_text(text: str) -> str:
    return SRT_FONT_TAG_RE.sub("", ASS_TAG_RE.sub("", text)).strip()


def leading_marker(text: str) -> tuple[str | None, str]:
    """Read a balanced leading marker, allowing an initial music symbol."""
    original = text
    text = MUSIC_PREFIX_RE.sub("", text)
    if not text or text[0] not in "（(":
        return None, original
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
    return None, original


def normalize_character(marker: str) -> str:
    name = READING_RE.sub("", marker)
    return re.sub(r"\s+", "", name).strip("：: ")


def interpret_cc_label(marker: str) -> Label:
    """Separate explicit presentation prefixes; never infer group members."""
    name = normalize_character(marker)
    channel = None
    parts = re.split("[：:]", name, maxsplit=1)
    if len(parts) == 2:
        prefix, name = parts
        known_channels = {
            "無線", "スピーカー", "テレビ", "テレビ音声", "パソコン音声",
            "マイク音声", "モニター音声", "ラジカセ", "レシーバー", "機械",
        }
        if not name or not (prefix in known_channels or prefix.endswith(("の体", "の声"))):
            return Label(marker, "unknown")
        channel = prefix
    if re.fullmatch(r"(?:[0-9０-９一二三四五六七八九十]+人|.+(?:たち|達)|一同|全員)", name):
        return Label(marker, "group", channel=channel)
    names = tuple(filter(None, re.split("[・･]", name)))
    return Label(marker, "speaker", names, channel)



def clean_ass_text(text: str) -> str:
    text = ASS_TAG_RE.sub("", text)
    text = text.replace(r"\N", "\n").replace(r"\n", "\n").replace(r"\h", " ")
    return text.strip()


def ass_section_marker(text: str) -> tuple[str, str] | None:
    """Recognize full-line editorial dividers, not ordinary dialogue keywords."""
    match = re.fullmatch(r"={3,}\s*(.+?)\s*={3,}", text)
    if match is None:
        return None
    label = match[1].strip()
    normalized = label.casefold()
    if normalized == "正文":
        section = "main"
    elif re.fullmatch(r"(?:(?:op|ed|in)|插入曲|插曲|插入歌)\d*", normalized):
        section = "song"
    elif normalized in {"注释", "注釋", "zhushi", "info", "comment", "comments", "title", "subhead"}:
        section = "annotation"
    else:
        section = "unknown"
    return section, label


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



@dataclass(frozen=True)
class TrackSelection:
    cues: tuple[Cue, ...]
    excluded_language_styles: tuple[str, ...] = ()
    excluded_secondary_styles: tuple[str, ...] = ()
    excluded_decorative_count: int = 0
    method: str = "dialogue"
    runs: tuple[dict, ...] = ()
    excluded_cue_ids: tuple[str, ...] = ()


def interpret_ja_cc(cues: Sequence[Cue], *, speaker_headers: frozenset[str] = frozenset()) -> tuple[Cue, ...]:
    """Attach known standalone headers only to the next unmarked block in a cue."""
    interpreted = []
    for cue in cues:
        lines: list[Line] = []
        pending = None
        has_song = any("♪" in line.raw for line in cue.lines)
        for physical in cue.lines:
            visible = clean_srt_text(physical.raw)
            marker, remainder = leading_marker(visible)
            if marker is not None:
                pending = None  # Every marker terminates a previous header.
                lines.append(replace(
                    physical, text=remainder,
                    label=interpret_cc_label(marker) if remainder else Label(marker, "annotation"),
                ))
                if not remainder and marker in speaker_headers and not has_song:
                    pending = len(lines) - 1
            elif pending is not None and visible:
                header = lines[pending]
                label = interpret_cc_label(header.label.raw)
                lines[pending] = replace(header, label=label)
                lines.append(replace(physical, text=visible, label=label, header_line_id=header.id))
                pending = None
            elif lines and lines[-1].text:
                previous = lines[-1]
                lines[-1] = replace(
                    previous,
                    text=f"{previous.text}\n{visible}".strip(),
                    raw=f"{previous.raw}\n{physical.raw}",
                )
            else:
                pending = None
                lines.append(replace(physical, text=visible))
        kind = (
            "song" if has_song else
            "annotation" if lines and all(line.label and line.label.type == "annotation" for line in lines) else
            "dialogue"
        )
        interpreted.append(replace(cue, lines=tuple(lines), kind=kind))
    return tuple(interpreted)


def interpret_zh_fansub(cues: Sequence[Cue], *, section_overrides: dict[str, str] | None = None) -> tuple[Cue, ...]:
    section_overrides = section_overrides or {}
    if set(section_overrides) - {cue.source.get("source_line") for cue in cues}:
        raise ValueError("manual section boundary is absent from the source")
    interpreted = []
    section = None
    section_label = None
    section_marker_id = None
    # Dividers describe source-file order, even when their timestamps are zero.
    for cue in cues:
        text = clean_ass_text(cue.source["text"])
        marker = ass_section_marker(text)
        if marker is not None:
            section, section_label = marker
            section_marker_id = cue.id
        override = section_overrides.get(cue.source.get("source_line"))
        if override is not None:
            section, section_label, section_marker_id = override, "manual:" + override, cue.id
        source = dict(cue.source)
        if override is not None:
            source["section_override"] = override
        if section is not None:
            source.update(section=section, section_label=section_label, section_marker_id=section_marker_id)
        if marker is not None or cue.source["event_type"] == "comment" or cue.end_ms <= cue.start_ms or not text:
            kind = "annotation"
        elif section in {"song", "annotation"}:
            kind = section
        else:
            kind = ass_event_kind(cue.source.get("style", ""), text)
        interpreted.append(replace(
            cue, lines=(replace(cue.lines[0], text=text),), kind=kind, source=source
        ))
    return tuple(interpreted)


CONVENTION_INTERPRETERS = {"ja_cc": interpret_ja_cc, "zh_fansub": interpret_zh_fansub}

def _select_style_dialogue(events: Sequence[Cue], config: SelectionConfig) -> TrackSelection:
    """Select the primary Chinese dialogue track from a styled ASS file.

    Fansub ASS files often contain recap cards, titles, signs, translator notes,
    and Japanese reference tracks alongside the spoken Chinese subtitles.  In
    this corpus the spoken track consistently uses ``Default`` or
    ``*Default``.  Feeding every unknown style to the aligner causes decorative
    events to be mistaken for dialogue.
    """
    by_style: dict[str, list[Cue]] = {}
    for event in events:
        if event.kind == "dialogue" and event.text:
            by_style.setdefault(event.source.get("style", ""), []).append(event)

    japanese_styles: set[str] = set()
    for style, styled_events in by_style.items():
        text = "".join(event.text for event in styled_events)
        visible = sum(character.isalnum() for character in text)
        kana = len(KANA_RE.findall(text)) # can we detect text not intended for the target language? --ff  Japanese kana is a strong signal.
        if kana >= config.minimum_kana_count and kana / max(1, visible) >= config.minimum_kana_ratio:
            japanese_styles.add(style)

    language_filtered = [
        event
        for event in events
        if event.kind == "dialogue" and event.text and event.source.get("style", "") not in japanese_styles
    ] # is this a good name --ff
    primary_styles = {
        event.source.get("style", "")
        for event in language_filtered
        if event.source.get("style", "").lower().lstrip("*").strip() == "default"
        or event.source.get("style", "").lower().lstrip("*").strip().startswith("default -")
    }
    if not primary_styles and language_filtered:
        counts = Counter(event.source.get("style", "") for event in language_filtered)
        primary_styles = {counts.most_common(1)[0][0]}

    primary_candidates = [
        event for event in language_filtered if event.source.get("style", "") in primary_styles
    ]

    secondary_styles = sorted(
        {event.source.get("style", "") for event in language_filtered if event.source.get("style", "") not in primary_styles}
    )
    return TrackSelection(
        tuple(primary_candidates), tuple(sorted(japanese_styles)), tuple(secondary_styles)
    )


def select_target_dialogue(
    events: Sequence[Cue], config: SelectionConfig = DEFAULT_SELECTION_CONFIG,
    rule: dict | None = None,
) -> TrackSelection:
    """Use marked main sections, otherwise the largest (or manually chosen) run."""
    has_main = any(event.source.get("section") == "main" for event in events)
    candidates = [
        event for event in events
        if event.source.get("section") == "main"
    ] if has_main else list(events)
    selection = _select_style_dialogue(candidates, config)
    chosen = (rule or {}).get("runs")
    if has_main:
        if chosen is not None:
            raise ValueError("manual run selection cannot replace explicit main sections")
        return replace(
            selection, method="main_sections",
            cues=tuple(sorted(selection.cues, key=lambda cue: (cue.start_ms, cue.end_ms, cue.id))),
        )

    runs: list[list[Cue]] = []
    for event in selection.cues:
        if (runs and event.source.get("section_marker_id") == runs[-1][-1].source.get("section_marker_id")
                and event.start_ms + config.rollback_ms >= runs[-1][-1].start_ms):
            runs[-1].append(event)
        else:
            runs.append([event])
    reports = [
        {"index": index, "cue_count": len(run),
         "source_lines": [int(run[0].source["source_line"]), int(run[-1].source["source_line"])],
         "start_ms": min(cue.start_ms for cue in run), "end_ms": max(cue.end_ms for cue in run)}
        for index, run in enumerate(runs, 1)
    ]
    if chosen is None:
        chosen = [max(range(1, len(runs) + 1), key=lambda index: (
            len(runs[index - 1]), reports[index - 1]["end_ms"] - reports[index - 1]["start_ms"]
        ))] if runs else []
    else:
        if any(index < 1 or index > len(runs) for index in chosen):
            raise ValueError(f"manual run selection {chosen} is outside 1..{len(runs)}")
        expected = (rule or {}).get("expected_runs")
        if expected is not None and [reports[index - 1] for index in chosen] != expected:
            raise ValueError("manual run boundaries changed; review the configured run inventory")
    selected = [cue for index in chosen for cue in runs[index - 1]]
    return replace(
        selection, cues=tuple(sorted(selected, key=lambda cue: (cue.start_ms, cue.end_ms, cue.id))),
        excluded_decorative_count=len(selection.cues) - len(selected),
        method="manual_runs" if rule and rule.get("runs") is not None else "largest_run",
        runs=tuple({**report, "selected": report["index"] in chosen} for report in reports),
    )
