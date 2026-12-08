# Browser-side model import

The experiment described below is now integrated into the frontend avatar service
on `feat/avatars`. See [AVATARS.md](AVATARS.md) for the current interface, saved
model packages and character controls. The standalone page remains an import lab.

The original `feat/pngtuber-pyodide` experiment started from
`feat/layered-pngtuber` in both repositories. It added a separate import page
without changing the original widget initialization API. The current website
integration lives in `app/src/avatars/`; it does not add a widget-toolbar importer.

## Try it

From this website checkout:

```sh
npm run build
npm run preview -- --port 4186
```

Open <http://localhost:4186/pngtuber-import.html>. Choose a `.pngRemix` or `.save`
file, then try the dialogue button. For a `.save` referencing external images,
select its companion folder first. Preserve its folder structure.

ZIP/RAR archives also work. The importer finds a single recognized entry inside
nested folders: `model.json`, `*.model.json`, `*.model3.json`, `.pngRemix` or
`.save`. It ignores macOS resource files. The archive must contain the files
referenced by that entry. Arbitrary JSON/PNG collections without a supported
model description are not inferred into an animation. Password-protected and
multipart archives are outside this experiment.

Prepared PNGTuber packages load directly, without Python. Cubism packages use
the existing widget renderer. Archives containing raw PNGTuber projects use the
same Pyodide converter as individual raw files.

### Archive API

```js
import { ModelImporter } from './live2d/import/importer.js';
import { PNGTuberRenderer, Live2DRenderer } from './live2d/browser-renderers.js';

const importer = new ModelImporter();
const model = await importer.importModel(file, { maxTextureSize: 2048 });
// model.kind is 'pngtuber', 'cubism2', 'cubism5' or 'image'.
// Pass model.url and model.settings to the corresponding renderer.
```

This general importer wraps the original PNGTuber importer, preserving its API.
`entry` can select an exact archive path when there are multiple models. The UI
currently reports that ambiguity rather than choosing an arbitrary model.
`maxTextureSize` is an optional Cubism preview setting; the API preserves
original texture sizes when it is omitted. The page defaults to 2048px and
offers Original/4096/1024 options explicitly. Resizing changes only browser
copies, not the selected archive. PNGTuber layer geometry is not resized.

Archive extraction uses pinned **libarchive.js 2.0.2**, with a self-hosted worker
and WebAssembly decoder (about 1.07 MB before compression). These resources load
only for archives. The original widget loader does not load them. Notices and
licenses are published with the decoder.

The first import downloads pinned Pyodide **0.29.3** and its Pillow package
from jsDelivr. Model data stays in the browser; this needs no backend, accounts
or special cross-origin-isolation headers. The standalone lab clears its selection on reload; the website avatar service
persists imported packages in IndexedDB. The first raw-format import requires
network access to the runtime CDN.

The frontend branch uses `data/views/web/` for the published dataset. Its normal
`npm run build` checks types, builds all HTML entries and copies that dataset.
No converter or backend is run during publishing.

If changing widget source, build the fork first using its documented SDK setup:

```sh
npm --prefix live2d-widget run build
npm run build
```

The compiler excludes the SDK's `.mjs` development configuration files. They are
not animation code and cannot produce portable declarations in linked worktrees.

## Interface and ownership

The reusable browser API is in
`live2d-widget/src/pngtuber/importer.ts`, published as
`live2d/pngtuber/importer.js` by the existing preparation step:

```js
const importer = new PNGTuberImporter();
const imported = await importer.importModel(file, {
  assets: companionFiles,
  onProgress: phase => console.log(phase),
});

const renderer = new PNGTuberRenderer(canvas);
await renderer.load(imported.url, imported.settings);
renderer.setEmotion('happy');
renderer.setSpeaking(true);

// Python is no longer needed to animate the prepared model.
importer.dispose();

// When replacing/removing this avatar:
renderer.destroy();
imported.dispose();
```

Import the two classes from the published `pngtuber/importer.js` and
`pngtuber/index.js` modules. `importModel` accepts the entry `File` plus optional
companion `File`s. Folder-selected files retain `webkitRelativePath`; other
files use their names. The returned object owns its model, metadata and image
blob URLs. `dispose()` revokes them once. The importer owns its worker/runtime;
its `dispose()` terminates Python and rejects unfinished imports. These
lifetimes are separate, so releasing Python does not remove a loaded character.

Progress phases are `loading-runtime`, `loading-converter`, and `converting`.
The general importer additionally reports `extracting-archive`,
`preparing-model`, and `resizing-textures`.
The runtime starts lazily and is reused. Imports share a serial queue because
there is one Python interpreter. A bad model rejects its request without
preventing subsequent imports.

The renderer's optional canvas constructor argument removes the need to look
up a global canvas for this page. Existing widget calls still use their original
canvas automatically. The renderer does not depend on Pyodide.

## Execution flow

1. The file picker gives JavaScript a `File`; the importer transfers its bytes
   to a module worker.
2. The worker loads Pyodide, Pillow, and our existing Python converter modules.
3. Selected files are written under a job-specific input directory in Pyodide's
   in-memory filesystem. Only relative package paths are accepted.
4. The unchanged `convert()` interface produces its usual layered package.
   A small fix lets the Plus importer resolve external images from the explicitly
   provided input folder, rather than only the temporary output folder.
