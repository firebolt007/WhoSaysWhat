"""Language-independent immutable records used by every v3 stage."""

from __future__ import annotations

from dataclasses import dataclass, field
from types import MappingProxyType
from typing import Mapping


@dataclass(frozen=True)
class Label:
    raw: str
    type: str  # speaker, sound, or unknown; no probabilities are fabricated
    names: tuple[str, ...] = ()

    def to_dict(self) -> dict:
        return {"raw": self.raw, "type": self.type, "names": list(self.names)}


@dataclass(frozen=True)
class Line:
    id: str
    text: str
    raw: str
    label: Label | None = None

    def to_dict(self) -> dict:
        return {
            "id": self.id, "text": self.text, "raw": self.raw,
            "label": self.label.to_dict() if self.label else None,
        }

    @classmethod
    def from_dict(cls, value: dict) -> Line:
        label = value.get("label")
        return cls(
            value["id"], value["text"], value["raw"],
            Label(label["raw"], label["type"], tuple(label["names"])) if label else None,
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


@dataclass(frozen=True)
class TimingAnchor:
    at_ms: int
    offset_ms: int
    support: int


@dataclass(frozen=True)
class TimingModel:
    global_offset_ms: int
    anchors: tuple[TimingAnchor, ...] = ()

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
