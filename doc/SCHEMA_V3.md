# Subtitle dataset schema v3

Schema v3 separates subtitle evidence, timing matches, speaker decisions, and
the joined data needed by the frontend. `dataset_v3/` contains derived outputs;
the original `dataset/` v2 export remains available for comparison.

## Build and verify

```bash
python3 build_subtitle_dataset.py --all --schema-version 3 --jobs 4
python3 -m subtitle_dataset.validate dataset_v3 --v2 dataset
python3 -m unittest -v test_schema_v3.py test_build_subtitle_dataset.py
```

V3 is now the default when `--schema-version` is omitted. `--episode 9` builds
one episode. Use `--schema-version 2 --output dataset` to run the compatibility
builder. The v3 builder rejects an output directory containing v2 episode JSON
files to protect that comparison dataset.

An unchanged episode is reused only when its source/config/code/override
fingerprint and all artifact checksums match. `--force` bypasses reuse. An edit
limited to speaker overrides reuses the already validated timing alignment.
Global JSONL indexes are regenerated after each run, including single-episode
runs, so they reflect every episode currently in the v3 output directory.

## File structure

Verified migration results:

- 328 episodes and 132,183 exported Japanese speech lines.
- All 105,156 alignment groups, costs, confidence values, and timing anchors
  match the schema-v2 comparison dataset.
- 43,574 speech lines have explicit named speaker labels; expanding explicitly
  named joint labels yields 44,429 character-index references.
- 88,609 speech lines remain unresolved; 552 alignment groups are in review.
- Four malformed ASS records are retained with parsing diagnostics.
- All 23 regression tests pass. Persisted artifact checksums, link references,
  speech-unit spans, exports, and review indexes pass the full validator.
- The final unchanged build reused all 328 episodes in 3.44 seconds and wrote
  byte-identical frontend exports and indexes.

```text
corpus_config.json                  # human-maintained corpus mapping
curation/speaker_overrides.jsonl    # human/LLM reviewed decisions
dataset_v3/
  manifest.json                    # published episode list and export schema
  episodes/0009/
    episode.json                   # inputs, checksums, counts, diagnostics
    tracks/ja-cc.json               # Japanese source evidence + interpretation
    tracks/zh-fansub.json           # Chinese source evidence + interpretation
    align/ja-cc__zh-fansub.json      # cue references and timing model
    speakers.json                  # speaker decisions referencing Japanese lines
    utterances.json                # conservative subtitle speech units
    lines.jsonl                    # joined per-episode frontend rows
  export/lines.jsonl                # joined rows for all generated episodes
  character_index.jsonl            # one reference per explicit/reviewed name
  speaker_review.jsonl             # unresolved speaker references
  alignment_review.jsonl           # alignment links below 0.5 confidence
```

All generated JSON artifacts declare a schema such as `track/3` or
`alignment/3`, `schema_version: 3`, and `input_fingerprint`. The manifest
declares the version for its JSONL exports; JSONL files contain data rows only.
Generated files may be deleted and rebuilt. Put corrections in `curation/`,
never directly in generated output.

## Generic records and stages

`subtitle_dataset/models.py` defines frozen `Label`, `Line`, `Cue`, `Track`,
`Alignment`, and timing records. Both SRT and ASS use the same `Cue`:

```json
{
  "id": "E0009:ja-cc:0005",
  "start_ms": 14097,
  "end_ms": 15682,
  "kind": "dialogue",
  "lines": [{
    "id": "E0009:ja-cc:0005:L01",
    "text": "ケツ毛ごと愛します",
    "raw": "ケツ毛ごと愛します",
    "label": null
  }],
  "source": {"source_index": "5", "legacy_v2_id": "JP0005"}
}
```

`start_ms`/`end_ms` have the same names in Python and JSON. Generic timing and
alignment functions operate only on cues and reference/target roles. Their
behavior does not depend on a language or subtitle format.

Stages are implemented in separate modules:

1. `parsers.py`: `read_srt` and `read_ass` retain format evidence without
   interpreting speaker markers. ASS comments, styles, Name fields, raw text,
   zero-duration events, and readable malformed records are retained.
2. `conventions.py`: Japanese CC interpretation and Chinese fansub selection
   return new records. Parser records are not mutated. Reader and interpreter
   registries are keyed by format and convention.
3. `timing.py` / `alignment.py`: generic calibrated timing and dynamic
   programming. The algorithm defaults match schema v2.
4. `speakers.py`: standoff decisions and conservative speech units.
5. `export.py`: join track text, decisions, and alignment links for the website.
6. `cli.py`: build/cache orchestration and reference indexes.

`TrackSpec` separates language, role, format, and convention. The default CLI
loads Japanese CC and Chinese fansubs using the existing corpus mapping.
The core `build_episode(episode, reference, targets, overrides)` API supports multiple target
languages: each aligns independently to the same reference. Adding another
language to corpus discovery/CLI configuration remains a separate small task.

