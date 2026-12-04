# Subtitle dataset schema v3

## Stage commands

Use `python3 scripts/subtitle_dataset.py COMMAND` (or add `--help` to a command):

| Command | Input | Result |
| --- | --- | --- |
| `build --episode 17` / `build --all` | Raw subtitles and optional speaker curation | Save processed episodes, then export web data |
| `update [--episode 17]` | Saved tracks and optional speaker curation | Rewrite speaker decisions, utterances and episode metadata, then export; preserve tracks and alignments |
| `export` | Saved dataset, UUID registry and character catalog | Regenerate all web files; preserve processed artifacts and UUID bindings |
| `collect-speakers` | Japanese subtitle sources | Refresh editable label inventory and character presence |
| `validate` | Saved dataset, web files and UUID registry | Verify consistency without changing data |

`update` currently applies speaker curation; it does not rerun parsing, timing
or alignment. Without `--episode`, it updates all saved episodes. `--episode`
and `--all` select scope for `build`/`update`; `--jobs` belongs only to `build`.
Export never applies unapplied edits in speaker labels or overrides. Run `update`
first to incorporate those corrections. The character catalog is read as-is.

Speaker curation is opt-in for both `build` and `update`:

| Option | Omitted | Present without a path | Present with a path |
| --- | --- | --- | --- |
| `--speaker_overrides [PATH]` | No line overrides | Repository `curation/speaker_overrides.jsonl` | Use that JSONL file |
| `--speaker_labels [PATH]` | No label mappings/classifications | Repository `curation/speaker_labels.json` | Use that JSON file |

The options are independent. Omitted inputs are not read, even if configured in
`manual_rules.json`. Explicit relative paths are relative to the working
directory; bare flags use the repository defaults. Missing explicitly enabled
files fail instead of silently disabling curation. With neither flag, `update`
recomputes decisions without either speaker input, clearing prior generated
assignments and curated annotation classifications. Input files and UUIDs are
preserved. Selection/timing/alignment rules and identity/catalog storage paths
remain controlled by `--manual-rules`; these speaker flags do not disable them.
The `speaker_overrides` and `speaker_labels` paths in `manual_rules.json` still
serve `collect-speakers`, which maintains the inventory rather than processing
episodes. `export` and `validate` use saved results and accept neither flag.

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
dataset directory; `update --all` is equivalent. It applies only the explicitly
enabled label mappings and line overrides, updates speech units and speaker counts, then
refreshes character presence and all website views and indexes. It does not read
raw subtitles, discover source files, call ALASS, or redo cue selection/alignment.
Missing or modified saved artifacts are rejected before any episode is updated;
run a normal build to repair them. Invalid selected overrides also fail before
episode writes. `collect-speakers` is a separate command.

Tracks and alignment files retain their bytes and original build fingerprints.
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
  speaker_index.json               # unified text options from canonical and source names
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
For joint markers, every member must have a reviewed nonempty canonical mapping
before the line receives its complete speaker list. Repeated canonical names
are deduplicated. A joint line remains one exported entry with one UUID; the
character index contains one reference to that same entry per canonical speaker.
Line-specific overrides take precedence for dialogue and must use canonical names too.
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

Each web line contains both `speakers` (confirmed canonical names) and
`speaker_labels` (original source names split from its own inline marker).
An unmarked line has `speaker_labels: []` unless a recognized standalone header
immediately supplies its label within the same cue. That relationship is recorded
as `header_line_id` in the canonical Japanese track. There is no cross-cue inheritance. Overrides only
change canonical assignments; the original labels remain available.

`speaker_index.json` contains a sorted `options` array of
`{text, line_count, episodes}` and a total `count`. Its text options are the
union of canonical names and original source labels. A selection matches a
line if its text occurs in either array. A match counts once per UUID even
when both arrays contain the same text. This index stores metadata and file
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
with the same single resolved speaker and the same shared translation
assignment for every target language. Different, unresolved or multiple
speakers, individual translations and different shared-assignment subsets do
not combine. An intervening annotation or omitted song prevents a dialogue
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
an empty list. Assignments cover every nonempty reference line and every target
cue in the link exactly once. They reference existing content without splitting
Chinese text or duplicating raw subtitles.

One Japanese line receives the component's Chinese cues (`direct`). Multiple
reference cues can be separated into connected components using positive
overlap with corrected target times; independent assignments then use `timing`.
Equal counts of lines and sequential, nonoverlapping cues can be paired by
order (`ordered`). This is a deterministic heuristic, not semantic verification.
Ambiguous components retain the whole translation (`shared`), including cases
where one Chinese cue covers several Japanese lines. Japanese lines inside one
cue have no independent timestamps, so those times are never invented.

Translation objects retain their existing fields. `scope: line` means the target
cues are assigned to that line alone, with `shared_with: []`.
`scope: alignment_group` means a shared translation; `shared_with` lists the
other lines in the assignment. `cue_ids` lists only the Chinese cues in that
assignment, while `alignment_id` refers to its enclosing cue-group link.
The existing `confidence` remains the parent group's timing agreement score,
not confidence in the finer assignment or its meaning. No new JSONL fields or
extra dataset files are required. The exporter only renders saved assignments.
Existing episodes require a normal rebuild before running `update`.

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
