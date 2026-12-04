# Frontend iteration — 2026-12-01

## Scope and precedence

Implemented from the supplied `gintama-handoff.zip` specification and screenshots,
with the user's chat instructions taking priority. The prototype was inspected as
a behavioral reference, not copied. The data proposal in the archive is background
advice; it did not authorize changes to the Python pipeline or identity registry.

The checkout is now `/Users/firebolt/WhoSaysWhat` (the old `vssubtitle` path no
longer exists). Existing unrelated `data/dataset_v3/.DS_Store` changes were left alone.

## What changed

- Replaced the initial explorer with reading and collection-editing pages, a
  sticky reader header, catalog character controls, episode/line progress, ruby,
  display toggles, search, selection with range selection, and batch actions.
- Added per-collection notes, emotions, inheritance, custom dialogue, off-stage
  collections, local persistence, undo, reorder, JSON backup/import, and share links.
- Added a standalone floating Live2D companion, emotion controls, and a separate
  expandable tool list below its own toolbar. Stage characters can be summoned
  too. The temporary model is explicitly labeled Shizuku, not a Gintama asset.
- Reserved `src/widget-contract.ts` for later website–floating-widget integration.
  The floating widget currently does not navigate the reader, play off-stage
  collections, or change website annotations. Internal iframe messages only
  drive the local model renderer and do not implement that future integration.

## Changes outside app/ — review these three files

| File | Change and reason |
| --- | --- |
| `vite.config.ts` | Adds the plugin implemented in `app/site-data.ts`, serving `data/views/web/` read-only under `/data/` in development. The old dev server did not expose those files. Production keeps the existing data-copy step. |
| `package.json` | Adds `@types/node` for the Vite plugin, `@playwright/test` for repeatable browser checks, and `test:frontend`. These are development dependencies. |
| `package-lock.json` | npm's lockfile updates for those dependencies. |

No source edits were made to `data/`, `curation/`, `reports/`, Python code,
pipeline scripts, the Live2D submodule, or the GitHub deployment workflow.
Build/dev commands run the existing Live2D preparation script and regenerate
ignored `dist/` output. The browser test runner stores ignored artifacts inside
`app/.test-results/`. Reference screenshots and exploratory browser artifacts were
extracted to `/private/tmp/gintama-review.SWbRx8/`, outside the repository.
Dependency installation also updated ignored `node_modules/` and normal npm
caches. An exploratory Playwright install lives in that temporary review folder;
the committed test setup uses the root development dependency instead.

## Data adapter decisions

The website reads only `data/views/web/`. Its format is usable, so no additional
generated data view was needed. `src/data.ts` adapts each episode in memory:

1. `uuid` becomes the public line ID for collections and annotations. The old
   `id` remains a source reference; no IDs are reassigned.
2. Character controls and off-stage collections come exclusively from the four
   entries of `characters.json`, including zero-line characters. Canonical names
   currently act as character IDs because that catalog does not export separate
   IDs. Dirty `speaker_labels` never create extra character choices or inferred
   assignments. Unknown speakers appear as `未标注` in search and original editing.
3. The compact `character_index.jsonl` supplies exact per-character episode-bar
   counts and UUID → episode fetch hints. Dirty `speaker_index.json` is not used.
4. Translation visibility follows the saved `scope`. A `line` translation is
   displayed on its own row even when other rows have the same parent alignment
   ID. An `alignment_group` translation groups only the source line IDs listed
   in that shared assignment (`id` plus `shared_with`), together with its parent
   alignment ID. The reading page and stage show genuinely shared text once,
   under its last currently displayed member. A label explains shared text.
   The editor exposes each referenced row's source translation for inspection.
5. Gaps over 20 seconds between source speech rows create tentative sections,
   labeled `自动分段`. They are navigation aids, not reviewed scene boundaries.

## Deliberate differences from the sample prototype

- The live view contains **328 source episodes**, not a verified mapping to the
  anime's 367 episodes. The UI uses source numbering and Netflix identifiers.
  No mapping, episode titles, or manual scene titles were invented.
- The source view has speech rows only, so sound/song rows cannot be displayed
  yet. The frontend does not read normalized raw tracks to fabricate them.
- Episodes are loaded and navigated individually using the bar, dropdown and
  previous/next buttons, rather than rendering all 328 episodes in one enormous
  scrolling page. The current episode therefore changes by navigation. Line-bar
  visibility still follows scrolling inside a collection.
- The original editor works one episode at a time and includes unresolved lines.
  Original reading filters to the selected catalog characters; search can reveal
  an unresolved result without adding a fake character to the catalog.
- The sample episode-9 characters, guesses, emotions, example collection and
  notes were not seeded into the real dataset. With the current four-character
  catalog, the initial main character is 桂, the most represented entry, and the
  initial episode is its first recorded appearance.
- Import/export/share are implemented, beyond the prototype's placeholder UI.

## Runtime and storage tradeoffs