5. Output bytes return to JavaScript. The importer replaces internal image and
   metadata references with absolute blob URLs so the existing renderer's
   URL-based loading API can consume them.
6. Temporary Python files are removed after each job. Python runs only during
   import; the existing JavaScript renderer animates the result.

The distribution includes a standalone PNGTuber module directory and the Python
sources (about 183 KB of files before compression, excluding Pyodide/Pillow).
The normal widget bundle does not import the converter or start Python.

## References

- [JupyterLite's Pyodide kernel worker](https://github.com/jupyterlite/pyodide-kernel/blob/main/packages/pyodide-kernel/src/worker.ts):
  separates runtime initialization, filesystem setup and execution from the UI.
  This experiment follows that separation; it copies no JupyterLite code and
  adds no notebook/RPC framework dependency.
- [Pyodide worker guide](https://pyodide.org/en/stable/usage/webworker.html):
  moving Python computation off the UI thread.
- [Pyodide filesystem guide](https://pyodide.org/en/stable/usage/file-system.html):
  exchanging files between JavaScript and Python through MEMFS.

## Verification

Start the preview server, then run Chrome integration checks:

```sh
node tests/pyodide-import-browser.mjs --playwright /path/to/playwright-core/index.mjs
```

Use `--chrome /path/to/chrome` on other systems. The test defaults to port 4186.
Pass `--real-remix /path/to/editor-model.pngRemix` to include a native model.
No model fixtures are published by the build. Evidence is written under
`/tmp/wsw-pyodide-evidence/` by default.

Verified locally in Chrome:

- Actual Pyodide/Pillow conversion, with no conversion or renderer mocks.
- Generated binary Remix and JSON Plus fixtures render, including happy state
  and mouth pulses returning to neutral/closed after the dialogue expires.
- The UI timer continues while Python initializes and converts.
- Warm imports reuse the interpreter; malformed input can be followed by a
  successful import. Clear/reimport releases and recreates the worker.
- The public API imports a Plus model with an external PNG. Its image remains
  readable after the worker is disposed, and model disposal revokes the three
  expected URLs exactly once. Browser network requests are GET-only.
- Five native Python converter tests and two existing renderer-core tests pass.

Additional archive checks:

```sh
node tests/archive-import-browser.mjs --cubism /path/to/ANIYA.zip
```

The default test uses original CC0 ZIP and stored RAR4 fixtures in
`tests/fixtures/pngtuber/`. The compressed upstream RAR5 fixture can be checked
with `--rar-check /path/to/test-v5.rar`. Both ZIP and RAR were decoded in Chrome
and rendered as layered PNGTubers, including emotion changes. The test verifies
that prepared packages do not download Pyodide and that requests are GET-only.
The upstream decoder's `test-v5.rar` was also extracted in Chrome: 2,281 archive
bytes produced four files totaling 5,605 bytes. It was kept outside the project
and no extracted Python/text files were executed. Invalid archive input reports
an error without removing the previous character; a subsequent valid import
passes. Encrypted/multipart archives and Cubism 2 archive rendering have not
been verified in the browser; ANIYA's modern Cubism path has.

The user-supplied `ANIYA.zip` was identified as **Cubism**, containing
`ANIYA.model3.json`, `ANIYA.moc3`, physics and six 8192×8192 texture sheets.
ANIYA rendered in Chrome using the 2048px preview setting, followed by a switch
back to PNGTuber. Screenshots were opened and inspected. One local run prepared
the archive in about 5.4 seconds; this is not a mobile benchmark. ANIYA and its
artwork remain outside the repository. No files from its `Instructions.txt` are
executed or treated as task instructions.

Six original 8192×8192 RGBA texture levels alone represent approximately
1.5 GiB; six 2048×2048 levels represent 96 MiB. These calculations exclude other
CPU/GPU buffers and copies, and are not measurements of browser memory usage.

An official editor-authored sample was tested locally:
[PickleModel.pngRemix](https://github.com/MudkipWorld/PNGTuber-Remix/blob/1.4.x/DemoModels/PickleModel.pngRemix),
SHA-256 `2d02957eec5f938e447b1dd5563f81a7b4a540638c2c9ecdbbfb27fd5b18bb82`.
It converted and rendered **30 layers / 29 images**. Browser conversion produced
857,833 bytes; the native Python/Pillow environment produced 854,529 bytes.
Different Pillow versions can produce different PNG compression; byte-identical
output is not asserted. A warm browser conversion took about one second in the
local run; this is not a mobile performance guarantee. Screenshots were opened
and inspected. That third-party demo artwork is not included in this repository.

## Limits

This does not add a two-avatar UI, persistent model storage, or a widget toolbar
import button. Those can consume this importer in later work. Cubism expressions
and mouth hooks are not wired into the demo; its dialogue bubble is independent
of rendering. ANIYA's model JSON does not reference its loose expression/motion
files, so those are not automatically registered or assigned semantic emotions.
Existing rigid-layer limitations still apply: no mesh deformation, full Godot
timeline/clipping parity, or source global keyboard shortcuts. Successful
rendering of one editor sample does not establish exact compatibility with all
Remix/Plus versions. Pyodide startup/memory on mobile has not been measured.

As with earlier fork work, commit/push the widget changes first and then record
that committed submodule revision in the website repository before deploying.
