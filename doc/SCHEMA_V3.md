# Subtitle dataset schema v3

## Stage commands

Use `python3 scripts/subtitle_dataset.py COMMAND` (or add `--help` to a command):

| Command | Input | Result |
| --- | --- | --- |
| `build --episode 17` / `build --all` | Raw subtitles and optional speaker curation | Save processed episodes, then export web data |
| `update [--episode 17]` | Saved tracks and optional speaker curation | Rewrite speaker decisions, utterances and episode metadata, then export; preserve tracks and calibrated times |
| `export` | Saved dataset, UUID registry and character catalog | Regenerate all web files; preserve processed artifacts and UUID bindings |
| `collect-speakers` | Japanese subtitle sources | Refresh editable label inventory and character presence |
| `validate` | Saved dataset, web files and UUID registry | Verify consistency without changing data |

`update` currently applies speaker curation; it does not rerun parsing, timing
or alignment. Without `--episode`, it updates all saved episodes. `--episode`
and `--all` select scope for `build`/`update`; `--jobs` belongs only to `build`.
Export never applies unapplied edits in speaker labels or overrides. Run `update`
first to incorporate those corrections. The character catalog is read as-is.

Japanese speaker files keep their current auto-loaded defaults for `build` and
`update`: `--speaker_labels [PATH]` selects `curation/speaker_labels.json`, and
`--speaker_overrides [PATH]` selects `curation/speaker_overrides.jsonl` when no
path is supplied. Custom paths replace those inputs. Processing validates the
selected files; it never rewrites label or override decisions. Selection,
timing, alignment and UUID storage still follow `--manual-rules`.

Chinese review is independent: `build --ch_annotation_labels [PATH]` uses the
repository's `curation/ch_annotation_labels.json` for a bare flag, or a supplied
file. Omitting it disables reviewed Chinese roles, while automatic leading
marker extraction still runs. This option belongs only to `build`. `update`
works on saved speaker decisions and `export` reads saved results.

The CLI parses commands and coordinates their handlers in `cli.py`; no separate
workflow module is needed. `pipeline.py` calculates episode results.
`export.py` owns web publication. Shared saved-file helpers live in `io.py`.
The processing workflow writes `data/dataset_v3/manifest.json` before export;
the exporter reads that saved snapshot, verifies summary/artifact checksums,
and writes only the web view and its manifest. UUID allocation still uses the
existing persistent registry, so a first build can register new source lines.
Exporting an unchanged saved dataset keeps existing UUIDs and file contents.

The previous `build_subtitle_dataset.py` script and mode flags were removed.
Existing historical update records are preserved; new `update` records use
`operation: update`. Routine build/export commands do not append speaker changes.

Schema v3 separates subtitle evidence, timing matches, speaker decisions, and
the joined data needed by the frontend. `data/dataset_v3/` holds canonical
processing artifacts; `data/views/web/` holds generated frontend views (`web/1`).
The archived v2 data remains available in `data/archive/dataset_v2/`.

## Build and verify

Install [ALASS](https://github.com/kaegi/alass) first (`brew install alass` on
macOS). Synchronization requires `alass-cli`; there is no alternate timing
algorithm or silent fallback.

```bash
python3 scripts/subtitle_dataset.py build --all --jobs 4 --speaker_labels --speaker_overrides
python3 scripts/subtitle_dataset.py validate
PYTHONPATH=src python3 -m unittest discover -s tests -v
```

`build --episode 9` builds one episode. `--output` chooses the canonical dataset
directory; `--web-output` independently chooses the web views directory. They
must be separate directories, neither nested inside the other. The publisher
reads saved canonical artifacts to regenerate all currently built episodes'
web views. There is no global combined copy of `lines.jsonl`.

For speaker curation changes, use:

```bash
python3 scripts/subtitle_dataset.py update --speaker_labels --speaker_overrides
python3 scripts/subtitle_dataset.py update --episode 9 --speaker_labels --speaker_overrides
```

Without `--episode`, this updates every episode already saved in the selected
dataset directory; `update --all` is equivalent. It applies the selected
label mappings and line overrides, updates speech units and speaker counts, then
refreshes character presence and all website views and indexes. It does not read
raw subtitles, discover source files, call ALASS, or redo cue selection. Speaker-dependent line assignments are refreshed
from saved calibrated times and existing cue matches; manual translation rules
are reapplied last. Manually reconnected groups restore their automatic DP
groups on the saved clock before that refinement.
Missing or modified saved artifacts are rejected before any episode is updated;
run a normal build to repair them. Invalid selected overrides also fail before
episode writes. `collect-speakers` is a separate command.

Tracks retain their bytes and original build fingerprints. Alignment files are
rewritten only when speaker-dependent assignments change; their calibrated
times stay unchanged.
Updated speaker artifacts and episode summaries receive a new fingerprint from
the saved build inputs plus current speaker mappings, overrides, and
`speaker_code_sha256`. The original full-build code and source provenance remain
recorded; a speaker update does not claim to have rebuilt other stages. Repeated
updates reuse unchanged speaker artifacts. Existing public UUID bindings remain
unchanged. Character presence includes mapped annotations and songs from saved
physical rows; presence for episodes outside a partial saved dataset is retained.
Use a normal build after changing raw subtitles, parsing/selection rules, or timing
settings. Website files and global indexes are still republished on each run.

