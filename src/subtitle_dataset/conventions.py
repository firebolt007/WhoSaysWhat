"""Japanese CC and Chinese fansub conventions; generic readers stay independent."""

import re
from collections import Counter
from dataclasses import dataclass, replace
from typing import Sequence

from .models import Cue, Label, Line

ASS_TAG_RE = re.compile(r"\{[^}]*}")
READING_RE = re.compile(r"\([^()]*\)")
KANA_RE = re.compile(r"[\u3040-\u30ff]")

SOUND_MARKER_RE = re.compile(
    r"(?:音|鳴き|拍手|ざわめき|チャイム|ノック|着信|ベル|サイレン|"
    r"ため息|うめき|悲鳴|歓声|笑い|せき|咳|くしゃみ|テレビ|ラジオ|"
    r"アナウンス|ナレーション|歌|一同ざわつく|銃声|泣き声|ほえる声|"
    r"騒ぎ声|うなり声|グズる声|声色変わる|げっぷ)"
)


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



@dataclass(frozen=True)
class TrackSelection:
    cues: tuple[Cue, ...]
    excluded_language_styles: tuple[str, ...] = ()
    excluded_secondary_styles: tuple[str, ...] = ()
    excluded_decorative_count: int = 0


def interpret_ja_cc(cues: Sequence[Cue]) -> tuple[Cue, ...]:
    interpreted = []
    for cue in cues:
        lines: list[Line] = []
        for physical in cue.lines:
            visible = ASS_TAG_RE.sub("", physical.raw).strip()
            marker, remainder = leading_marker(visible)
            if marker is not None:
                kind = "sound" if marker_type(marker) == "annotation" else "speaker"
                # Only explicit list separators are expanded; "２人" stays a group.
                names = tuple(filter(None, re.split("[・･]", normalize_character(marker)))) if kind == "speaker" else ()
                lines.append(replace(
                    physical, text=remainder, label=Label(marker, kind, names)
                ))
            elif lines and (lines[-1].label is None or lines[-1].label.type != "sound"):
                previous = lines[-1]
                lines[-1] = replace(
                    previous,
                    text=f"{previous.text}\n{visible}".strip(),
                    raw=f"{previous.raw}\n{physical.raw}",
                )
            else:
                lines.append(replace(physical, text=visible))
        has_song = any("♪" in line.raw for line in cue.lines)
        kind = (
            "song" if has_song else
            "sound" if lines and all(line.label and line.label.type == "sound" for line in lines) else
            "dialogue"
        )
        interpreted.append(replace(cue, lines=tuple(lines), kind=kind))
    return tuple(interpreted)


def interpret_zh_fansub(cues: Sequence[Cue]) -> tuple[Cue, ...]:
    interpreted = []
    for cue in cues:
        text = clean_ass_text(cue.source["text"])
        kind = (
            "annotation" if cue.source["event_type"] == "comment" or cue.end_ms <= cue.start_ms or not text else
            ass_event_kind(cue.source.get("style", ""), text)
        )
        interpreted.append(replace(
            cue, lines=(replace(cue.lines[0], text=text),), kind=kind
        ))
    return tuple(interpreted)


CONVENTION_INTERPRETERS = {"ja_cc": interpret_ja_cc, "zh_fansub": interpret_zh_fansub}

def select_target_dialogue(events: Sequence[Cue]) -> TrackSelection:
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
        if kana >= 20 and kana / max(1, visible) >= 0.08:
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

    # Typesetting overlays sometimes reuse the Default style but appear in a
    # separate source block before the actual transcript.  The spoken track is
    # the longest run whose timestamps progress forward in source-file order.
    runs: list[list[Cue]] = []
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
        {event.source.get("style", "") for event in language_filtered if event.source.get("style", "") not in primary_styles}
    )
    return TrackSelection(
        tuple(selected), tuple(sorted(japanese_styles)), tuple(secondary_styles), excluded_decorative_count
    )
