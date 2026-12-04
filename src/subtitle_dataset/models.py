"""Language-independent immutable records used by every v3 stage."""

from __future__ import annotations

from dataclasses import dataclass, field
from types import MappingProxyType
from typing import Mapping


@dataclass(frozen=True)
class Label:
    raw: str
    type: str  # speaker, group, annotation, sound, or unknown
    names: tuple[str, ...] = ()
    channel: str | None = None  # Transmission or presentation, including body swaps.

    def to_dict(self) -> dict:
        value = {"raw": self.raw, "type": self.type, "names": list(self.names)}
        if self.channel is not None:
            value["channel"] = self.channel
        return value


@dataclass(frozen=True)
class Line:
    id: str
    text: str
    raw: str
    label: Label | None = None
    header_line_id: str | None = None  # Standalone row supplying this line's label.

    def to_dict(self) -> dict:
        return {
            "id": self.id, "text": self.text, "raw": self.raw,
            "label": self.label.to_dict() if self.label else None,
            **({"header_line_id": self.header_line_id} if self.header_line_id is not None else {}),
        }

    @classmethod
    def from_dict(cls, value: dict) -> Line:
        label = value.get("label")
        return cls(
            value["id"], value["text"], value["raw"],
            Label(label["raw"], label["type"], tuple(label["names"]), label.get("channel")) if label else None,
            value.get("header_line_id"),
        )


@dataclass(frozen=True)
class Cue:
    id: str
    start_ms: int
    end_ms: int
    lines: tuple[Line, ...]
    kind: str = "unclassified"
    source: Mapping[str, str] = field(default_factory=dict)

    def __post_init__(self) -> None:
        if self.start_ms < 0 or self.end_ms < 0:
            raise ValueError(f"{self.id}: invalid subtitle interval")
        object.__setattr__(self, "lines", tuple(self.lines))
        object.__setattr__(self, "source", MappingProxyType(dict(self.source)))

    @property
    def text(self) -> str:
        return "\n".join(line.text for line in self.lines if line.text).strip()

    def to_dict(self) -> dict:
        return {
            "id": self.id, "start_ms": self.start_ms, "end_ms": self.end_ms,
            "kind": self.kind, "lines": [line.to_dict() for line in self.lines],
            "source": dict(self.source),
        }

    @classmethod
    def from_dict(cls, value: dict) -> Cue:
        return cls(
            value["id"], value["start_ms"], value["end_ms"],
            tuple(Line.from_dict(line) for line in value["lines"]),
            value["kind"], value["source"],
        )


@dataclass(frozen=True)
class Track:
    id: str
    language: str
    role: str
    format: str
    convention: str | None
    cues: tuple[Cue, ...]

    def to_dict(self) -> dict:
        return {
            "id": self.id, "language": self.language, "role": self.role,
            "format": self.format, "convention": self.convention,
            "cues": [cue.to_dict() for cue in self.cues],
        }

    @classmethod
    def from_dict(cls, value: dict) -> Track:
        return cls(
            value["id"], value["language"], value["role"], value["format"],
            value["convention"], tuple(Cue.from_dict(cue) for cue in value["cues"]),
        )


@dataclass(frozen=True)
class Alignment:
    reference: tuple[Cue, ...]
    target: tuple[Cue, ...]
    cost: float
