# WhoSaysWhat
一个银魂（划掉）高桂台词播放器。支持上传动画角色，拖出浮窗等等。

A per-character subtitle reader for *Gintama*. Japanese closed captions (CC)
name the speaker of most lines. This project uses those names to attribute
every line to a character and pairs each line with its Chinese fansub
translation. A static website then lets you read by character, collect lines
and stage them with avatars.

The repository has two halves joined by generated JSON files:

```
data/raw/ ──► src/subtitle_dataset (Python) ──► data/dataset_v3/   saved processing results
                                            └─► data/views/web/    generated website data ──► app/ (Vite + TS)
curation/  (human review: speaker labels, overrides, UUID registry, manual rules)
```

## Repository layout

| Path | What it is |
| --- | --- |
| `src/subtitle_dataset/` | Python pipeline: parse → interpret → select → synchronize (ALASS) → align → speakers → export |
| `scripts/subtitle_dataset.py` | CLI entry point for the pipeline |
| `corpus_config.json` | Maps raw file names to overall episode numbers |
| `curation/` | Human-maintained inputs: `manual_rules.json`, `speaker_labels.json`, `speaker_overrides.jsonl`, `ch_annotation_labels.json`, `translation_overrides.json`, `characters.json`, and the persistent UUID registry `entry_ids/` |
| `data/raw/` | Source subtitles (not committed): `gintama_cc/` (Japanese SRT, see `scripts/download_jimaku_cc.py`), `gintama_subt/` (Chinese ASS) |
| `data/dataset_v3/` | Saved per-episode tracks, alignments and speaker decisions (not committed) |
| `data/views/web/` | Generated website data (committed; the site deploys from it) |
| `app/` | Frontend: reader (`index.html`) and avatar import lab (`avatar-preview.html`) |
| `untitled-pixi-live2d-engine/` | Git submodule: Pixi renderer and importers for Live2D, layered PNGTuber and image models |
| `tests/` | Python unit tests, engine/browser checks, avatar Playwright tests |
| `doc/` | Design notes (see [Documentation](#documentation)) |

## Data pipeline

Requirements: Python 3.10+ (tested on 3.14; standard library only) and
[`alass-cli`](https://github.com/kaegi/alass) on `PATH` (`brew install alass`).

```sh
python3 scripts/subtitle_dataset.py collect-speakers      # refresh curation/speaker_labels.json from the CC files
python3 scripts/subtitle_dataset.py build --episode 17    # or: build --all --jobs 4
python3 scripts/subtitle_dataset.py update --all          # re-apply speaker curation; no re-parse or re-sync
python3 scripts/subtitle_dataset.py export                # regenerate web views from saved results
python3 scripts/subtitle_dataset.py validate              # read-only consistency check
```

The build stages for one episode, by module:

1. `corpus.py` finds the Japanese and Chinese files for each overall episode number.
2. `parsers.py` reads SRT/ASS into immutable `Cue`/`Line` records (`models.py`) without interpreting them.
3. `conventions.py` applies corpus conventions: CC speaker markers, and fansub sections, styles and parenthesised notes. It also selects which Chinese cues are dialogue.
4. `timing.py` moves the Chinese cues onto the Japanese clock with ALASS.
5. `alignment.py` matches cue groups with dynamic programming, then assigns translations to individual lines.
6. `speakers.py` resolves CC labels to canonical character names via `curation/speaker_labels.json`, plus per-line overrides.
7. `translation_overrides.py` applies manual line → Chinese cue corrections, keyed by public UUID.
8. `export.py` writes web rows and indexes. `identities.py` gives each row a stable UUID through the registry in `curation/entry_ids/`.

Outputs are fingerprinted. Unchanged episodes and alignments are reused, so
`--force` is needed only to ignore those caches. The fingerprint includes a hash
of the pipeline's `.py` files, so any source edit (even to a comment)
invalidates the per-episode cache. Edits to `timing.py`, `alignment.py` or
`config.py` also re-run ALASS. The full command reference and file schemas are
in [doc/SCHEMA_V3.md](doc/SCHEMA_V3.md).

## Website

Requirements: Node 22. The submodule must be initialized.

```sh
git submodule update --init --recursive
npm ci
npm run setup:avatar     # fetch the Live2D Cubism core into the submodule (once)
npm run build:engine     # build the submodule; repeat after engine edits
npm run dev              # serves app/ and data/views/web/ at /data/
npm run build            # dist/ including a copy of data/views/web/
```

Pushing to `main` deploys `dist/` to GitHub Pages
(`.github/workflows/deploy-pages.yml`). Reader state (collections, notes,
avatar choices) lives only in the browser: `localStorage` for collections and
IndexedDB for imported models.

Frontend entry points: `app/src/main.ts` (UI), `data.ts` (loading
`data/views/web`), `store.ts` (local data and validation), `reading.ts`
(reading units and context folding), `avatar/` (model library and Pixi scene),
`avatar-ui/` (pickers and stage) and `floating/` (Picture-in-Picture avatar).
See [app/README.md](app/README.md) and
[doc/FRONTEND_UI_MAP.md](doc/FRONTEND_UI_MAP.md).

## Tests

```sh
PYTHONPATH=src python3 -m unittest discover -s tests -p 'test_*.py'   # pipeline (some tests need data/raw and alass)
npm run typecheck
npm run test:frontend     # Playwright, reader
npm run test:avatar       # Playwright, avatar module
```

## Documentation

| Document | Status |
| --- | --- |
| [doc/SCHEMA_V3.md](doc/SCHEMA_V3.md) | Current pipeline commands and artifact schemas |
| [doc/AVATARS.md](doc/AVATARS.md), [doc/AVATAR_ADAPTERS.md](doc/AVATAR_ADAPTERS.md), [doc/FLOATING.md](doc/FLOATING.md) | Current avatar design |
| [doc/FRONTEND_UI_MAP.md](doc/FRONTEND_UI_MAP.md) | Current UI-to-code map (Chinese) |
| [doc/PNGTUBER.md](doc/PNGTUBER.md), [doc/PNGTUBER_PYODIDE.md](doc/PNGTUBER_PYODIDE.md) | Partly historical: some commands refer to the former `live2d-widget` submodule |
| [doc/REFACTOR_PLAN.md](doc/REFACTOR_PLAN.md), [doc/SUBTITLE_DATASET_PROGRESS.md](doc/SUBTITLE_DATASET_PROGRESS.md) | Historical records of earlier dataset versions |