Speaker updates append one JSONL record per run to `reports/dataset_updates.jsonl`
(`--update-log PATH` selects another destination). A record contains `timestamp`
(UTC), `operation`, `result`, and `changes`. Each change has a `line_id` and
`before`/`after` states containing speakers, decision source, and confidence/method
when present. Only changed states are listed; unchanged runs have an empty list.
Failures include `error` and only changes already written to `speakers.json`,
even if later episode artifacts or web publication failed. A successful record is
appended after publication completes. Full builds do not write this history.

## Chinese parenthetical marker review

Chinese interpretation now extracts leading parentheses before dialogue
selection. Ordinary parentheses inside a sentence are preserved. Multiple
leading groups, balanced groups spanning display lines, and mixed-width
parentheses are supported without modifying Japanese `leading_marker()`.
Unclosed groups are collected for review and remain literal text by default.

A complete unreviewed fragment is treated as a label candidate and removed from
dialogue text. If nothing spoken remains, the cue becomes annotation and does
not enter ALASS or cue matching. Mixed cues keep their cue ID and full original
interval. Text after a removed fragment remains dialogue unless reviewed scope
explicitly includes it. This automatic extraction applies even without a review
file, so review literal parenthesized speech before rebuilding working data.

The review file is JSON with `schema_version: 1`, an explanatory `_help` string,
and a `labels` list. Each occurrence has `cue_id`, one-based `fragment` and
`line`, `label` (inside the parentheses), `complete`, editable `role`, optional
`scope`, `expected_text` (the complete cleaned original event text), and
`source_sha256`. Roles are:

| Role | Interpretation |
| --- | --- |
| `null` | Unreviewed: complete groups are label candidates; incomplete groups stay literal |
| `speaker` | Keep marker metadata and attach it to the following dialogue inside the same cue |
| `annotation` | Keep the annotation in raw parts, exclude its text from dialogue |
| `text` | Keep the original parentheses and contents as part of the following dialogue |

`scope` defaults to `fragment`. `scope: line` is allowed only with role
`annotation`, for example `（注）explanation`: the explanation is also excluded,
while later display lines remain dialogue. Conflicting explicit roles on a
whole-line annotation fail validation. Cue IDs, fragment positions, source hash
and expected text prevent applying decisions to a different source occurrence.
Identical text in different cues can have different roles. Chinese speaker
metadata does not assign canonical Japanese speakers.

Run the collection utility once, before migrating the Chinese interpretation:

```bash
# One-off review-file creation; this is not a new dataset subcommand.
python3 scripts/collect_ch_annotation_labels.py
```

It reads saved selected Chinese cues and writes
`curation/ch_annotation_labels.json`. Repeating it preserves previous reviews,
including records that later leave selection, and refuses to overwrite a
reviewed occurrence whose source changed. Optional `--dataset` and `--output`
select isolated inputs/destinations.

After reviewing, the processing option is:

```bash
python3 scripts/subtitle_dataset.py build --episode 16 --ch_annotation_labels
```

Implementation: `ch_annotation_labels.py` validates review files; `load_track()`
passes per-episode rules to `interpret_zh_fansub()`; classified parts use existing
`Line`/`Label` types. Excluded parts have empty `Line.text` and preserved raw
content; `Cue.source` retains the full original ASS event. `Cue.text` therefore
contains only interpreted dialogue. Selection, matching and translation export
all consume this same text. Style and source-order run detection retain the original layout as boundary
evidence (`source.pre_marker_kind`), then select the interpreted dialogue. This
prevents removing a late annotation from erasing a rollback boundary and
admitting credits into the main run. Annotation evidence is never sent to ALASS.
No separate export filter or frontend-only copy is
introduced, and no Chinese-only annotation web entries are added in this step.

Reviews are snapshotted in episode inputs. Changes invalidate the processing
fingerprint. The existing alignment fingerprint changes when selected cue IDs
or intervals change, which forces synchronization/matching to run again. A
text-only change with identical timing inputs can reuse alignment and still
export the newly interpreted text. Validation rechecks saved parts and ensures
annotation-only cues never enter target alignment selection. Existing Japanese
interpretation, speaker-header recognition, public UUIDs and models are unchanged.
Previously saved datasets remain readable until explicitly rebuilt.

## Synchronization decision

The standalone experiment is recorded in
[reports/alass_comparison.json](../reports/alass_comparison.json); the reusable
text-reviewed pairs are in `tests/fixtures/alignment_gold.json`.

On episodes 9, 15, 157, 213, 266, and 304, ALASS matched 58 of 59 checked groups,
compared with 57 for the former custom timing algorithm. Median paired-group
midpoint difference decreased from 141 ms to 100 ms. These are a small,
purposive, assistant-reviewed sample, not a corpus-wide accuracy measurement.
Both methods still misassign the short 高杉 fragment in episode 304.

Known-transform controls cover a constant offset, a 25/24 speed ratio, a
10-second insertion, and a deleted 30-second scene. Direction matters: shifting
the longer reference onto a shortened target failed the deletion control.
The chosen implementation always shifts the target to the reference timeline;
this direction passed all four timing controls. Full frame-rate detection stays
enabled. Temporary build/validation outputs do not replace the main dataset.

