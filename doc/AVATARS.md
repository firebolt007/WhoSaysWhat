# Avatars in the subtitle reader

The reader supports up to two characters on one Pixi WebGL canvas. Each character
has a library of Live2D, layered PNGTuber and static-image models. The engine fork
owns file conversion and rendering; the website owns characters, collections,
line choices and controls. The temporary Shizuku iframe/widget has been removed.
A character can be dragged into an independent Document Picture-in-Picture window;
see [FLOATING.md](FLOATING.md). Duo fusion remains future work.

## Use the website

- **Text mode:** each character's portrait shows its collection default model.
  Hover a line (long press on touch) and use the state button after its metadata
  to choose that line's model and state.
- **Collection editor:** the **人物头像** strip sets each character's collection
  default. A row portrait opens a **模型 / 状态 / 动作** panel. **沿用** removes the line's
  explicit model choice.
- **Stage:** hover the speaking character for 380 ms, click, tap or activate its
  button with the keyboard. The inner arc chooses models; **＋** imports a model.
  The outer arc shows actual states or motions; when both exist, buttons switch between them. Hover/focus previews without
  saving; clicking saves. Escape or an outside click closes the picker. The
  outside click is consumed rather than advancing dialogue. Large libraries are
  paged. The non-speaking character cannot open the picker.
- **应用到本集 / 应用到整个台词集:** write explicit model choices for this character
  on the relevant lines. The toast's **撤销** restores the previous choices.
- **删除此模型:** deletes a local model and removes references in every collection.
  Website-provided assets are not deletable. Model-file deletion is not undoable.

State names come from the model. There is no happy/sad/angry/calm classification
or automatic emotion mapping in the new controls. Arbitrary emoji labels are
stable per imported model/state and stored with model metadata. They are visual
identifiers, not inferred meanings. Their customization is reserved for later.
An image's states are the exception: they are designed states with their own
icons (below).
The engine calls these options `emotions`; the reader's library exposes `states`.
Live2D states are declared expressions, not motion animations. PNGTuber states use
<<<<<<< HEAD
source IDs such as `state:1`. An image has no expression selector, but offers
motion presets in this order: **breath, inflate, elastic, shock wave, explosion, shatter**
(and **No deformation** to turn effects off). Reactions play once and return to breathing. **默认** restores the baseline expression or the
model's imported motion behavior; an image defaults to Breath unless configured
otherwise. Models without extra expressions can still offer motion choices.
=======
source IDs such as `state:1`. An image's expressions are its owner's
psychological states (`app/src/image/states.ts`: the `usercustomed`, `katsura` or
`takasugi` set), each played as a base motion plus an effect; an image offers no
motions. **默认** restores the baseline expression or the model's imported motion
behavior; for an image that is its own motion, the engine's breath unless
configured otherwise. Models without extra expressions can still offer motion
choices.
>>>>>>> v2

## Resolution and storage

A model resolves in this order:

1. This line's explicit model for this character.
2. The most recent valid explicit choice for this character earlier in collection order.
3. The collection default for this character.
4. The website default image; otherwise the character's initial.

Models, expressions and motions inherit along collection order for the same
character. An explicit state or motion overrides that channel independently;
otherwise the previous resolved choice continues while the same model is active.
Switching to another model starts with its defaults unless this line has saved
choices for that model. Choices are never carried between different models,
even if their option IDs happen to match. Selecting **默认** explicitly resets
that channel and later lines inherit the reset.

Settings remain specific to the collection, line, character and selected model.
Switching models within a line remembers that line's choices for each model.
Changing earlier overrides or collection order recalculates inherited appearances;
resolved choices are not copied into every following line. Original-script order
uses the canonical character index across episodes, without fetching all episode
text. Reading groups edit their member UUIDs, never invent a persisted group ID.
Multiple speakers can retain separate settings under the same line UUID.

Small preferences live inside each reader collection:

```ts
collection.avatars = {
  defaults: { [characterId]: modelId },
  lines: {
    [lineUuid]: {
      [characterId]: {
        modelId?: string,
        stateByModel: { [modelId]: stateId /* string or null */ },
        motionByModel?: { [modelId]: motionId /* string or null */ }
      }
    }
  }
}
```

