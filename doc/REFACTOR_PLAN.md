# Deterministic dataset refactor plan

## Current status: schema v3

The schema-v3 migration is now implemented in `subtitle_dataset/` and documented
in [SCHEMA_V3.md](SCHEMA_V3.md). The first phase below was completed before the
schema migration; it remains useful as the rationale for separating those
changes.

V3 adds the generic immutable `Cue`/`Line`/`Label`/`Track` types, separate format
readers and convention interpreters, language-independent alignment, normalized
tracks/alignment/speaker artifacts, conservative speech units, a website JSONL
export, input fingerprints, incremental reuse, and artifact validation.

The outputs live in `data/dataset_v3/`. ALASS now synchronizes targets onto the
reference timeline; dynamic programming chooses cue groups. The custom timing
algorithm and obsolete v2 builder/comparison paths have been removed. The
remaining review notes below describe the historical refactoring rationale.

## Review comparison

The external review and the current implementation agree on the essential
architecture:

- Japanese Netflix CC is the reference track because it is the only source
  carrying speaker labels.
- Chinese is independently aligned to the Japanese timeline.
- Raw subtitle evidence must remain available after interpretation.
- Speaker guesses must be stored separately from deterministic extraction.
- Alignment confidence is useful as a review signal, not semantic proof.

The review identifies two correctness issues that take priority over a large
architecture rewrite:

1. `discover_japanese()` assigns overall episode numbers by the position of a
   sorted file. A missing file would shift every later mapping.
2. Speaker labels are not uniformly character names; subtitle sound labels such
   as `（げっぷ）` must not enter the character index.

The initial refactor preserved schema v2 so mapping and marker fixes could be
verified independently. The subsequently authorized v3 migration adopts the
staged track/alignment/speaker model and compares its resulting links against
that v2 baseline.

## This refactor

### 1. Explicit corpus mapping

**Why:** eliminate positional numbering and move corpus-specific filename rules
out of Python.

**How:** `corpus_config.json` declares Netflix season ranges and Chinese subtitle
source rules. `discover_japanese()` derives the overall episode number from the
configured Netflix season range; `discover_chinese()` resolves S1/S2/S3/S4 by
configured directory and part offsets. `--all` validates that every configured
episode has both source tracks.

This also makes the S3 filename typo (`34(294)`, which is episode 299) explicit
and handles S4's three independently numbered parts correctly.

### 2. Named deterministic algorithm configuration

**Why:** timing and alignment constants are intentional corpus tuning, not magic
numbers. Grouping them makes review and regression testing practical.

**How:** frozen `TimingConfig` and `AlignmentConfig` dataclasses provide all
timing-window, persistence, matching, and dynamic-programming parameters.
The algorithms receive config explicitly, with stable defaults.

### 3. Conservative marker interpretation

**Why:** a sound-word blocklist cannot prove that an arbitrary label is a
character. The exported fact layer must prefer `null` over a false character.

**How:** keep raw marker evidence; classify known sound markers—including
`げっぷ`—as sound rather than a character. A curated character registry is the
next deterministic step; it will be source-controlled and read by the parser,
not generated from its own previous output. Ambiguous markers remain unresolved.

### 4. Separate review indexes

**Why:** unresolved speakers and low-confidence timing matches need distinct
future workflows. A frontend character index must not contain speculative data.

**How:** retain `character_index.jsonl` for explicit/reviewed speakers and
`speaker_review.jsonl` for unlabelled dialogue. Add
`alignment_review.jsonl` for aligned segments below the fixed confidence
threshold. All indexes contain stable references only; they never duplicate
subtitle text.

### 5. Regression coverage

**Why:** the corpus has already exposed special cases that generic unit tests
miss.

**How:** test mapping without positional discovery, S2/S3/S4 offsets, the
episode-9 unlabelled-speaker counterexample, sound marker classification, and
the episode-304 timing persistence safeguard. Full-corpus verification checks
all configured episodes, stable IDs, index integrity, and absence of temporary
files.

## Schema-v3 implementation

- `models.py`: one immutable cue type for every language/format; named labels
  preserve original evidence.
- `parsers.py` / `conventions.py`: read raw SRT/ASS independently of CC/fansub
  interpretation. Malformed but readable ASS records remain available with
  diagnostics and are excluded from matching.
- `timing.py` / `alignment.py`: operate on generic reference and target cues;
  every target aligns independently to the reference.
- `pipeline.py`: build normalized stages with stable source-based IDs.
- `speakers.py`: explicit CC decisions and curated overrides are standoff
  records. Overrides retain provenance and do not overwrite source labels.
- `export.py`: joined frontend rows mark group translations as shared.
- `cli.py`: parallel episode builds, source/config/code fingerprints, checksum
  validation before reuse, and alignment reuse for speaker-only curation edits.
- `validate.py`: verify persisted references, checksums, exports, and v2 parity.

Utterances currently represent one logical subtitle speech unit per spoken
line, marked `segmentation: unreviewed`. They provide a stable starting point
for later sentence/turn segmentation without introducing guessed boundaries.

## Still deferred

- Splitting sentences or assigning speakers by continuation punctuation.
- Character aliases, group-name decomposition, LLM decisions, and voice data.
- A curated character registry for unusual speaker/sound markers.
- Configuring additional corpus languages in the CLI (the generic pipeline
  already accepts multiple targets).

These are useful, but they need their own source-of-truth files and evaluation
sets. They must not be silently inferred into the canonical export.
