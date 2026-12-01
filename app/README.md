# WhoSaysWhat frontend

A static Gintama subtitle explorer built with Vite and TypeScript.

## Local development

```bash
npm install
npm run dev
```

The UI lives in `app/src/main.ts`, with the dataset types it uses in
`app/src/types.ts`. Run `npm run typecheck` to check types without building.
Exported entries provide a persistent `uuid` for future bookmarks and user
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
