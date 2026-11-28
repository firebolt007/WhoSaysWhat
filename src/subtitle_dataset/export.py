"""The website consumes a joined view; normalized artifacts remain authoritative."""

from .models import Track


def web_lines(episode: int, reference: Track, targets: tuple[Track, ...], alignments: list[dict], decisions: list[dict]) -> list[dict]:
    decisions_by_line = {row["line_id"]: row for row in decisions}
    ref_cues = {cue.id: cue for cue in reference.cues}
    translations = {}
    for target, artifact in zip(targets, alignments, strict=True):
        target_cues = {cue.id: cue for cue in target.cues}
        for link in artifact["links"]:
            if link["status"] != "aligned":
                continue
            shared_lines = [
                line.id for cue_id in link["reference"] for line in ref_cues[cue_id].lines
                if line.id in decisions_by_line
            ]
            text = "\n".join(target_cues[cue_id].text for cue_id in link["target"])
            for line_id in shared_lines:
                translations.setdefault(line_id, {})[target.language] = {
                    "text": text, "track_id": target.id, "cue_ids": link["target"],
                    "alignment_id": link["id"], "confidence": link["confidence"],
                    "scope": "alignment_group",
                    "shared_with": [item for item in shared_lines if item != line_id],
                }
    rows = []
    for cue in reference.cues:
        for line in cue.lines:
            if line.id not in decisions_by_line:
                continue
            decision = decisions_by_line[line.id]
            rows.append({
                "id": line.id, "episode": episode, "track_id": reference.id,
                "cue_id": cue.id, "start_ms": cue.start_ms, "end_ms": cue.end_ms,
                "text": line.text, "speakers": decision["speakers"],
                "speaker_source": decision["source"],
                "translations": translations.get(line.id, {}), "utterance_id": line.id + ":U",
            })
    return rows
