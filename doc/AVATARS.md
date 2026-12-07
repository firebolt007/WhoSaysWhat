# Character avatars

The website displays at most two characters in stage mode. Each character has a
model library, and each collection/dialogue line remembers which model to show
and the selected expression of each model. The existing dialogue emotion
annotations are separate: changing an avatar expression does not edit subtitle
annotations.

This implementation is on `feat/avatars` in the website and widget submodule.
It carries forward the browser importer from `feat/pngtuber-pyodide`, while
keeping the current frontend and dataset pipeline. The separate floating-panel
branch is not integrated. No Pixi dependency is introduced.

## Try it

```sh
npm run dev
```

Open the printed local URL, switch to **逐句模式**, and use the controls beneath
each named character. Unknown/unattributed dialogue has no model library.

- **模型** selects a model or the original placeholder portrait.
- **表情** lists options supplied by that specific model; reset restores its
  default. Static images and models without expression options have no selector.
- **上传模型 / 图片** accepts ZIP/RAR, `.pngRemix`, `.save`, a model entry JSON
  with its companion folder, or PNG/JPEG/WebP/GIF. Images are rendered as a
  static frame. Files are read locally, not uploaded to a server.
- For a JSON entry or a `.save` referencing external images, choose its complete
  companion folder and preserve the source directory structure. Multiple-model
  archives require the exact entry path shown in the import error.
- The Live2D texture limit defaults to 2048px. It changes the stored browser
  copy; choose Original to preserve the input texture sizes. PNGTuber geometry
  is not resized.
- **删除模型** removes a library entry, its local files and its saved references
  in every collection/line. Active instances return to the placeholder portrait.
  Deleting a built-in entry also hides it for this character after reopening.

There is no manual dialogue textbox or bubble-preview control. The programmatic
`say()` interface remains available; it is not automatically connected to the
reader's subtitle dialogue.

The collection/line context is shared by both displayed characters, even when
only one is speaking. Models are associated with character IDs, never the left
or right position. The current dataset represents character IDs using names;
renaming those dataset IDs requires a separate data migration.

Selections save automatically in this browser. Model libraries persist across
lines; selections start with the placeholder for a context that has not been
configured. Selecting a different model restores that model's expression for
this context. A reading group uses its first member's persistent UUID as its
line key; it does not invent a new dataset ID.

## Frontend entry point

Import from `app/src/avatars/index.ts`. The frontend owns the reader's context
and display hosts; the avatar service owns model/state coordination.

```ts
const avatars = await createAvatars();
await avatars.setContext({
  collectionId: 'collection-1',
  lineId: 'persistent-line-uuid',
  characterIds: ['character-a', 'character-b'],
});
const detachA = avatars.attach('character-a', leftHost);
const detachB = avatars.attach('character-b', rightHost);

const model = await avatars.importModel('character-a', file, {
  assets: companionFiles,       // optional
  maxTextureSize: 2048,         // optional, Live2D only
  onProgress: phase => showProgress(phase),
});
await avatars.selectModel('character-a', model.id);
if (model.emotions.length) {
  await avatars.setEmotion('character-a', model.emotions[0].id);
}
avatars.say('character-a', { text: 'Hello!', durationMs: 4000 });

const unsubscribe = avatars.subscribe(snapshot => updateControls(snapshot));
// snapshot.models: character libraries (metadata only, no texture blobs)
// snapshot.avatars: current modelId, emotionId, status and error for each avatar
await avatars.deleteModel(model.id);

detachA(); detachB();
unsubscribe();
avatars.dispose();
```

Command semantics:

