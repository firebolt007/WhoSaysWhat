> Historical progress record: commands below describe earlier dataset versions.
> Current commands and stage interfaces are documented in [SCHEMA_V3.md](SCHEMA_V3.md).

# Gintama Subtitle Dataset — Progress Summary

## Current schema: v3

Schema v3 is implemented in the `subtitle_dataset/` package. It separates raw
format parsing, corpus interpretation, generic timing/alignment, speaker
decisions, conservative speech units, and the frontend export. The dataset is
generated in `dataset_v3/`, with the v2 dataset retained in `dataset/` for
migration verification. See `SCHEMA_V3.md` for the complete format and commands.

V3 uses source-based cue/line IDs, `start_ms` throughout, frozen generic records,
standoff overrides, hashes/checksums for reuse, and shared-translation markers.
Speaker-only overrides can reuse alignment. Unmarked speakers remain unresolved.
Utterances are initially subtitle speech units, not inferred complete sentences.

The completed v3 migration is verified across all 328 episodes: 132,183 speech
lines and 105,156 alignment groups, with exact alignment/timing parity to v2.
All 23 tests pass. The final character index has 44,429 references (joint named
labels expand into separate name references); 88,609 lines remain unresolved,
and 552 low-confidence alignment groups are queued for review. Four malformed
ASS records remain visible with diagnostics. An unchanged full build reused all
328 episodes in 3.44 seconds, producing byte-identical exports and indexes.

## Goal

Build a reusable bilingual subtitle dataset from:

- Japanese Netflix `[cc]` SRT files in `gintama_cc/`
- Chinese ASS files in `gintama_subt/`
- The episode mapping represented by the available subtitle filenames

The dataset is intended for a character-based subtitle visualization frontend. Each record preserves Japanese dialogue, Chinese translation, speaker information, episode number, timing, and alignment quality.

## Implemented files

- `build_subtitle_dataset.py` — subtitle parsing, track selection, timing calibration, alignment, and JSON generation
- `test_build_subtitle_dataset.py` — regression tests for parsing and alignment behavior
- `dataset/manifest.json` — metadata for all generated episodes
- `dataset/episodes/0001.json` through `dataset/episodes/0328.json` — per-episode datasets
- `dataset/character_index.jsonl` — reference-only index of resolved character lines
- `dataset/speaker_review.jsonl` — unresolved speaker review queue
- `dataset/alignment_review.jsonl` — low-confidence timing-alignment review queue
- `dataset/speaker_overrides.jsonl` — optional manual or LLM-reviewed decisions
- `dataset/README.md` — schema and override documentation
- `corpus_config.json` — source-of-truth Netflix/Chinese episode mapping
- `REFACTOR_PLAN.md` — review comparison and deterministic refactor plan
- `download_jimaku_cc.py` — Jimaku subtitle downloader with the entry URL supplied as a command-line parameter

## Japanese SRT parsing

The parser now:

- Reads UTF-8, UTF-8 with BOM, and UTF-16 subtitles.
- Parses timestamps and multiline cues.
- Removes ASS positioning tags embedded in SRT text.
- Extracts balanced leading speaker markers such as `（銀時）`.
- Removes pronunciation readings from character names, for example `銀時(ぎんとき)` becomes `銀時`.
- Distinguishes dialogue, songs, and sound-effect annotations.
- Leaves separate unmarked cues unresolved instead of inheriting the previous speaker.
- Prevents annotations such as `銃声`, `泣き声`, and `ドアの閉まる音` from becoming characters.
- Preserves the raw text and marker for later inspection.

Only an explicit Netflix marker or a reviewed override populates `character`.
Physical wrapped lines inside one SRT cue remain part of the same extracted line,
but speakers are never inherited across separate cues.

## Chinese ASS parsing and track selection

The parser now:

- Uses the ASS `Format:` declaration instead of assuming fixed column positions.
- Preserves commas and line breaks inside subtitle text.
- Reads UTF-16 ASS files correctly.
- Separates dialogue from OP/ED lyrics, annotations, credits, and decorative typesetting.
- Detects and excludes embedded Japanese reference tracks.
- Selects the Chinese `Default` or `*Default` spoken track.
- Detects separate source-order blocks that reuse the same style and excludes pre-transcript decorative blocks.

This block selection fixed episodes such as 213 and 266, whose ASS files contain unrelated styled events before the actual Chinese transcript.

## Timing calibration and alignment

The aligner supports release differences that cannot be represented by one fixed offset:

1. It estimates a robust episode-wide offset from subtitle onset differences.
2. It searches up to five minutes in either direction to handle releases with inserted or removed material.
3. It calculates local timing anchors in overlapping windows.
4. Candidate timing modes are scored using onset proximity and subtitle-duration similarity.
5. Isolated timing modes are rejected unless they form a supported cold-open state.
6. Large alternative timing states must persist across multiple windows to avoid matching unrelated nearby dialogue.
7. Dynamic programming aligns the two tracks while supporting:
   - one-to-one matches
   - one-to-many matches
   - many-to-one matches
   - untranslated Japanese cues
   - unmatched Chinese cues

