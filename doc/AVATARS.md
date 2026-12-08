# Avatar module

The website owns characters, model libraries and saved line appearances. The
`untitled-pixi-live2d-engine/` submodule owns reusable model import and rendering.
Live2D, layered PNGTuber and static images share **one Pixi WebGL canvas**. There
is no widget toolbar, dialogue UI or floating-window implementation here.

## Setup and preview

Use Node 22.13 or newer in the Node 22 series (the CI uses Node 22).
From this worktree:

```sh
git submodule update --init --recursive
npm ci
npm run setup:avatar
npm run build:engine
npm run dev
```

Open `/avatar-preview.html`. Import for character A, switch **Editing character**
to B, then import B's model. Context controls apply automatically; **Load saved
choices** also reloads the current selection. Changes save automatically. The
preview distinguishes **No saved appearance**, **Saved in this browser** and
**Restored from this browser**. **Reload to verify saved appearance** reloads the
page; the URL preserves the collection, active character and both line UUIDs.
For an included original geometric demo, upload
`tests/fixtures/pngtuber/layered-package.zip` or `.rar`.

Move the pointer inside the white scene with **Mouse tracking** checked. Both
avatars receive pointer input; only models/states defining supported mouse
movement react. Leaving the scene or disabling tracking returns the target to
neutral. The active-character selector chooses whose model/expression you edit;
it does not choose which avatar receives pointer input.

The expression selector remains visible when disabled and explains why: a
static image, a PNGTuber with only one source state, or a Live2D model declaring
no expressions. Source numbered states are labelled as states rather than
guessing an emotion. LongCat has one state; inm has nine states.

`setup:avatar` downloads the engine's Cubism Core files if absent. These are
ignored runtime dependencies, not source to commit. Review Live2D's license
terms for your distribution. The SDK framework is a nested submodule.
`build:engine` compiles the framework, generates declarations and builds the
engine plus its optional importer/PNGTuber entries. Subsequent source edits in
the submodule require another `npm run build:engine` before website preview.
The normal build does not download the SDK. TypeScript is pinned to 5.9.3
because the fork's declaration generator uses its compiler API; the previous
TypeScript 7 toolchain is incompatible with that generator.

```sh
npm run build:avatar
npm run preview
```

This produces static pages without requiring subtitle exports. The inherited
full `npm run build` additionally requires
`data/dataset_v3/manifest.json` and `episodes/*/lines.jsonl`. Those exports are
absent in this worktree; the subtitle data pipeline was not migrated. The Pages
workflow performs SDK setup, builds the engine, then runs the full site build.
Vite uses relative paths, including runtime assets, for repository Pages URLs.

## Frontend interface

Import only from `app/src/avatar/index.ts`. The subtitle UI must supply its real,
stable character IDs and line UUIDs; the preview's A/B identifiers are examples.
The service does not infer a character from a model filename or line text.

```ts
import { createAvatars } from './avatar'

const avatars = await createAvatars({
  host: document.querySelector<HTMLElement>('#avatars')!,
})
const aliceLine = { uuid: 'line-123', characterId: 'alice' }
const bobLine = { uuid: 'line-124', characterId: 'bob' }

await avatars.setContext({
  collectorId: 'favorites',
  line: aliceLine, // Controls edit Alice's selected line.
  visibleLines: [aliceLine, bobLine], // Each avatar is bound to its own line.
})

const model = await avatars.importModel('alice', file, {
  maxTextureSize: 2048, // Optional Live2D texture limit, in pixels.
  onProgress: (phase) => console.log(phase),
})
await avatars.selectModel(model.id)
if (model.emotions.length) await avatars.setEmotion(model.emotions[0]!.id)
const unsubscribe = avatars.subscribe((snapshot) => updateControls(snapshot))
// Later:
unsubscribe()
avatars.dispose()
```

`file` is a browser `File` from a file picker, and `updateControls` is your UI.
Omitting `visibleLines` displays only the active line's character. At most two
different characters can be visible; the active line must be included. To edit
Bob's appearance, call `setContext` with `line: bobLine` and the same visible
lines, then use the same selection methods.

| Method                                     | Meaning                                                                                                                                                                |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `setContext(context)`                      | Choose collection and active line; load its saved appearance. `null` clears the scene.                                                                                 |
| `importModel(characterId, file, options?)` | Store a model owned by that character; returns metadata. Does not select it automatically.                                                                             |
| `getModels()`                              | Return the active character's model choices.                                                                                                                           |
| `selectModel(id)`                          | Save/display that model for the active line. Reject a foreign character's model. `null` means no model.                                                                |
| `setEmotion(id)`                           | Save the selected model's source expression/state. `null` resets it. Static images reject emotion control.                                                             |
| `setMouseTracking(enabled)`                | Enable scene pointer input or return focus to neutral. Temporary; does not change saved appearances.                                                                   |
| `deleteModel(id)`                          | Delete files, metadata and references in every collection/line.                                                                                                        |
| `getSnapshot()`                            | Return context, models, pointer setting and visible avatar states. `saved` confirms a stored appearance; `supportsMouseTracking` describes the current rendered state. |
| `subscribe(listener)`                      | Immediately notify, then notify on changes; returns unsubscribe.                                                                                                       |
| `dispose()`                                | Release canvas, GPU objects, workers and database connection.                                                                                                          |