| Method | Contract |
| --- | --- |
| `setContext(context)` | Set a collection, line and at most two distinct character IDs; restore saved choices. `null` removes all active displays without deleting saved data. |
| `attach(characterId, host)` | After setting context, attach that character to a website element; returns a detach function. Detaching hides the surface; leaving context releases it. |
| `importModel(characterId, file, options?)` | Parse/convert and store a model; return its metadata. Does not select it automatically. Failed imports leave the current selection unchanged. |
| `selectModel(characterId, modelId)` | Save a selection for the current context. `null` selects the placeholder. A model belonging to another character is rejected. |
| `setEmotion(characterId, emotionId)` | Save an option on the selected model. `null` resets it. Unknown options and static-image selections are rejected. |
| `deleteModel(modelId)` | Atomically delete files/metadata and clean every saved reference; active selections become placeholders. |
| `say(characterId, dialogue)` | Display a temporary text bubble; does not change saved model/expression state. |
| `getSnapshot()` | Return a detached copy of context, model metadata and active statuses. |
| `subscribe(listener)` | Immediately deliver a snapshot, then changes; return an unsubscribe function. |
| `dispose()` | Release views, URLs, worker, subscriptions and database connection; does not erase stored models. |

Await context changes before calling context-specific commands. Selection and
expression promises resolve after the saved state commits and rendering is
scheduled. Resource loading is reported separately through `loading`, `ready`
or `error` in the snapshot; a network/rendering failure does not erase the saved
selection. Selecting a failed model again retries it. Errors reject command
promises; controls display them without changing the existing library.

Snapshots are data, not DOM elements or renderer instances. Frontend controls
use this same API; they do not call IndexedDB, Python or the Cubism SDK directly.
Display attachment is a seam for future work, not an implemented floating-window
contract. No cross-window synchronization or browser popup behavior is defined.

## Execution flow and ownership

1. `main.ts` initializes `createAvatars()` once and supplies the current
   collection/line plus the stage's character IDs.
2. `manager.ts` restores the selection from the repository. It opens the model
   package only if the selected model changed.
3. `view.ts` keeps an iframe mounted outside the reader DOM, positioned over
   the stage portrait. Rebuilding the reader only changes its anchor. Keeping
   the same selected model preserves the iframe and its rendering runtime.
4. `frame-runtime.ts` chooses the common renderer interface and forwards
   expressions/speaking commands. Each iframe isolates the legacy SDK's global
   WebGL state, so two Live2D avatars do not share that state.
5. The widget fork parses models and renders them. Python runs in one shared
   worker when converting raw PNGTuber projects; prepared packages reload
   directly without Python or archive extraction.

| File | Responsibility |
| --- | --- |
| `app/src/avatars/index.ts` | Public website exports and creation function |
| `app/src/avatars/types.ts` | Complete frontend service/data contract |
| `app/src/avatars/manager.ts` | Two-avatar limit, commands, context state and lifecycle |
| `app/src/avatars/repository.ts` | IndexedDB transactions and versioned schema |
| `app/src/avatars/builtins.ts` | Site-owned model registrations |
| `app/src/avatars/view.ts` | Stable iframe surface, host attachment and bubbles |
| `app/src/avatars/frame-runtime.ts` | Renderer selection inside an isolated iframe |
| `app/src/avatars/controls.ts` | Model/expression/import/delete/dialogue controls |
| `live2d-widget/src/import/` | Archive interpretation, model packages, resource URLs |
| `live2d-widget/src/pngtuber/` | Pyodide importer and layered Canvas renderer |
| `live2d-widget/pngtuber/` | Python converter and format readers |
| `live2d-widget/src/live2d-renderer.ts` | Cubism adapter and expression selection/reset |
| `live2d-widget/src/image-renderer.ts` | Static image renderer, without expression capability |

The standalone `pngtuber-import.html` page remains a temporary import lab.
Its selection is not the character library. The old hard-coded Shizuku
`companion.ts` demonstration is replaced by the avatar service.

## Stored data

Database: `whosayswhat.avatars`, schema version 1.

| Store | Contents |
| --- | --- |
| `models` | Model ID, character ID, name, renderer kind, source, expression catalog, warnings |
| `packages` | Uploaded model's entry path and reusable file blobs, keyed by model ID |
| `states` | Selected model and per-model expression IDs, keyed by `[collectionId, lineId, characterId]` |
| `characters` | Whether built-ins were initialized, so deleted entries are not recreated |

Built-in files remain on the site/CDN. Uploaded packages retain the files
referenced by the model rather than unrelated archive contents. Packages store
relative references; temporary blob URLs are created on loading and revoked
when the renderer releases the model. Files are not stored in localStorage or
copied into the Git repository.