`timing.py` is an ALASS adapter. It serializes IDs and intervals into temporary
SRT files and returns corrected target cue copies. The raw target track remains
unchanged. `alignment.py` compares these copies with reference cues using dynamic
programming. The alignment artifact stores the engine identity and a
`synchronization/1` map from target cue IDs to reference-clock intervals.

An unchanged episode is reused only when its source/config/code/override
fingerprint (including the ALASS binary identity) and all artifact checksums match. `--force` bypasses reuse. An edit
limited to speaker overrides or label classifications reuses the already validated timing alignment.
Each episode fingerprints only the label classifications used in its dialogue;
refreshing inventory counts/examples does not invalidate episode caches.
Global JSONL indexes are regenerated after each run, including single-episode
runs, so they reflect every episode currently in the v3 output directory.

## File structure

```text
corpus_config.json                  # human-maintained corpus mapping
curation/manual_rules.json         # selection, timing, alignment, correction entry point
curation/speaker_overrides.jsonl   # default opt-in line overrides
curation/speaker_labels.json       # editable source labels and canonical-name mappings
curation/characters.json           # automatically refreshed marker-confirmed episode lists
curation/entry_ids/0009.jsonl      # persistent public UUID bindings; keep under version control
data/dataset_v3/
  manifest.json                    # dataset/3; canonical episode summaries
  episodes/0009/
    episode.json                   # inputs, checksums, counts, diagnostics
    tracks/ja-cc.json               # Japanese source evidence + interpretation
    tracks/zh-fansub.json           # Chinese source evidence + interpretation
    align/ja-cc__zh-fansub.json      # cue references and ALASS comparison times
    speakers.json                  # speaker decisions referencing Japanese lines
    utterances.json                # conservative subtitle speech units
data/views/web/
  manifest.json                    # web/1; hashes, episode files, UUID registry hashes
  episodes/0009/lines.jsonl         # atomic dialogue/annotation entries, with persistent UUIDs
  frontend/manifest.json           # frontend/2; paths and hashes for complete episode reading views
  frontend/episodes/0009/reading.json # reading/1; all entries as ordered UUID-based items
  character_index.jsonl            # canonical name -> episode/line UUID references
  characters.json                  # canonical names, confirmed counts and episode lists
  speaker_index.json               # enabled canonical perspective options
  speaker_review.jsonl             # unresolved speaker references
  alignment_review.jsonl           # alignment links below 0.5 confidence
```

Episode JSON artifacts declare a schema such as `track/3` or
`alignment/3`, `schema_version: 3`, and `input_fingerprint`. The manifest
declares the version for its JSONL exports; JSONL files contain data rows only.
Generated files may be deleted and rebuilt. Put corrections in `curation/`,
never directly in generated output.

## Human-maintained processing rules

Every CLI build reads `curation/manual_rules.json`. Use `--manual-rules PATH`
to choose another file. Its `_help` fields explain the editable settings.

- `selection`: source-order rollback threshold and Japanese-style detection parameters.
- `timing` and `alignment`: overrides for the corresponding dataclasses in
  `src/subtitle_dataset/config.py`; `{}` uses their defaults. These parameters
  are passed to the actual algorithms, not just stored as metadata.
- `speaker_overrides`: inventory-maintenance path for reviewed speaker JSONL, relative to the rules file; episode processing uses `--speaker_overrides`.
- `speaker_labels`: inventory-maintenance path for editable labels, relative to the rules file; episode processing uses `--speaker_labels`.
- `characters`: path to the character catalog, relative to the rules file. Every
  build and `collect-speakers` run refreshes `episodes` from all mapped source
  markers (including songs, standalone headers, and named sound annotations)
  and line-specific overrides. These are positive presence clues, not a rule
  that other characters cannot speak in that episode. Other authored character
  fields are preserved. Do not edit the automatic `episodes` lists.
- `entry_registry`: directory of permanent public UUID bindings, relative to the rules file.
- `episodes`: per-episode, per-track manual run choices.

Explicit `正文` sections are used when present. Otherwise the automatic choice
is the run with the most candidate cues, with time span breaking ties. The
catalog lists the 135 current reference episodes without main-section markers,
including the 52 with multiple runs. It is an inventory of the current source
files, not a list of reviewed corrections.

For source-file mistakes, a track rule may include
`"section_overrides": {"71": "main"}`. Keys are physical ASS source lines;
the specified section starts there and lasts until the next section divider
or override. Such rules require the exact `source_sha256`. Missing boundaries
or changed source files fail rather than applying the rule to different data.
Current reviewed exceptions are episode 104 line 67 (正文 in Effect), episode
133 line 71 (missing 正文), and episode 167 line 192 (正文 mislabeled info).

For example, find `episodes["0266"]["zh-fansub"]` and edit only its selection:

```json
"selection": {"runs": [2]}
```

`null` chooses automatically; `[2]` explicitly chooses run 2; `[1, 3]` keeps
both runs. Run numbers start at 1 in source order. The accompanying
`automatic_run` and `available_runs` are informational: changing their selected
appearance does not select a run. Their cue counts, ASS source-line ranges,
and millisecond intervals help identify the correct block.