Missing `modelId` means inherit. Missing state/motion entries inherit from the
previous appearance of the same active model, or use its default if none exists.
An explicit `null` entry means **默认** and stops that channel's inherited value.
String-only older backups remain valid. Native motion playback/loop behavior is
unchanged; inheritance preserves selected IDs rather than copying animation time.
No automatic state changes come from the reader's older `emotions` annotations.
Those annotations are preserved in old backups and storage, not used by avatars.
Older reader backups without `avatars` remain valid. Appearance choices from the
old avatar preview store migrate once when collection and real character IDs
match. Demo A/B identities are never assigned to real catalog characters.

Model metadata and imported Blob packages remain in IndexedDB
`whosayswhat.avatar`. Its existing `appearances` store is retained for compatibility
with the standalone developer preview; it is not the reader's source of truth.
Both pages use the same local model library. Library changes made in another
already-open page require a reload; cross-tab synchronization is not implemented.

Reader JSON backups, collection imports, share links and undo include appearance
preferences, not local model files. Local IDs only resolve where those files
exist. Missing/deleted/foreign-character models fall back through the resolution
rules and show an unavailable-model hint. Importing the same file again creates
a new library entry, not the old ID. A portable binary-model backup is not added.
Storage is browser/profile/origin-specific, subject to quota and clearing site
data; it is not account sync. No model files are sent to a server by local import.

## Public interfaces and execution flow

Start at `ReaderApp.init()` in `app/src/main.ts`: restore reader data, open the
avatar library, migrate prior appearances, then render the current reader page.

```ts
import { AvatarLibrary, resolveAppearances } from "./avatar";

const library = await AvatarLibrary.open();
const models = library.list(characterId);
const model = await library.import(characterId, browserFile, {
  maxTextureSize: 2048,
  onProgress: (phase) => showProgress(phase),
});
const appearances = resolveAppearances(
  collection,
  characterId,
  orderedUuids,
  library,
);
const appearance = appearances.get(lineUuid);
// Later, after the reader removes model references:
await library.delete(model.id);
library.dispose();
```

The library exposes `list`, `get`, `defaultFor`, `import`, `package`,
`saveThumbnail` and `delete`; it knows nothing about collection ordering.
`appearance.ts` provides pure resolution plus small preference mutation helpers.
The reader validates character ownership before changing model selections.

The lazy stage adapter in `avatar-ui/stage.ts` accepts resolved appearances:

```ts
const stage = new AvatarStage(library, host.ownerDocument, refreshThumbnails);
stage.mount(host);
stage.update([{ ...appearance, anchor: portraitButton, speaking: true }]);
await stage.previewAppearance(characterId, modelId, { stateId });
await stage.previewAppearance(characterId, modelId, { motionId });
await stage.clearPreview(characterId);
const still: Blob = await stage.snapshot(characterId);
stage.hide(); // Pauses rendering while text/editor mode is shown.
stage.dispose();
```

`update` retains loaded models between lines when the model ID stays the same.
It releases replaced models, routes stage pointer movement and presents speaking
emphasis. Inactive character slots are blank while their models stay loaded;
only speaking instances are visible. The transparent canvas spans the reading
page in front of its headers; dialogue and popovers remain above the characters.
The canvas does not intercept dialogue clicks. Hover previews never mutate collection
data. Images now use the engine's `ImageAvatarModel`, sharing the scene ticker and
respecting reduced-motion preferences. The former scene-level bob was removed. PNGTuber's speaking hook drives supported mouth layers; this is a visual
speaking indicator, not microphone input or phoneme detection. Live2D expressions
and idle motions continue normally; no audio/lip-sync pipeline is added.

Thumbnails are cached small still images, not additional continuous renderers.
Static images receive thumbnails immediately on import. Imported animated models
receive a default-pose thumbnail when first rendered on stage. Until then their library icon is shown. Site assets can provide thumbnails
explicitly. `snapshot()` is a rendering operation, independent of persistence.

The original `createAvatars({host})` API and `/avatar-preview.html` remain for
isolated importer/rendering tests. That developer preview uses its legacy exact
appearance store rather than reader inheritance. Its method `setEmotion` means
source-state selection, not the old four reader emotion categories.