Alignment confidence and cost are stored on every segment so uncertain records can be reviewed later.

## Important corrected episodes

### Episode 213

The Chinese spoken transcript correctly starts with:

`0:02:08.05 → 0:02:09.79  现在由接待模式转为清扫模式`

It aligns with the Japanese cue beginning at `0:02:08.628`. The final episode contains 333 aligned segments with an approximately `-507 ms` dominant offset.

### Episode 266

The Chinese spoken transcript correctly starts with:

`0:00:08.21 → 0:00:11.93  在动画「银魂°」再开之际  接下来`

It aligns with the Japanese cue beginning at `0:00:07.590` using a local `+598 ms` timing anchor. Later dialogue uses a separate offset of approximately `+10.42 seconds`, caused by a release edit.

### Episode 304

A false cold-open timing state previously matched Japanese dialogue to later, unrelated Chinese lines. The persistence rule was tightened, and the opening now aligns correctly:

- Japanese: `とっておきの忍術は…`
- Chinese: `最适合你们特大号菊花的压轴忍术`

## Generated JSON structure

Each episode file contains:

- Schema version 2 and stable line IDs such as `E0009-JP0005-L01`
- Source filenames and episode identifiers
- Global offset and local timing anchors
- Selected and excluded ASS styles
- Parsing and alignment counts
- Aligned, Japanese-only, and Chinese-only segments
- Original Japanese cues and Chinese events
- Speaker, marker, raw text, begin/end times, confidence, and alignment cost
- Non-dialogue material stored separately

The canonical data remains organized per episode. `character_index.jsonl`
references these records without duplicating Japanese or Chinese text.
`speaker_review.jsonl` contains equivalent references for unresolved lines, and
reviewed decisions can be stored separately in `speaker_overrides.jsonl`.

## Schema-v2 comparison results

- Episode JSON files: **328**
- Manifest entries: **328**
- Aligned segments: **105,156**
- Japanese-only segments: **7,457**
- Chinese-only segments: **2,921**
- Mean alignment confidence: **0.922**
- Median alignment confidence: **0.942**
- Alignments below `0.6` confidence: **858**
- Alignment-review records below `0.5` confidence: **552**
- Median onset residual: **59 ms**
- 95th-percentile onset residual: **837 ms**
- Spoken Japanese lines with an explicit character: **43,574 / 132,183 (33.0%)**
- Unmarked spoken lines awaiting review: **88,609**
- Character-index references: **43,574**
- Speaker-review references: **88,609**
- Invalid aligned records: **0**
- Missing selected Chinese dialogue tracks: **0**
- Regression tests: **10 passed**

The schema-v2 dataset occupies approximately **161 MB** as readable episode
JSON plus its reference indexes, or approximately **17.8 MiB** when gzip
compressed.

## Known limitations

- Timing alignment cannot guarantee semantic equivalence. The 552 records in
  `alignment_review.jsonl` are the highest-priority candidates for manual or
  LLM-assisted review; the broader `< 0.6` set contains 858 records.
- Episode 122 has unusually sparse Japanese source coverage, so the Chinese track contains many lines with no Japanese counterpart.
- The 88,607 unmarked spoken lines intentionally remain `null`. A previous
  speaker is useful context, but is not reliable evidence: conversational
  turns can change speakers without a new Netflix marker.
- OP, ED, sound effects, signs, and translator notes are heterogeneous across releases. They are preserved separately where possible but are not the primary alignment target.
- Character aliases have not yet been normalized globally. Names such as full names, shortened names, roles, and group labels may refer to the same entity.

## Commands

Generate one episode:

```bash
python3 build_subtitle_dataset.py --episode 266 --schema-version 2 --output dataset
```

Regenerate the complete dataset:

```bash
python3 build_subtitle_dataset.py --all --schema-version 2 --output dataset
```

The generator reads `corpus_config.json`; it validates all configured source
episodes before an `--all` build and does not number files by sorted position.

Run the regression tests:

```bash
python3 -m unittest -v test_build_subtitle_dataset.py
```

## Recommended next steps

1. Create a character alias table without modifying the canonical extracted names.
2. Resolve selected `speaker_review.jsonl` entries and store confirmed results in `speaker_overrides.jsonl`.
3. Review alignments below a chosen confidence threshold, starting with `< 0.6`.
4. Use an LLM only for unresolved speaker attribution or questionable semantic matches, with nearby cues supplied as context.
5. Build the frontend from `character_index.jsonl` and lazy-load canonical episode records as needed.