Methods that change context/selection are asynchronous. Await them and display
errors. `subscribe` also reports `empty`, `loading`, `ready` or `error` per avatar.
Model lists contain `id`, `characterId`, `name`, `kind`, `emotions` and warnings;
no GPU objects or Python runtime leak into the frontend API. Use the model's
provided expression IDs rather than assuming every model has a `happy` emotion.
PNGTuber choices use `state:N`; Live2D choices use expression names declared by
the model. Loose `.exp3.json` files are registered by relative filename only
when the Cubism manifest declares no expressions. Motions are not expressions.

## Saving appearances

The browser's IndexedDB database `whosayswhat.avatar` stores three things:

- `models`: small metadata, owned by a character.
- `packages`: imported model JSON and binary `Blob` assets, keyed by model ID.
- `appearances`: keyed by `[collectorId, lineUuid, characterId]`, containing the
  selected model and an `emotionByModel` dictionary.

For example, Alice's line 123 in **favorites** can show her Live2D model with
expression `smile`; the same line in **study** can show her PNGTuber state 2.
Switching models in favorites remembers each model's last expression there.
Bob's model cannot be selected for Alice's line. Images retain a model selection
but never an emotion. Importing the same file twice creates two independent
library entries; there is no cross-model asset deduplication.

This works on a static site: IndexedDB runs on the visitor's device. Upload here
means **local import**, not sending model files to GitHub or another server.
Storage is per browser/profile/origin, subject to quota/eviction and clearing
site data. It is not account sync or a portable exported collection. The
frontend collection module still owns its lines; it supplies their identities
through this interface. Collection export/sync and floating-panel coordination
are future integrations.

## Import and rendering flow

1. `createAvatars` opens storage and one Pixi application. It loads the self-hosted
   Cubism runtimes, then the existing engine plugin.
2. The importer accepts ZIP/RAR, a model JSON plus optional companion folder,
   raw `.pngRemix`/`.save`, or PNG/JPEG/WebP/GIF. Images display their first frame
   and have no expression catalog.
3. Archives are extracted locally by libarchive.js 2.0.2 in a worker. Folder
   structure is preserved. Multiple model entries require `options.entry` with
   the exact archive path. Encrypted/multipart archives are unsupported.
4. Raw PNGTuber files lazily start a worker with Pyodide 0.29.3 and Pillow from
   jsDelivr. Selected files are copied into Python's in-memory filesystem; the
   converter returns a prepared layered package. Python is used for conversion,
   never for frame-by-frame animation. Prepared packages do not download Python.
5. The returned `ModelPackage` is plain data with relative file paths and Blobs;
   it can be saved directly in IndexedDB. Live2D passes these files to the
   engine's existing FileLoader. PNGTuber constructs native Pixi sprites and
   updates their texture crops/transforms. Images use a Pixi Sprite.
6. Each model has its own animation state while sharing Pixi's scene and ticker.
   Replacing/removing it releases its owned textures and resources.

For `.save` files referencing external images or a loose Cubism JSON, provide
`options.assets = Array.from(folderInput.files ?? [])`. Preserve the source
folder hierarchy. Arbitrary collections of PNG and JSON files without a known
model description cannot be inferred into a layered animation. `maxTextureSize`
resizes only local Live2D texture copies; it does not change the uploaded archive
or PNGTuber geometry. Omit it to preserve original texture dimensions.

## Files and ownership

```text
app/src/avatar/
  index.ts          frontend entry and public exports
  types.ts          character/context/model/snapshot contract
  controller.ts     website policy and coordination
  repository.ts     IndexedDB metadata, packages and appearances
  scene.ts          one Pixi scene, model lifecycle and positioning
app/src/avatar-preview.ts
app/avatar-preview.html
scripts/
  setup-avatar.mjs   fetch missing Cubism Core dependencies
  prepare-avatar-assets.mjs  copy runtime files to generated public folder
untitled-pixi-live2d-engine/  independent fork/submodule
  src/import/       unified local model/archive import and package types
  src/pngtuber/     native Pixi PNGTuber object, motion math, Python worker
  pngtuber/         Python CLI and reusable format parsers
  scripts/prepare-avatar-assets.mjs
  licenses/         retained dependency licenses
  dist/, types/     generated build outputs, not edited by hand
app/public/avatar-runtime/  generated Core, archive decoder and Python sources
app/public/models/layered-demo/  original geometric demo assets
```

The Python source belongs in the engine because its optional importer uses it;
`app/public/avatar-runtime/` is only a generated deployment copy. The engine
knows nothing about characters, collectors or IndexedDB. Its existing default
Live2D export remains; new optional exports are `.../pngtuber` and `.../import`.
For scene-only integrations, the website also exports `AvatarScene` and
`createModelImporter()`, without collection persistence.

The legacy `layered_canvas` marker in converted metadata identifies the inherited
package schema. Rendering now uses Pixi sprites; there is no hidden Canvas2D
animation surface. An OffscreenCanvas is used only when resizing Live2D textures.