## Developer-provided models

Add entries to `app/public/avatars/catalog.json`; paths are relative to that
folder. Use stable `site:` IDs and the built-in character IDs from
`app/public/characters.json`, such as `gintama:katsura`. Do not derive identity
from names or filenames.

```json
{
  "models": [
    {
      "id": "site:character:portrait",
      "characterId": "gintama:katsura",
      "name": "默认立绘",
      "kind": "image",
      "file": "katsura/portrait.png"
    }
  ]
}
```

The checked-in catalog is empty: no character artwork was supplied. Initials are
shown until you provide images or choose imported models. No third-party artwork
or private user uploads were added. Declare animated site models with kind
`pngtuber` or `live2d`, a self-contained ZIP/RAR `file`, a thumbnail, and optional
`states: [{id, label, emoji}]` matching its source expression/state IDs. Source
states are discovered from the package on first render; supplied emojis are kept
for matching IDs. A character's default model is its `defaultModelId` in
`app/public/characters.json`, not a flag in this catalog. Site assets and imported models use the same Pixi renderer.

## Import and runtime assets

The importer accepts ZIP/RAR, PNG/JPEG/WebP/GIF, loose supported model JSON and
native `.pngRemix`/`.save` files. GIFs display a static frame. Companion folder
files preserve relative paths. Archives containing several models require an
exact entry path. Encrypted/multipart archives are unsupported.

ZIP/RAR extraction uses libarchive.js 2.0.2 in a worker. Native PNGTuber conversion
lazily downloads Pyodide 0.29.3 and Pillow from jsDelivr in a worker, exchanges
browser files through Python's in-memory filesystem and returns a Blob package.
Python converts imports; animation runs through Pixi. Prepared PNGTuber packages
do not start Python. The returned package contains relative paths, not temporary
object URLs or GPU objects. Live2D texture limiting changes local texture copies,
not the source archive or PNGTuber geometry.

`app/public/avatar-runtime/` is generated and ignored. `prepare:avatar` copies
Cubism Core, Python sources, archive workers/WASM and dependency notices from the
engine build. Do not edit that folder by hand. Keep required licenses/notices.

## File layout

```text
app/src/avatar/
  index.ts          public exports
  types.ts          legacy preview/package contracts
  library.ts        unified site/local model catalog and file access
  appearance.ts     collection preferences, resolution and migration
  repository.ts     IndexedDB metadata and packages
  scene.ts          Pixi objects, layout, snapshots and lifecycle
  controller.ts     compatibility service for standalone developer preview
app/src/avatar-ui/
  stage.ts          persistent stage adapter and pointer routing
  picker.ts         editor panels and paged stage rings
  import.ts         local import form and progress
  thumbnails.ts     static thumbnail DOM
app/src/{main,store,types,data}.ts  reader integration and collection storage
app/public/avatars/catalog.json  developer model declarations
untitled-pixi-live2d-engine/
  src/import/       archive/model package import
  src/pngtuber/     native Pixi PNGTuber and Python worker
  pngtuber/         Python CLI and reusable format parsers
```

The engine knows nothing about characters, collectors or IndexedDB. Reusable
model import/rendering stays there; reader UI and collection rules stay in app.
The independent floating session lives in `app/src/floating/`. Its character and
model/state/motion selections are transient. It does not write collection or line
settings. The unused `widget-contract.ts` draft has been replaced by the actual
session types; see [FLOATING.md](FLOATING.md).

## Build and verification

Use Node 22.13+ in the Node 22 series (matching CI). From this worktree:

```sh
git submodule update --init --recursive
npm ci
npm run setup:avatar
npm run build:engine
npm run dev
```

`setup:avatar` downloads missing Cubism Core dependencies. Review Live2D licensing
for your deployment. `build:engine` compiles the nested Cubism SDK framework and
builds the engine plus its optional importer/PNGTuber entries. Rebuild after engine
source changes. TypeScript remains pinned to 5.9.3 for its declaration generator.

```sh
npm run typecheck
npm run test:frontend
npm run test:avatar
npm run build
npm run preview
```

