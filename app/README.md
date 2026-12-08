# WhoSaysWhat frontend

A static subtitle explorer built with Vite and TypeScript. The avatar module
uses one Pixi scene for up to two Live2D, PNGTuber or image avatars. Its standalone
preview is `/avatar-preview.html`; the subtitle interface itself is unchanged
except for a preview link.

## Development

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

`npm run build:avatar` builds the pages without subtitle data. `npm run build`
additionally copies `data/dataset_v3/manifest.json` and each episode's compact
`lines.jsonl` into `dist/data/`. Those exports must exist first; this worktree does
not include them. It does not publish normalized tracks or diagnostics.

The subtitle UI lives in `app/src/main.ts`, with its dataset types in
`app/src/types.ts`. `npm run typecheck` checks the application without building.

## GitHub Pages

The included workflow checks out submodules recursively, installs dependencies,
sets up Cubism, builds the engine and then builds/deploys the site. Select
**GitHub Actions** in repository **Settings → Pages → Build and deployment**.
Vite uses relative asset paths for user and project Pages. Push the engine's
committed revision before recording its submodule pointer in this repository.