## Verification and limits

```sh
npm run check --workspace untitled-pixi-live2d-engine
npm test --workspace untitled-pixi-live2d-engine
python3 -m venv .venv-pngtuber
.venv-pngtuber/bin/pip install -r untitled-pixi-live2d-engine/pngtuber/requirements.txt
.venv-pngtuber/bin/python -m unittest discover -s tests -p test_pngtuber_converter.py -v
npm run test:avatar
# Optional real conversion/model checks (files remain outside Git):
AVATAR_PYODIDE=1 AVATAR_LIVE2D=/path/to/model.zip npm run test:avatar
# Built-site test under /WhoSaysWhat/, including real Python conversion:
npm run build:avatar
AVATAR_PREVIEW=1 npm run test:avatar
```

Local tests use installed Chrome; CI uses Playwright Chromium. On Linux install
it with `npx playwright install --with-deps chromium`. The browser suite verifies
one canvas, independent PNGTuber states, ZIP/RAR import, ownership, collector/line
isolation, persistence, deletion, and optional actual Pyodide/Live2D rendering.
The included fixtures are generated CC0 artwork, not native-editor exports.
ANIYA and an older Cubism model were also tested locally and are not published.

PNGTuber rendering keeps rigid transforms, layered motion, sprite sheets,
blink and speaking-layer hooks. Mesh deformation, full Godot timeline/clipping
parity, source keyboard shortcuts and per-layer visibility controls are not
implemented. Mouse following is wired through the scene; dragging to reposition
avatars is not implemented.
Low-level `PNGTuberModel.setSpeaking()` is available; no microphone, audio
pipeline or dialogue UI is added. Real-model success is not a guarantee of all
Remix/Plus versions. Large textures, raw conversion memory and mobile performance
still depend on the device; two avatars is a policy limit, not a memory guarantee.

Commit and push the **engine fork first**, then commit its exact gitlink revision
with the website changes. A parent repository cannot publish uncommitted changes
inside a submodule. This implementation does not commit or push either repo.

## Design references

The existing engine's FileLoader is reused for local Live2D resources, and Pixi
Containers/Sprites provide the shared scene. The Python conversion worker follows
the separation documented in Pyodide's [worker guide](https://pyodide.org/en/stable/usage/webworker.html)
and [filesystem guide](https://pyodide.org/en/stable/usage/file-system.html).
[JupyterLite's Pyodide kernel worker](https://github.com/jupyterlite/pyodide-kernel/blob/main/packages/pyodide-kernel/src/worker.ts)
was a reference for separating runtime initialization and file exchange from UI;
no JupyterLite code or notebook framework is included.

## PNGTuber import corrections and compatibility

Remix packages now use adapter version 3. Original pixels remain unscaled and
unflipped; parent transforms are applied at runtime. `nodes` retains image-less
folders as well as image nodes, while image nodes reference their existing layer
states to avoid duplicating them. `canvas.origin` records the source-space bounds.
A parent's image offset is part of the child coordinate system, and saved scale
and rotation apply around the node origin.

WiggleApp hair uses an endpoint-based strip, not a centred Sprite2D rectangle.
Its rest placement now respects saved offset, rotation, width and segment length.
Native segmented bending, gravity, anchored appendages, curvature and tiling
remain unsupported by the rigid fallback. The supplied inm file uses straight,
unanchored appendages; its static placement can therefore be reproduced.

The native advanced-lipsync atlas has fourteen mouth frames even when the saved
`hframes` value is 1. The importer preserves this flag and the renderer crops
frame 13 while idle, or frame 0 for the existing speaking-layer test hook. This
does not add phoneme detection or a microphone pipeline.

**Re-import the original LongCat/inm files after updating.** Old saved packages
were already converted using the earlier geometry. Old appendage packages lacking
the necessary attachment data report a re-import message instead of drawing
incorrect hair. Existing libraries and saved appearances are not erased; choose
the newly imported model, then delete the old model if desired. Duplicate names
receive a suffix such as `inm (2)` so the old and new entries remain distinguishable.

Local real-model browser regressions can be enabled without committing artwork:

```sh
AVATAR_LONGCAT=/path/to/LongCat.pngRemix AVATAR_INM=/path/to/inm.pngRemix npm run test:avatar
```

Geometry was checked against the pinned native source at
`50368b999cf7e9262822c1f3396caae4f761a470`:
[sprite loading](https://github.com/MudkipWorld/PNGTuber-Remix/blob/50368b999cf7e9262822c1f3396caae4f761a470/Scripts/Objects/sprite_object.gd),
[appendage loading](https://github.com/MudkipWorld/PNGTuber-Remix/blob/50368b999cf7e9262822c1f3396caae4f761a470/Scripts/Objects/append_object.gd),
[appendage geometry](https://github.com/MudkipWorld/PNGTuber-Remix/blob/50368b999cf7e9262822c1f3396caae4f761a470/addons/wiggly_appendage_2d/wiggly_appendage_2d.gd).
These were references for the format semantics; native editor code was not added
to the website. The supplied character files remain outside Git.
