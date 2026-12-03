# WhoSaysWhat frontend

A static Gintama subtitle explorer built with Vite and TypeScript.

The reader now supports character perspectives, text/stage modes, local
collections, notes, emotions and a temporary Live2D companion. See
[IMPLEMENTATION_NOTES.md](IMPLEMENTATION_NOTES.md) for the handoff decisions,
changed files, data limitations, verification and an execution-flow code guide.

## Local development

```bash
npm install
npm run dev
```

```bash
npm run typecheck
npm run test:frontend
npm run build
```

Browser tests use installed Google Chrome locally. All reader edits stay in this
browser; use **我的台词集 → 导出全部** for a backup. Website–floating-widget
interaction is reserved in `src/widget-contract.ts` for a later iteration.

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
Each line has canonical `speakers` and original source `speaker_labels` arrays.

## GitHub Pages

Push `main`, then choose **GitHub Actions** under repository **Settings → Pages →
Build and deployment → Source**. The included workflow builds and deploys the
site. Vite uses relative asset paths, so both user/organization Pages and
project Pages work without hard-coding the repository name.
