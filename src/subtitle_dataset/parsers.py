"""Format readers preserve raw records; they do not interpret speakers or styles."""

import re
from pathlib import Path

from .io import read_text
from .models import Cue, Line


SRT_TIME = re.compile(r"^(\d{1,2}:\d{2}:\d{2}[,.]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}:\d{2}[,.]\d{1,3})(.*)$")


def timestamp_ms(value: str) -> int:
    hours, minutes, rest = value.strip().replace(",", ".").split(":")
    seconds, _, fraction = rest.partition(".")
    if not (0 <= int(minutes) < 60 and 0 <= int(seconds) < 60 and len(fraction) <= 3):
        raise ValueError(f"invalid subtitle timestamp: {value}")
    return (int(hours) * 3600 + int(minutes) * 60 + int(seconds)) * 1000 + int(fraction.ljust(3, "0") or "0")


def read_srt(path: Path, namespace: str) -> tuple[Cue, ...]:
    cues = []
    seen = set()
    for ordinal, block in enumerate(re.split(r"\n\s*\n", read_text(path).replace("\r\n", "\n").replace("\r", "\n").strip()), 1):
        if not block.strip():
            continue
        lines = block.splitlines()
        if len(lines) < 3 or not lines[0].strip().isdigit():
            raise ValueError(f"{path}: block {ordinal} needs a numeric SRT source index")
        source_index = str(int(lines[0].strip()))
        if source_index in seen:
            raise ValueError(f"{path}: duplicate SRT source index {source_index}")
        seen.add(source_index)
        match = SRT_TIME.fullmatch(lines[1].strip())
        if not match:
            raise ValueError(f"{path}: invalid timestamp in SRT cue {source_index}")
        cue_id = f"{namespace}:{int(source_index):04d}"
        cues.append(Cue(
            cue_id, timestamp_ms(match[1]), timestamp_ms(match[2]),
            tuple(Line(f"{cue_id}:L{index:02d}", text, text) for index, text in enumerate(lines[2:], 1)),
            source={
                "source_index": source_index, "settings": match[3].strip(),
                "raw": "\n".join(lines[2:]), "legacy_v2_id": f"JP{len(cues) + 1:04d}",
            },
        ))
    return tuple(cues)


def read_ass(path: Path, namespace: str) -> tuple[Cue, ...]:
    cues = []
    fields = []
    in_events = False
    legacy_count = 0
    for line_number, raw in enumerate(read_text(path).splitlines(), 1):
        stripped = raw.strip()
        if stripped.startswith("["):
            in_events = stripped.casefold() == "[events]"
            continue
        if not in_events:
            continue
        if stripped.casefold().startswith("format:"):
            fields = [item.strip().lower() for item in stripped.split(":", 1)[1].split(",")]
            if len(fields) != len(set(fields)) or not {"text", "start", "end"} <= set(fields):
                raise ValueError(f"{path}:{line_number}: invalid ASS Format")
            continue
        if not stripped.casefold().startswith(("dialogue:", "comment:")):
            continue
        if not fields:
            raise ValueError(f"{path}:{line_number}: ASS event without Format")
        event_type, payload = stripped.split(":", 1)
        # Text may contain commas even when Format places fields after it.
        text_index = fields.index("text")
        prefix = payload.lstrip().split(",", text_index)
        if len(prefix) != text_index + 1:
            # Preserve malformed source evidence without guessing where its
            # missing field belongs. Only independently readable times are used.
            start_index, end_index = fields.index("start"), fields.index("end")
            try:
                start, end = timestamp_ms(prefix[start_index]), timestamp_ms(prefix[end_index])
            except (IndexError, ValueError) as error:
                raise ValueError(f"{path}:{line_number}: unreadable ASS timestamps") from error
            cue_id = f"{namespace}:{line_number:06d}"
            cues.append(Cue(
                cue_id, start, end, (Line(f"{cue_id}:L01", "", payload),), "annotation",
                {"raw": raw, "text": "", "event_type": event_type.lower(),
                 "source_line": str(line_number), "parse_issue": "malformed_fields"},
            ))
            continue
        suffix_count = len(fields) - text_index - 1
        tail = prefix[-1].rsplit(",", suffix_count) if suffix_count else [prefix[-1]]
        values = prefix[:-1] + tail
        if len(values) != len(fields):
            raise ValueError(f"{path}:{line_number}: malformed ASS event")
        source = dict(zip(fields, values))
        start, end = timestamp_ms(source["start"]), timestamp_ms(source["end"])
        source.update({"event_type": event_type.lower(), "source_line": str(line_number), "raw": raw})
        if end < start:
            source["parse_issue"] = "end_before_start"
        text = source["text"]
        visible = re.sub(r"\{[^}]*}", "", text).strip()
        if event_type.casefold() == "dialogue" and visible and end > start:
            legacy_count += 1
            source["legacy_v2_id"] = f"ZH{legacy_count:04d}"
        cue_id = f"{namespace}:{line_number:06d}"
        cues.append(Cue(cue_id, start, end, (Line(f"{cue_id}:L01", text, text),), source=source))
    return tuple(cues)


FORMAT_READERS = {"srt": read_srt, "ass": read_ass}