Manual run choices require the source SHA-256. If source bytes change, or the
chosen run no longer matches its catalog boundaries, the build fails and asks
for review. A normal build does not rewrite this human-maintained file. After
source/selection-parameter changes, use the newly generated track artifact's
`selection.runs` to review and update the catalog, omitting its `selected` field.

Effective per-episode rules participate in build fingerprints; timing/alignment
settings also participate in alignment fingerprints. Editing another episode's
choice or a descriptive note does not invalidate this episode's cache. Selection
is computed once per target and reused by the alignment stage.

## Generic records and stages

`subtitle_dataset/models.py` defines frozen `Label`, `Line`, `Cue`, `Track`,
and `Alignment`. Both SRT and ASS use the same `Cue`:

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
  "source": {"source_index": "5"}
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
3. `timing.py`: run ALASS on temporary SRT intervals, synchronizing the target
   to the reference. Return comparison copies; retain original tracks.
   `alignment.py`: choose cue groups using synchronized intervals and dynamic programming.
4. `speakers.py`: standoff decisions and conservative speech units.
5. `export.py`: join track text, decisions, and alignment links for the website.
6. `cli.py`: build/cache orchestration and reference indexes.

`TrackSpec` separates language, role, format, and convention. The default CLI
loads Japanese CC and Chinese fansubs using the existing corpus mapping.
The core `build_episode(episode, reference, targets, overrides)` API supports multiple target
languages: each aligns independently to the same reference. Adding another
language to corpus discovery/CLI configuration remains a separate small task.

## IDs

- Public frontend entries have a UUID v4 in `uuid`. The existing `id` remains
  an internal source-line reference. Bookmarks, annotations, and permanent URLs
  should use `uuid`; translations and normalized artifacts still use source IDs
  to trace evidence within a build.
- Japanese cue IDs use the SRT's original numeric source index, not the number
  of cues parsed so far.
- Line IDs use their first physical row inside the cue. Wrapped rows keep the
  first row's ID when interpreted as one logical line.
- ASS has no source cue number, so its cue IDs use the physical ASS source line.
  Editing lines earlier in that raw file can change later ASS IDs.
- Alignment IDs are hashes of the cue-ID groups, so unrelated insertions do
  not renumber every later link.
- Source hashes identify the raw input revision. Overrides use current line
  IDs, with unknown/duplicate references rejected.

IDs remain stable when the referenced raw source positions remain stable.
Changing the source cue numbering or rewrapping text can legitimately change
IDs; inspect the build diff and use `expected_text` on curated decisions.

## Persistent public UUIDs

Publication assigns UUIDs once and stores each episode's bindings in
`curation/entry_ids/NNNN.jsonl`. Every registry record contains `uuid`, `line_id`,
and the expected Japanese `text`. Keeping the text allows a readable check that
a source-position ID has not silently started identifying another line.

The registry is authoritative data, not a disposable generated export. Commit
and back it up. A clean rebuild into a new output directory uses the same
registry and reuses the same UUIDs. Changing speakers, translations, or timing
does not change entry UUIDs. Workers build episode artifacts; the parent process
assigns identities under one registry lock, then publishes indexes and manifest.
The lock uses POSIX file locking (macOS/Linux).

If Japanese text changes at an existing ID, or IDs disappear while new IDs
appear, publication stops for reconciliation. Edit the appropriate registry
record's `line_id` and/or expected `text` while preserving `uuid` after confirming
that it is the same entry. Do not generate replacement UUIDs for renamed entries.
An intentional deletion alone retires a record by setting `line_id` to `null`;
its UUID remains reserved. For a combined deletion/addition, explicitly retire
the deleted record before retrying. Repeated dialogue is never merged by text.

Existing published UUIDs cannot silently be regenerated if their registry is
missing. Restore the registry first. If both the registry and all copies of the
published data are deleted, the UUIDs cannot be recovered automatically.

Every normal build publishes per-episode web `lines.jsonl`, UUID references in
`character_index.jsonl` and `speaker_review.jsonl`, and a separate web manifest.
UUID allocation happens only in the publisher. There is no old-format backfill
command; the obsolete UUID migration script has been removed. A clean rebuild
uses the saved UUID registry. Canonical episode files do not contain copies of
the web lines or web-publication metadata.

Verify a newly built dataset and its UUID bindings with:

```bash
python3 scripts/subtitle_dataset.py validate
```

Validation rejects malformed/duplicate UUIDs, registry drift, and mismatched
UUID references in indexes. A registry SHA-256 is recorded in each episode
entry in the web manifest, and public identity changes participate in that
manifest's fingerprint. The web manifest also records its source dataset's
manifest hash, a character-presence snapshot, and hashes of its indexes.

## Speakers and utterances

A track label preserves the original marker and explicit names. A label such
as `新八・神楽` exposes both named speakers. A group such as `２人` is preserved
verbatim; it is not resolved into guessed members. These are source evidence,
not canonical identities. Reviewed mappings come from `curation/speaker_labels.json`.

Collect labels before building the dataset:

```bash
python3 scripts/subtitle_dataset.py collect-speakers
```

