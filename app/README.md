# WhoSaysWhat frontend

A static Gintama subtitle explorer built with Vite and TypeScript.

## Local development

```bash
npm install
npm run dev
```

The UI lives in `app/src/main.ts`, with the dataset types it uses in
`app/src/types.ts`. Run `npm run typecheck` to check types without building.
`npm run build` checks types before producing the static site, so the GitHub
Pages workflow checks them too. The data-copy script stays plain Node.js.

The development server reads the source UI from `app/`. A production build also
copies `manifest.json` and each episode's compact `lines.jsonl` export into
`dist/data/`. It intentionally does not publish normalized tracks, diagnostics,
or the 63 MB global export.

## GitHub Pages

Push `main`, then choose **GitHub Actions** under repository **Settings → Pages →
Build and deployment → Source**. The included workflow builds and deploys the
site. Vite uses relative asset paths, so both user/organization Pages and
project Pages work without hard-coding the repository name.

## Character widget

The root `live2d-widget/` submodule contains the widget implementation. Website
model registrations live in `app/config/widget-models.json`, and custom model
assets live in `app/public/models/`. The offline Python converter lives in
`live2d-widget/pngtuber/`. See [the layered PNGTuber guide](../doc/PNGTUBER.md)
for conversion, preview, verification and the fork/submodule deployment order.