Startup fetches the manifest, four-character catalog, a roughly 304 KiB character
index, and one episode. Episodes are fetched once per tab and retained in memory.
Global search loads episodes lazily with three concurrent requests and stops
starting new requests when the query changes or the dialog closes. A full-corpus
search can eventually fetch the whole speech export and use substantial memory;
selected-character search skips episodes without that character's indexed lines.
A dedicated search index/worker can be added later without changing the UI model.

The `whosayswhat.reader.v1` localStorage record stores collection UUID lists,
custom text, notes, emotions, display settings and UUID → episode hints. It does
not store original subtitle text. Hints let shared/backup collections resolve
lines from episodes that have not yet been visited. Shared original UUIDs carry
no subtitle text; custom lines carry their text. Missing references are visible,
not silently replaced. Browser HTTP caching is separate from reader storage.

TypeScript describes the reader records; import validation checks external
backups at runtime. Imported text is rendered through text nodes/inputs. Bad or
unreadable saved data is not automatically overwritten. Storage errors show a
backup prompt instead of claiming a successful save.

Live2D is lazy: no sample textures load until a model is summoned. The adapter
reuses the existing vendored Cubism 2 runtime in isolated iframes, preventing two
models from sharing global WebGL state. Removing an iframe releases its runtime.
The sample model is fetched from a pinned CDN revision and needs network access;
failed/slow loads show status text. Current stage rerenders recreate summoned
renderers; retaining renderers across dialogue changes is a later performance
improvement. No new model binaries are committed.

Model source: [Shizuku sample](https://github.com/guansss/pixi-live2d-display/tree/31317b37d5e22955a44d5b11f37f421e94a11269/test/assets/shizuku).
Model artwork/runtime rights remain with their respective authors; existing
vendor notices and licenses are preserved. Replace this temporary model with
your selected assets and per-model expression mapping later.
All four catalog characters currently reuse this one sample model; they are
distinct reader characters, not four different model assets.

## How to read the code

Start at `src/main.ts` → `ReaderApp.init()`:

1. `Archive.init()` reads metadata and the canonical character index.
2. `loadData()` restores browser data or creates the original plus four pools.
3. `refresh()` loads the current episode or resolves saved UUID references.
4. `render()` chooses reading/editor, then text/stage rendering.
5. User actions update `ReaderData`; `persist()` saves it. A toast keeps a small
   pre-action snapshot for undo. Original text always stays in `Archive` memory.

Example: selecting a 桂 line and adding it to a new collection stores that line's
UUID in `collection.lines`, plus its episode in `locations`. Setting `sad` writes
`collection.emotions[uuid]`. Without that key, `emotionFor()` consults the original
collection; the explicit value `none` blocks inheritance. Notes use the same
pattern, where an explicit empty string hides an inherited note.

`dom.ts` handles safe text/ruby rendering; `overlay.ts` handles menus, modal focus,
outside-click consumption and toast timers; `store.ts` handles local data rules;
`companion.ts` handles only the model renderer. The main coordinating class keeps
UI behavior explicit without adding a frontend framework.

## Verification

Dataset view update — 2026-12-03: `lines.jsonl` now distinguishes dialogue and
annotation entries using `kind`; the archive adapter preserves that field.
Annotations carry no canonical speakers or translations and do not enter the
character-dialogue index. A complete UUID-based reading view is available in
`data/views/web/frontend/episodes/XXXX/reading.json` (indexed by the frontend/2
manifest). It contains every entry once, grouped where eligible or individually,
in timestamp order with source order breaking ties. The old sparse group files
are removed. The current reader has not yet been switched to consume this view or to offer an annotation display control. Original
dialogue identities and saved collections remain valid.

Translation visibility update — 2026-12-03: the data adapter now respects
`scope: line` and identifies shared translations by their actual member line
IDs. Sharing an alignment ID alone no longer hides a translation. Added browser
regressions for episode 17's 桂/高杉 opening in reading and stage modes, and for
separate shared assignments under one parent alignment. Dataset files and Python
generation code are unchanged by this frontend update.

Run `npm run typecheck`, `npm run build`, and `npm run test:frontend` from the
repository root. The browser tests use installed Google Chrome locally; on CI,
install Playwright Chromium with `npx playwright install --with-deps chromium`.
Tests cover the live web data, selection/undo, inheritance, custom row lifecycle,
catalog restrictions, responsive layout, search, backup/share round trips, pool
membership, reorder/sort, touch long-press/drag/swipe, and import rejection. The Live2D model was additionally
loaded in headless Chrome and its visible rendering inspected; network-dependent
model loading is deliberately outside the deterministic suite.

Verified this iteration: 14 automated tests passed; type checking and production
build passed. The built app was opened under `/WhoSaysWhat/` in Chrome to verify
GitHub project-path assets/data, the floating model and emotion controls, the
separate tool appendix, and a 390 px layout. No browser page errors were reported.

This is not a claim that every sample-specific acceptance item is unchanged:
the episode mapping, full-series scrolling, missing sound data and unseeded
episode-9 fixtures are explicitly listed above for review.