This mode reads all discovered Japanese SRT sources, including song and
annotation cues. It requires neither Chinese subtitles nor ALASS nor UUID
registries, and does not change generated episode files.
The resulting file contains one entry per source name (without its outer
parentheses), with occurrence counts and up to two source examples per layout.
Joint markers such as `銀時・月詠` or `銀時･月詠` contribute to the individual
entries `銀時` and `月詠`; neither becomes a canonical name until manually reviewed.
Examples and source tracks retain the complete original marker.

```json
{
  "schema_version": 1,
  "labels": [
    {
      "label": "お妙",
      "type": null,
      "speakers": [],
      "occurrences": {"inline": 1, "standalone": 0},
      "examples": []
    }
  ]
}
```

Edit only `type` and `speakers`. `null` means unreviewed. A reviewed `speaker`
requires one or more distinct canonical names, for example `"speakers": ["志村妙"]`.
Map `妙` and `お妙` to the same canonical name to merge those aliases.
An `annotation` may name the characters who produce a sound, for example
`桂の笑い声` with `"speakers": ["桂"]`. This establishes presence, but never
assigns dialogue from an annotation. A `group` may remain empty when its members
are unknown. Both categories count as reviewed. Exact labels with readings,
presentation prefixes, and group names are retained as separate review entries.
Presentation prefixes apply to each member of a joint marker. Unspecified
groups such as `２人` remain single review entries; no members are guessed.
Re-collection refreshes counts/examples, preserves your classifications, and
adds new labels as unreviewed. Labels absent from the current sources remain
in the file with zero counts so earlier review work is not lost.
Collection and builds print active-label totals, reviewed/unreviewed counts,
and the number of unique canonical names mapped in active labels.

After editing, run `python3 scripts/subtitle_dataset.py update --speaker_labels --speaker_overrides` (optionally
`--episode 17`) to apply curation to saved data and regenerate web views.
`export` alone uses saved decisions and does not apply new curation.
Only reviewed names enter
exported `speakers` arrays; missing/unreviewed labels remain unresolved.
Each member of a joint marker resolves independently. Known canonical names
remain in `speakers` even when another member is unresolved. Unknown members
are stored in optional `unresolved_speaker_labels`; reviewed annotations never
become speaker fallbacks. Repeated names are deduplicated. A joint line remains
one entry with one UUID. A speaker list is fully resolved only when it has
canonical names and no unresolved labels; partial lists stay in speaker review.
Line-specific overrides take precedence for dialogue; their values are assigned
labels resolved through the same reviewed dictionary.
A reviewed `annotation` reclassifies inline entries as annotations. For a joint
marker, every component must be reviewed as annotation; mixed or unreviewed
components leave the entry as dialogue. A conflicting line override is rejected
before update writes, because annotations cannot receive speaker assignments.
Classification never transfers to an unlabeled following row.

The classification is saved as a decision with `source: annotation` and empty
`speakers`. Such decisions do not produce utterances or count as unresolved
speech. Export uses these saved decisions for `kind: annotation`, empty speakers
and translations, and `utterance_id: null`. Text, source IDs, timestamps and
UUID bindings stay unchanged, so reclassifying back to a speaker restores the
entry without reallocating its UUID. Source tracks and timing/line-assignment
artifacts remain unchanged; annotations are removed only from the exported
translation references. Remaining dialogue receives the same saved Chinese
text, with `shared_with` and `scope` based on the remaining dialogue members.
If all members become annotations, that assignment has no web translation.
The generated web `characters.json` contains `count` and a sorted `characters`
array. Each record has `name`, confirmed `line_count`, `episode_count`, confirmed
`episodes`, and `marker_episodes`. The last field comes from
`curation/characters.json`, restricted to episodes available in this web build.
A character known only from annotations can therefore have zero confirmed
lines while still appearing in the catalog. A shared line counts once for each
named character; episode counts count distinct confirmed episodes. The web
manifest exposes this path as `exports.character_catalog`.

Each web line contains `speakers` (confirmed canonical members), `speaker_labels`
(effective assigned labels), and `display_speakers` (canonical names followed by
unresolved label fallbacks, deduplicated). Optional `unresolved_speaker_labels`
identifies incomplete assignments. Source tracks preserve the original markers.
An unmarked line has `speaker_labels: []` unless a recognized standalone header
immediately supplies its label within the same cue. That relationship is recorded
as `header_line_id` in the canonical Japanese track. There is no cross-cue inheritance.
An override changes assigned labels; their reviewed mappings determine canonical
members and unresolved fallbacks.

`speaker_index.json` contains a sorted `options` array of
`{text, line_count, episodes}` and a total `count`. Its text options are the
enabled canonical names from `curation/characters.json` (`website: "on"`,
including the default). Unregistered markers and website-off characters never
become perspective options, even though their names remain in dialogue.
`character_index.jsonl` indexes these selectable display identities with UUID
references. Matching uses display names, so an unmapped marker with exactly
the same text as an enabled canonical name is included without declaring the
marker canonical; canonical truth stays in each line's `speakers`.
The frontend uses `speaker_index.json` for its selector, counts and episode
navigation, while `characters.json` remains the canonical character catalog.
A selection counts a line once per display name and UUID. This index stores metadata and file
locations through episode numbers, not duplicate dialogue text.

`speakers.json` contains one decision per nonempty dialogue speech line:

```json
{"line_id":"E0009:ja-cc:0005:L01","speakers":[],"source":"unresolved"}
```

Japanese CC interpretation uses two passes during `build`:

1. Scan all discovered Japanese episodes for inline marker components. Hold only
   unique marker evidence in memory. An enabled reviewed `speaker`/`group` type
   also admits a marker; an enabled `annotation` type blocks it. Every component
   of a joint marker must qualify. With no `--speaker_labels` flag, recognition
   uses automatic inline evidence only; it does not read the curation file.
2. Reparse each requested episode with the resulting candidate set. A recognized
   standalone marker supplies its label to the immediately following unmarked
   dialogue block in the same cue. Another marker, the cue boundary, or a song
   prevents that transfer. Wrapped continuation text stays in the same logical
   line as before. Unknown markers and headers without a following block remain
   annotations. Inline markers retain their direct interpretation.

The first pass uses the same physical marker reader as inventory collection;
there is no second persistent dictionary and the scan never writes label review
files. Discovery includes the entire configured Japanese corpus even when only
one episode is requested. Workers receive a small candidate set rather than a
copy of all raw cues. Character presence refresh reads the saved tracks after
building, so each raw Japanese file is parsed once for the scan and once for
its requested build. Inventory occurrence counts still describe physical layout.

A supplied label is evidence for a candidate speaker marker, not a confirmed
canonical identity. Reviewed canonical mappings and line overrides still govern
`speakers`. Raw header rows remain in `tracks/ja-cc.json` with empty text and a
non-annotation label when consumed; the following logical line records their
ID in optional `header_line_id`. Its own ID, raw text, spoken text and timestamps
are preserved. The header row is omitted from `lines.jsonl` and `reading.json`.
Previously allocated header UUID bindings remain reserved and bound to their
source rows, allowing later reclassification to restore the same UUID. New
hidden headers do not need public UUID allocation. This does not change the
`entry_ids/1` registry format or any existing dialogue UUID.

Consumed headers do not interrupt reading-group adjacency; sound annotations
and songs still do. Alignment inputs depend on dialogue IDs and timestamps,
which this change preserves, so existing timing and line assignments are reused
when the alignment fingerprint matches. The old header rule requires a normal
`build` migration; `update` does not reparse tracks. Reclassifying an attached
header as annotation also requires `build --speaker_labels`; update rejects
that conflict before writes rather than annotating the following spoken text.

Unmarked cues do not inherit a speaker. Reviewed labels use `source: label_registry`;
confirmed overrides use `source: override` and retain the entire review record.
The original label in the track file remains visible even when overridden.
Pure sound-effect cues and empty annotation lines are excluded from speech
decisions. Nonempty text following an unrecognized or reviewed annotation in a
mixed dialogue cue is retained with an unresolved speaker. Unknown or unusual markers still require
future curated classification.

`utterances.json` currently provides **subtitle speech units**, one per logical
spoken line, referencing its complete text span. It deliberately does not
claim to have found complete sentences or speaker turns across cues. Units
have `segmentation: unreviewed`. A future manual/LLM stage can replace these
with reviewed spans while preserving the underlying track IDs and evidence.

Example reviewed override:

```json
{"line_id":"E0009:ja-cc:0005:L01","speakers":["志村妙"],"method":"manual","expected_text":"ケツ毛ごと愛します"}
```

Store it in `curation/speaker_overrides.jsonl`, then run
`update --episode 9 --speaker_labels --speaker_overrides`. A different JSONL
file can be selected with `--speaker_overrides PATH`. Records use `line_id`
and a `speakers` array. `speakers: []` can
explicitly clear an incorrect source label. Unknown lines, duplicate resolved
IDs, non-speech targets, and mismatched `expected_text` values fail validation.
No LLM is called automatically. A future LLM can propose these same records;
its model, prompt version, evidence, and reviewer fields remain in provenance.

## Translation scope and timelines

Every exported row has `kind: dialogue` or `kind: annotation`. Songs remain
excluded. Standalone sound/annotation cues and empty marker rows inside mixed
dialogue cues are exported with cleaned original marker text (including its
parentheses) and the enclosing cue's original timestamps. Annotation rows have
`speakers: []`, `speaker_source: annotation`, `translations: {}` and
`utterance_id: null`. Their source labels are preserved but never identify the
speaker of following dialogue. They do not enter alignment, speaker decisions,
dialogue counts, speaker review, character-line indexes or speaker dropdowns.
Character marker-presence metadata remains available as before. Curated
inline annotations follow the same web rules, but retain their existing line
text and have saved annotation decisions as described above. Their original
alignment evidence remains available in the canonical dataset.

Existing dialogue UUIDs and UUID registry records are preserved. Export adds
UUID bindings only for newly included annotation entries. The update command
accepts registered annotations while still requiring every saved dialogue
binding; it never reallocates a missing published UUID binding.

### Complete UUID-based reading view

`data/views/web/frontend/` is a derived view of the atomic `lines.jsonl` data.
Each episode has `reading.json` with schema `reading/1`, `schema_version: 1`,
`episode`, `lines_sha256`, and a complete ordered `items` list:

```json
{
  "items": [
    {"kind": "dialogue", "members": ["member-uuid-1", "member-uuid-2"]},
    {"kind": "annotation", "members": ["annotation-uuid"]},
    {"kind": "dialogue", "members": ["member-uuid-3"]}
  ]
}
```

Every exported entry UUID occurs exactly once, either in an eligible group or
an individual item. No subtitle text, timestamps, speaker names or new group
UUIDs are duplicated in this view. Consumers resolve the member UUIDs against
`lines.jsonl`. The item kind distinguishes speaker dialogue from annotations;
an eventual UI can center annotations without speaker names or avatars, while
unknown-speaker dialogue remains dialogue. UI styling is not stored here.

Entries sort by `start_ms`; original source order breaks timestamp ties.
Only consecutive entries in both this timeline and original source order can
combine. Consecutive annotations can form one item. Dialogue can combine only
with the same nonempty complete display-speaker set and the same shared
translation assignment for every target language. Member order does not change
that identity set. Canonical and unresolved names use the same text-based
reading rule: raw `桂` can group with canonical `桂`, while `桂・银时` cannot
group with solo `桂`. Unknown lines with no assigned identity, individual
translations and different shared-assignment subsets stay separate. An intervening annotation or omitted song prevents a dialogue
merge. Each member retains its original timestamp and identity in the line data.

`frontend/manifest.json` uses schema `frontend/2` and lists each episode's
`reading` path and `sha256`; paths are relative to the web root
(`data/views/web/`). Counts distinguish all items by kind and items with multiple
members. Each reading file binds to its `lines.jsonl` checksum. The parent web
manifest references this manifest under `exports.frontend`. Validation checks
complete, unique membership, chronology, safe grouping and freshness.

Export and update regenerate the reading view. Later speaker review can split
or combine items without changing original line UUIDs. Consumers should still
split an item when filtering or reordering removes its consecutive members.
The current reader has not been changed to consume this view. This replaces
the sparse group-only format; export removes stale generated JSON files under
`frontend/episodes/`, including the previous `groups.json` files.

The canonical alignment artifact contains references only, including unmatched
reference cues and unmatched target events. Unmatched target events retain
their own source timeline; v3 does not invent Japanese times for them.

The frontend export uses reference cue times for every Japanese speech line.
When a cue contains several speakers, each line retains that enclosing cue's
interval; the pipeline does not fabricate more precise per-speaker timestamps.
Each alignment link stores `line_assignments`: groups of Japanese line IDs
(`reference`), Chinese cue IDs (`target`), and a `method`. Unmatched links have
an empty list. Assignments cover every nonempty reference line exactly once and every target
cue at least once. A Chinese cue can be referenced by multiple assignments
when their target lists overlap; each list contains distinct cue IDs. They reference existing content without splitting
Chinese text or duplicating raw subtitles.

One Japanese line receives the component's Chinese cues (`direct`). Multiple
reference cues can be separated into connected components using positive
overlap with corrected target times; independent assignments then use `timing`.
Equal counts of lines and sequential cues can be paired by order (`ordered`)
only when every line has one resolved canonical speaker and there are at least
two different speakers. Same-speaker, unresolved, or multi-speaker identities
retain shared assignments unless independent timestamp overlap separates them.
Small overlaps up to `alignment.ordered_overlap_tolerance_ms` (default 250 ms)
are allowed; starts must still increase. Set the tolerance to 0 for strict
nonoverlap. Equal start times or larger overlaps retain shared assignments. This is a deterministic heuristic, not semantic verification.
Ambiguous components retain the whole translation (`shared`), including cases
where one Chinese cue covers several Japanese lines. Japanese lines inside one
cue have no independent timestamps, so those times are never invented.

Translation objects retain their existing fields. `scope: line` means the target
cues are assigned to that line alone, with `shared_with: []`.
`scope: alignment_group` means a shared translation; `shared_with` lists the
other lines in the assignment. `cue_ids` lists only the Chinese cues in that
assignment, while `alignment_id` refers to its enclosing cue-group link.
The existing `confidence` remains the parent group's timing agreement score,
not confidence in the finer assignment or its meaning. The exporter only renders
saved assignments; manually corrected translations additionally have `method: manual`.
Existing episodes with saved line assignments can be refreshed using `update`;
raw interpretation or cue-selection changes still require `build`.

### Incremental translation corrections

`curation/translation_overrides.json` stores explicit Japanese entry UUID to
Chinese cue assignments. Add corrections as you encounter them; a complete
review is unnecessary:

```json
{
  "schema_version": 1,
  "overrides": [
    {
      "uuid": "c8941c89-565c-45ba-98e6-4a434429b665",
      "ch_cue_ids": ["E0016:zh-fansub:000289"]
    }
  ]
}
```

`build --manual_timing on` applies this file by default. `--manual_timing off`
ignores it and restores automatic matching on the next build. The path can be
changed with `translation_overrides` in `manual_rules.json` (relative to that
file). A missing file means no corrections. UUIDs must already exist in the
entry registry; on a fresh corpus, build once with manual timing off first.
Despite the option name, these rules change associations, not calibrated times.
Keep the same speaker and Chinese review options when rebuilding an episode:

```sh
python3 scripts/subtitle_dataset.py build --episode 16 --ch_annotation_labels curation/ch_annotation_labels_gpt.json
```