`build:avatar` builds both UI pages without copying subtitle exports. The full
build copies `data/views/web/` to `dist/data/`; dev serves those views at `/data/`.
Pages CI initializes SDK dependencies, builds the engine, then builds the site.
Push an engine commit before recording its submodule pointer in this repository.
Local browser tests use Google Chrome; CI uses Playwright Chromium.

Optional real-model checks keep private artwork outside Git:

```sh
AVATAR_LONGCAT=/path/to/LongCat.pngRemix AVATAR_INM=/path/to/inm.pngRemix npm run test:avatar
AVATAR_PYODIDE=1 AVATAR_LIVE2D=/path/to/model.zip npm run test:avatar
npm run build:avatar
AVATAR_PREVIEW=1 npm run test:avatar
```

## PNGTuber compatibility

The renderer preserves layered sprites, source states, breathing, blinking,
speaking hooks, sprite-sheet animation and supported mouse following. It does
not implement mesh deformation, full Godot timelines/clipping, source keyboard
shortcuts, arbitrary per-layer visibility controls or dragging avatars.
The legacy `layered_canvas` package marker describes the inherited schema; actual
animation uses native Pixi sprites, not a second Canvas2D renderer.

Remix adapter v3 preserves image-less parent nodes, original unscaled/unflipped
pixels, hierarchy transforms and canvas origin. WiggleApp hair uses endpoint-based
strip placement, with saved offset/rotation/width/length. Segmented bending,
gravity, anchoring, curvature and tiling remain unsupported; its fallback is a
rigid rest pose. The advanced mouth atlas preserves its fourteen-frame convention:
frame 13 idle, frame 0 for the existing speaking hook. No microphone is implied.

Re-import LongCat/inm originals after earlier converter versions: already-saved
packages are not retroactively converted. Old appendage packages missing geometry
report a re-import message. Duplicate filenames get numbered library names.
The supplied artwork stays outside Git. Included test fixtures are original
geometric artwork, not native-editor exports. Large models and two-avatar memory
usage still depend on the device.

Format semantics were checked against pinned native source
`50368b999cf7e9262822c1f3396caae4f761a470`:
[sprite loading](https://github.com/MudkipWorld/PNGTuber-Remix/blob/50368b999cf7e9262822c1f3396caae4f761a470/Scripts/Objects/sprite_object.gd),
[appendage loading](https://github.com/MudkipWorld/PNGTuber-Remix/blob/50368b999cf7e9262822c1f3396caae4f761a470/Scripts/Objects/append_object.gd),
[appendage geometry](https://github.com/MudkipWorld/PNGTuber-Remix/blob/50368b999cf7e9262822c1f3396caae4f761a470/addons/wiggly_appendage_2d/wiggly_appendage_2d.gd).
Python sources retain their N.E.K.O attribution and Apache license notices.


## Avatar format adapters

See [AVATAR_ADAPTERS.md](AVATAR_ADAPTERS.md) for the reusable engine interface,
registration, image motions and the separation between format rendering and
reader persistence.

## Radial picker interaction

The stage uses `avatar-ui/radial.ts`: a frameless inner model ring with outer
expression and motion arcs revealed for the hovered model. Hovering previews only;
clicking an outer item commits its model and choice in one reader command. Moving
outside the avatar and ring closes the picker after a short grace period. Keyboard
focus retains it; Escape dismisses it. Touch users tap the model and choice.
The management bubble opens the existing list picker for upload, deletion and bulk
application. `AvatarPickerContext.select(modelId, choice)` and
`preview(modelId, choice)` use the same choice shape (`stateId`, `motionId`).
`AvatarStage` restores its current saved appearance after previews; no picker hover
state is written to collection storage. No new renderer dependency is required.

### Production renderer initialization

`avatar/scene.ts` imports `pixi.js/mesh` before creating the Pixi application.
Image models use a mesh, and their adapter is loaded lazily. In a split production
bundle, registration from the adapter can arrive after the WebGL renderer has
already created its render pipes. Without the early import, the UI can report a
loaded model while drawing fails with `validateRenderable` on an undefined pipe.
The production reader check asserts rendered pixels for a site image loaded first,
then PNGTuber, then the image again, under a GitHub Pages path prefix.
