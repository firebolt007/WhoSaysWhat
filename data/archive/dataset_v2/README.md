# Subtitle dataset schema

This directory is the schema-v2 comparison dataset. The current schema-v3
outputs live in `../dataset_v3/`; see [SCHEMA_V3.md](../SCHEMA_V3.md).

## Canonical episode files

`episodes/NNNN.json` is the canonical extracted and aligned dataset. Schema
version 2 follows these rules:

- `character` contains only an explicit Netflix `[cc]` speaker or a reviewed
  value from `speaker_overrides.jsonl`.
- An unmarked cue has `character: null`; speakers are never inherited across
  separate SRT cues.
- `marker` and `marker_type` preserve the source evidence.
- Every Japanese line has a stable ID such as `E0009-JP0005-L01`.
- Segment `begin_ms` and `end_ms` use the Japanese timeline. Original Chinese
  timings remain on the nested Chinese events.
- Alignment confidence measures timing agreement, not translation quality or
  speaker certainty.

Episode and Netflix identifiers live once in `metadata`; they are not repeated
on every segment.

## `character_index.jsonl`

One lightweight reference per resolved dialogue line:

```json
{"character":"妙","line_id":"E0009-JP0005-L01","episode":9,"segment_id":"E0009-A0004","cue_id":"JP0005","begin_ms":14097,"end_ms":15682}
```

The index deliberately does not duplicate Japanese or Chinese subtitle text.
The frontend can use `episode` and `segment_id` to load the canonical record.

## `speaker_review.jsonl`

One reference per unresolved dialogue line. These records are suitable for a
manual or LLM-assisted review queue. Context should be read from the episode
file rather than copied into the queue.

## `alignment_review.jsonl`

One reference per aligned segment whose timing confidence is below `0.5`. This
is distinct from speaker review: confidence measures the timing relationship
between the Japanese reference cue(s) and Chinese target event(s), not whether
the translation is semantically correct.

## `speaker_overrides.jsonl`

Reviewed decisions are stored separately from extracted facts. Each line is a
JSON object:

```json
{"line_id":"E0009-JP0005-L01","character":"妙","method":"manual"}
```

Only `line_id` and `character` are required by the generator. Fields such as
`method`, `note`, or reviewer information may be added for provenance. After
adding an override, regenerate the affected episode or the complete dataset.

## Generation

```bash
python3 build_subtitle_dataset.py --all --schema-version 2 --output dataset
```

`../corpus_config.json` is the source-of-truth mapping for Netflix season
ranges and Chinese subtitle filename rules. `--all` fails if any configured
reference episode lacks either source track; it never renumbers episodes based
on the files currently present.

The generator rewrites `manifest.json`, `character_index.jsonl`, and
`speaker_review.jsonl`, and `alignment_review.jsonl`. It reads but never overwrites
`speaker_overrides.jsonl`.