An empty `ch_cue_ids: []` explicitly leaves that Japanese entry untranslated.
For example:

```json
{"uuid":"602e838f-d1e8-4fa7-a4fc-ca07e26fbcb7","ch_cue_ids":[]}
```

This removes only that line's translation; other lines keep their assignments.
Omitting the UUID from the file preserves automatic matching instead. `[""]`
is invalid because an empty string is not a cue ID. For empty lists, the loader
gets the episode from the UUID registry; the UUID must already be registered.
The saved manual rule remains auditable even if the line was already unmatched.
Cleared lines keep their text, speaker, UUID, and timestamps, export with
`translations: {}`, and remain separate reading entries. A later update/export
preserves the saved clearing; removing the rule or building with manual timing
off restores automatic matching.

Targets must be selected Chinese dialogue cues in the same episode. A Chinese
parenthetical caption classified as annotation must first be reviewed as `text`
in the Chinese label file if it should serve as a translation. Unknown UUIDs,
duplicate rules, changed Japanese text, and filtered target cues are rejected.

Manual assignments replace only the specified Japanese line's old translation.
Other Japanese lines retain their complete automatic assignments, including any
Chinese cues also referenced by the correction. To move B elsewhere, add an
explicit override for B; assigning a cue to A never silently removes it from B.
Identical complete target lists normalize into one shared assignment, whether
its members are automatic, manual, or both. Partially overlapping lists are
allowed and remain separate. Chinese cue objects are still stored once in their
track and belong to one parent alignment group. Source Japanese entries and
speaker grouping rules are unchanged.

Affected canonical alignment groups are reconnected, with `manual_overrides`
recording the resolved UUID, source text, and Chinese IDs. Their assignments
have `method: manual` when an explicit correction helped form the assignment;
only explicitly overridden lines receive `method: manual` in web translations.
Unmatched leftovers have an empty `reference` or `target`
side and remain explicit evidence. A regrouped link has `cost: null` because it
was not chosen by the automatic DP scorer. Its `confidence` remains a timing
agreement score, not a probability that the manual decision is correct.

The rules are snapshotted in episode inputs. `export` reads saved corrections
without rereading curation, and `update` preserves them. An update that would
reclassify a manually translated line as annotation is rejected before writes;
remove that correction and rebuild first. Builds that only change
translation rules restore automatic matching from saved calibrated times before
applying the current rules, so stale sharing cannot accumulate and ALASS need
not run again. Source or timing/alignment parameter changes still use the normal
build path. UUIDs and original cue intervals are preserved.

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

## Assigned speaker labels and website selection

`curation/speaker_overrides.jsonl` keeps its existing `speakers` input field,
but its values now mean assigned labels. Both `桂` and `桂(かつら)` are allowed;
canonical identities come exclusively from reviewed mappings in
`speaker_labels.json`. An unmapped spelling is never assumed to be canonical.

Build/update prepare one label dictionary, including labels referenced only in
overrides. Missing labels enter the inventory with `type: null`, `speakers: []`.
`occurrences.override` records distinct override lines using that label; inline
and standalone counts continue to describe raw subtitle layout. Counts are
recomputed rather than accumulated. Existing reviews are preserved. The parent
command saves this inventory once after validation, not from episode workers.
`collect-speakers` also includes the configured override file.

Decisions and web lines store effective `speaker_labels` (override labels when
present, otherwise source labels) and resolved canonical `speakers`. Raw tracks
preserve original markers. An empty override clears the assigned identity.
Character episode collection uses the same canonical lookup for override labels.
Update logs include effective-label and translation-assignment changes.

Each entry in `curation/characters.json` accepts `website: "on"` or `"off"`;
new entries and missing values default to `"on"`. Character refresh preserves this manual flag.
Off removes the character from exported `characters.json` and
`character_index.jsonl`. Episode lines, reading context, source-label search and
review data stay complete. This is a selection setting, not a content-removal
rule. Website changes require only `export`; invalid values fail before web
files are written. No frontend code needs to interpret the flag.

## Canonical-first display and partial speaker resolution

For `speaker_labels: ["桂", "银时"]`, where only 桂 is reviewed, decisions
retain `speakers: ["桂"]` and `unresolved_speaker_labels: ["银时"]`. Web export
adds `display_speakers: ["桂", "银时"]`. Later reviewing 银时 changes the
canonical/display names without changing the source UUID. Annotations always
have no display speakers. Complete-resolution counts and speaker review include
partial assignments as unresolved; known members remain available in the
canonical character catalog and per-character episode evidence.

Reading grouping uses the entire display set, adjacency in source and time
order, and the same shared translation. It does not declare unresolved labels
canonical. The stricter equal-count timing fallback continues to require fully
resolved canonical identities, so a partially resolved joint line cannot be
mistaken for one confirmed speaker.

The frontend retains display identities even when a canonical name is excluded
from website selection: the context still shows its name. Website visibility
is checked separately when choosing focused speakers. Episode bars omit zero
counts. Unresolved marker fallbacks remain available for dialogue display and
grouping, but only enabled canonical registry names are selectable perspectives.

Run `update --all` once after this change to refresh decisions and assignments
on saved calibration and republish the web view. `export` alone does not apply
new speaker-resolution semantics to previously saved decisions.