## IDs and migration

- Japanese cue IDs use the SRT's original numeric source index, not the number
  of cues parsed so far.
- Line IDs use their first physical row inside the cue. Wrapped rows keep the
  first row's ID when interpreted as one logical line.
- ASS has no source cue number, so its cue IDs use the physical ASS source line.
  Editing lines earlier in that raw file can change later ASS IDs.
- Alignment IDs are hashes of the cue-ID groups, so unrelated insertions do
  not renumber every later link.
- Source hashes and `legacy_v2_id` preserve migration evidence. V2 line IDs
  such as `E0009-JP0005-L01` are accepted by the override loader and resolved
  against the current source, with unknown/duplicate references rejected.

IDs remain stable when the referenced raw source positions remain stable.
Changing the source cue numbering or rewrapping text can legitimately change
IDs; inspect the build diff and use `expected_text` on curated decisions.

## Speakers and utterances

A track label preserves the original marker and explicit names. A label such
as `新八・神楽` exposes both named speakers. A group such as `２人` is preserved
verbatim; it is not resolved into guessed members. Aliases such as `妙` and
`お妙` are also preserved until a curated alias registry exists.

`speakers.json` contains one decision per nonempty dialogue speech line:

```json
{"line_id":"E0009:ja-cc:0005:L01","speakers":[],"source":"unresolved"}
```

Unmarked cues do not inherit a speaker. Explicit labels use `source: cc_label`;
confirmed overrides use `source: override` and retain the entire review record.
The original label in the track file remains visible even when overridden.
Pure sound-effect cues and empty annotation lines are excluded from speech
decisions. Nonempty text following an annotation in a mixed dialogue cue is
retained with an unresolved speaker. Unknown or unusual markers still require
future curated classification.

`utterances.json` currently provides **subtitle speech units**, one per logical
spoken line, referencing its complete text span. It deliberately does not
claim to have found complete sentences or speaker turns across cues. Units
have `segmentation: unreviewed`. A future manual/LLM stage can replace these
with reviewed spans while preserving the underlying track IDs and evidence.

Example reviewed override:

```json
{"line_id":"E0009:ja-cc:0005:L01","speakers":["妙"],"method":"manual","expected_text":"ケツ毛ごと愛します"}
```

Store it in `curation/speaker_overrides.jsonl`, then rebuild episode 9. Existing
v2 `{line_id, character, method}` rows are also supported with
`--speaker-overrides dataset/speaker_overrides.jsonl`. `speakers: []` can
explicitly clear an incorrect source label. Unknown lines, duplicate resolved
IDs, non-speech targets, and mismatched `expected_text` values fail validation.
No LLM is called automatically. A future LLM can propose these same records;
its model, prompt version, evidence, and reviewer fields remain in provenance.

## Translation scope and timelines

The canonical alignment artifact contains references only, including unmatched
reference cues and unmatched target events. Unmatched target events retain
their own source timeline; v3 does not invent Japanese times for them.

The frontend export uses reference cue times for every Japanese speech line.
When a cue contains several speakers, each line retains that enclosing cue's
interval; the pipeline does not fabricate more precise per-speaker timestamps.
Translation objects include `scope: alignment_group`, a confidence value,
target cue IDs, alignment ID, and `shared_with` line IDs. If one Chinese event
covers multiple Japanese lines or speakers, it is exported as a shared group
translation. It is not asserted to be the exact translation of each sub-line.
The frontend can fetch the normalized alignment when it needs to present the
entire group together.

The ASS Name field (often `NTP`) stays in format metadata and is never used as
a character. Inline Japanese pronunciation readings remain in text; stripping
or converting those readings into ruby is deferred to a separate interpreter.
Alignment confidence is a timing agreement score, not a probability that a
speaker or translation is correct.

## Time and storage

The normalized stages retain all source evidence, including material excluded
from matching. The frontend JSONL duplicates text for convenient reading; the
per-episode export files allow cheap partial rebuilds, and the global export
provides a single stream for the website. Character/review indexes contain
references only.

The full v3 workspace uses approximately 474 MiB, including normalized source
evidence and both frontend export layouts. The global frontend JSONL is about
63 MiB uncompressed and 10.9 MiB with gzip. These are different deployment
choices: the frontend does not need every source/debugging artifact.

Each alignment has a separate dependency fingerprint covering eligible cue
IDs, intervals, algorithm code, and parameters. Speaker/export edits can reuse
matching alignment artifacts, and unchanged full builds use checksums rather
than rerunning dynamic programming. A measured unchanged 328-episode build took
about 3.5 seconds in this workspace. The migration is verified against the v2
data; v2 may later be archived after frontend migration is complete.