This storage belongs to this browser profile and website origin. It does not
sync to another device. Browser storage clearing/eviction removes it. Existing
reader JSON backup/share features do **not** include uploaded models or avatar
states; model backup/export is separate future work.

## Expression support and limits

PNGTuber options come from the converted state catalog. These can be costumes
or other named states, not necessarily psychological emotions. A model's source
labels are preserved. Cubism options come from its declared expressions. When
an archive omits expression registrations but includes `.exp3.json` files under
the model directory, the importer registers them by filename, preserving those
registrations in its stored copy. No universal happy/sad mapping is inferred.

The PNGTuber renderer retains its existing rigid-layer limitations: no mesh
deformation, full Godot editor timeline, clipping parity or source hotkeys.
See [PNGTUBER.md](PNGTUBER.md). Password/multipart archives remain unsupported.
Two active avatars do not guarantee a particular frame rate on every device.

## Validation

```sh
npm run typecheck
npm run build
npm run test:frontend -- --grep 'two avatars|static images persist|service rejects|mobile two-avatar'
node --test tests/pngtuber-core.test.mjs
python -m unittest discover -s tests -p test_pngtuber_converter.py  # needs Pillow
```

Optional real-model checks (artwork is never committed):

```sh
AVATAR_LIVE2D_TEST=1 npm run test:frontend -- --grep 'two Cubism'
AVATAR_CUBISM_ARCHIVE=/absolute/path/ANIYA.zip npm run test:frontend -- --grep 'ANIYA imports'
AVATAR_PYODIDE_TEST=1 npm run test:frontend -- --grep 'raw PNGTuber upload'
```

The Cubism archive check is written for ANIYA's modern Cubism manifest and loose
expressions. It is not a compatibility guarantee for arbitrary archives.

## Proposed Pixi migration (not implemented)

Keep the character libraries, IndexedDB packages, collection/line keys and
model/expression commands. Replace the presentation and animation implementation.
The manual dialogue toolbox has been removed; its programmatic API remains.

The proposed website-owned layout is:

```text
app/src/avatars/       # existing character state, controls and public commands
app/src/animation/     # shared Pixi scene, renderer contract and model adapters
app/src/model-import/  # extracted archive/package handling and Pyodide bridge
pngtuber/             # extracted Python converter, retaining source notices
```

1. Select and pin a compatible Pixi/Live2D combination by testing Shizuku and
   ANIYA, including simultaneous rendering and uploaded-package expressions.
   The original pixi-live2d-display documents Pixi 6 and Cubism cores 2.1/4.
   [untitled-pixi-live2d-engine](https://github.com/Untitled-Story/untitled-pixi-live2d-engine)
   advertises Pixi 8 and Cubism 2–5 support; this is a candidate to validate,
   not a dependency already chosen or tested in this project.
2. Introduce one scene canvas and animation loop. Give each character a scene
   object. Keep controls in HTML. Replace per-avatar iframe attachment with
   mounting one scene host; model/state command names retain their meanings.
3. Implement a Live2D adapter for that plugin and a sprite adapter for static
   images. Separate PNGTuber animation calculations from Canvas2D drawing, then
   apply the calculated transforms, visibility and sprite frames to Pixi sprites.
   Preserve the current converted model format and supported animation behavior.
4. Extract reusable import/conversion code from the widget fork into the paths
   above, keeping stored model packages readable. Update asset preparation and
   tests, then retire the iframe entry and old rendering path after parity checks.

Pixi and its Live2D integration would be npm dependencies, not another submodule.
The existing widget submodule is retained during migration. Removing that Git
dependency is a subsequent cleanup once no website code imports from it.
Floating-window integration remains a separate design task.

## Publishing the two repositories

The website build copies the widget's checked-in `dist/` output; GitHub Pages
needs neither a Python backend nor a Cubism SDK installation to serve it.
When publishing these changes, commit and push the fork's source and generated
`build/`/`dist/` files first. Then commit the website changes with the updated
`live2d-widget` submodule revision. A website commit cannot publish uncommitted
files inside the submodule. No commits or pushes are performed by this feature.
