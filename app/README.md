# WhoSaysWhat frontend

A static subtitle explorer built with Vite and TypeScript. The avatar module
uses one Pixi scene for up to two Live2D, PNGTuber or image avatars. Its standalone
preview is `/avatar-preview.html`. The reader and avatar preview are separate
page entries in the same Vite application.

The reader now supports character perspectives, text/stage modes, local
collections, notes and character-owned avatar models with source-state selection. See
[IMPLEMENTATION_NOTES.md](IMPLEMENTATION_NOTES.md) for the handoff decisions,
changed files, data limitations, verification and an execution-flow code guide.

Reading uses `data/views/web/frontend/` together with atomic `lines.jsonl` data.
Japanese groups appear as one dialogue step with the shared translation once.
Other dialogue remains available through hover previews or click/tap context
folds. Dataset annotations are centered and read-only; in stage mode they appear
above the following dialogue. The stage includes every dialogue group.

## Local development

```sh
git submodule update --init --recursive
npm ci
npm run setup:avatar
npm run build:engine
npm run dev
```

See [the avatar guide](../doc/AVATARS.md) for the frontend API, model import,
storage, file layout, tests and fork deployment order. After engine source edits,
rebuild the engine before previewing the website.

`npm run build:avatar` builds both pages without copying subtitle exports.
`npm run build` additionally copies `data/views/web/` into `dist/data/`.
The Vite `siteData()` plugin serves those same generated views at `/data/`
during development. Generate the web views before opening the reader.

TypeScript stays pinned to 5.9.3 because the avatar engine's declaration
generator uses its compiler API. `DOM.Iterable` is enabled for the reader's
DOM iteration. Both frontend and standalone avatar test commands are retained. The reader uses
the same Pixi scene for images, PNGTuber and Live2D; see the avatar guide for
collection defaults, inheritance, model upload, deletion and cached thumbnails.

The subtitle UI lives in `app/src/main.ts`, with its dataset types in
`app/src/types.ts`. `npm run typecheck` checks the application without building.

```bash
npm run typecheck
npm run test:frontend
npm run build
```

Browser tests use installed Google Chrome locally. All reader edits stay in this
browser; use **我的台词集 → 导出全部** for a backup. Drag a character out of its
portrait area to open an independent floating avatar in a supporting desktop
browser. Its native × closes it and restores the reader presentation. See
[the floating-avatar guide](../doc/FLOATING.md).

The UI coordinator lives in `app/src/main.ts`, dataset loading in `data.ts`,
browser data rules in `store.ts`, and record types in `types.ts` (all under
`app/src/`). Run `npm run typecheck` to check types without building.
Exported entries provide a persistent `uuid` for collections and user
annotations; `id` is the internal source-line reference. UUIDs are maintained in
`curation/entry_ids/`, outside disposable build outputs.
`npm run build` checks types before producing the static site, so the GitHub
Pages workflow checks them too. The data-copy script stays plain Node.js.

The development server reads the source UI from `app/`. A production build also
copies the generated `data/views/web/` directory into `dist/data/`. This contains
the `web/1` manifest, episode lines, character catalog, and selection/review
indexes. Canonical processing artifacts stay in `data/dataset_v3/`.
Commit the generated `data/views/web/` exports when publishing or updating the
website dataset. Other data artifacts remain ignored. Pages CI consumes these
committed exports; it does not regenerate them from the raw subtitle datasets.
Each line has canonical `speakers` and original source `speaker_labels` arrays.

## GitHub Pages

The included workflow checks out submodules recursively, installs dependencies,
sets up Cubism, builds the engine and then builds/deploys the site. Select
**GitHub Actions** in repository **Settings → Pages → Build and deployment**.
Vite uses relative asset paths for user and project Pages. Push the engine's
committed revision before recording its submodule pointer in this repository.
