# Avatar adapters and motion choices

The engine provides `untitled-pixi-live2d-engine/avatar` (also documented in its
own [adapter guide](../untitled-pixi-live2d-engine/AVATARS.md)). One registered adapter
imports its format (when needed), describes its choices, and creates a Pixi object.
The website keeps character identity, collection/line policy, controls and storage.
All displayed models share one Pixi application, canvas and ticker. Renderer modules
load only when creating an instance, so the text reader can open the catalog without
loading rendering code.

## Interface

```ts
interface AvatarAdapter {
  format: string;
  extensions: readonly string[];
  choices(data: ModelPackage): AvatarChoices | Promise<AvatarChoices>;
  create(data: ModelPackage, context: AvatarCreateContext): Promise<AvatarInstance>;
  importModel?(file: File, options: ImportOptions): Promise<ModelPackage>;
}
interface AvatarChoices {
  expressions: { id: string; label: string }[];
  motions: { id: string; label: string }[];
}
interface AvatarInstance {
  view: Container;
  width: number;
  height: number;
  presentation?: 'portrait' | 'framed' | 'full';
  readonly supportsMouseTracking?: boolean;
  setExpression?(id: string | null): void | Promise<void>;
  setMotion?(id: string | null): void | Promise<void>;
  setEffect?(id: string | null, options?: AvatarEffectOptions): void;
  setSpeaking?(speaking: boolean): void;
  setReducedMotion?(reduced: boolean): void;
  focus?(x: number, y: number): void;
  clearFocus?(): void;
  destroy(): void;
}
```

`AvatarCreateContext.ticker` belongs to the scene. The Live2D adapter additionally
uses its `loadLive2D` hook: the website loads the external Cubism Core scripts,
registers the original engine plugin and returns the SDK module. PNGTuber and
image adapters can load without Cubism Core. Rendering code never reads collection
IDs or line UUIDs. The scene owns positioning, scale, clipping and replacement.

`ModelPackage` retains `kind`, `entry`, `files` (path + Blob), `emotions` and
`warnings` for existing stored models and the standalone preview. `version: 1`
is added by registry imports; packages without a version remain accepted.
The old `emotions` field means source expressions/states, not emotion categories.
Additional adapters use their own stable `kind` string. Keep package contents
structured-cloneable; parse format-specific configuration from the entry file.
When the library hands a package on, it also writes the model's owner into it
(`characterId`; the app's `ModelPackage` in `avatar/types.ts`), never stored, so
a format can offer choices by owner: an image offers its owner's states.

Register developer-provided code in `app/src/avatar/formats.ts`:

```ts
avatarFormats.register(myFormatAdapter);
```

`formats.ts` builds the registry from the engine's `live2dAdapter` and
`pngtuberAdapter`, the site's own `imageAdapter` (`app/src/image/adapter.ts`,
which wraps the engine's) and the chibi. It does not use the engine's
`createAvatarRegistry()`, which already registers the engine's image adapter: a
format can be registered only once.

The library, scene and upload file filter all use this registry. Custom adapters
can provide `importModel` for a dedicated extension; the existing shared importer
handles JSON packages, ZIP/RAR extraction and Python conversion. A custom format
inside an archive needs importer recognition as well; registering an extension
alone does not teach the shared archive importer a new manifest format. GIF
playback would require a real GIF decoder adapter; accepting `.gif` as an image
currently loads its still texture, not a decoded animation timeline.

The adapter must only list choices it implements, release its owned GPU/file
resources in `destroy`, and avoid independent rendering loops. Returning a Pixi
`Container` lets a future format join the existing two-character scene without
new scene or picker branches. No GIF adapter is added in this change.

## Expressions versus motions

| Format | Expressions / source states | Motions |
| --- | --- | --- |
| Live2D | Manifest expression names | Manifest motion groups and indexes |
| PNGTuber | Imported source states (`state:1`, etc.) | None currently; normal physics, blink and speaking continue |
| Image | Its owner's psychological states (`usercustomed`, `katsura` or `takasugi`; `app/src/image/states.ts`) | None |
| Chibi | The face words it draws (`app/src/chibi/adapter.ts`): those that are also picture states, named and ordered like them, then 犯困 (`sleepy`); a group chibi only 犯困 | None |

Images use the engine's `ImageAvatarModel`, not a plain Sprite, through the site's
own `imageAdapter`. A state is played as an engine motion preset (its base motion,
which changes mesh vertices) plus an optional effect on top (`setEffect`: hop,
swell, sink and so on); neither invents a character rig or facial expressions.
`null` (默认) restores the imported preset (breath unless configured) and removes
the effect. Stored packages that still name Puppet, Float or Jelly read as breath.
The app draws the state's other two layers: its symbol inside the picture
(`app/src/image/symbols.ts`, beside the head or on the chest) and its
background behind the picture's slot on the stage
(`app/src/image/backgrounds.ts`, drawn by `avatar/scene.ts` from the
instance's `background`). On the backstage an image also takes a pose's face
word (`Poseable`, `app/src/avatar/faces.ts`): the face's movement plays
instead of the expression while it lasts, and the backstage draws the face's
symbol and background beside the model.
A chibi's expression is one of its face words, drawn as its eyes and mouth.
A pose's face (the backstage) wins over it; the expression shows while the
pose has none, and always in the reader and the floating window, which set
no pose.
An image no longer reacts to speaking or follows the pointer. If a spritesheet
was supplied via `ImportOptions.imageAnimation.spritesheet`, frame playback
remains independent of
mesh presets; `none` is not a frame-pause button. The upload UI does not yet expose
spritesheet grid configuration. `setReducedMotion(true)` resets and pauses both.

Live2D motion IDs encode group and index, for example `motion:TapBody:0`.
Selecting a motion starts that source clip; its native loop metadata applies.
Selecting default stops the selected clip and allows normal engine idle behavior.
Expressions and motions have separate controls and saved values. A clip may still
animate facial parameters itself; independent controls cannot guarantee that all
source assets combine visually. Motion audio is not enabled by this interface.

## Reader UI and saved values

The normal picker lists **状态 / 表情** and **动作** separately when available.
A model shows only the groups its adapter lists: an image and a chibi have
状态 / 表情 only, so they show no 动作.
The stage's existing outer ring switches between the two lists when both exist;
image models use it for their states. Emoji icons remain arbitrary stable IDs,
except an image's states, which carry their own icons.
Hover/focus previews; click saves. Leaving or closing restores the saved selection.

Each `collection.avatars.lines[uuid][characterId]` stores `stateByModel` and optional
`motionByModel`. Switching models preserves both selections for each model. The
same UUID in another collection has independent values. Model, expression and
motion selections inherit along collection order for the same character. A model
change resets inherited expression/motion values unless that line has its own
saved choices. Missing map entries inherit; explicit `null` entries restore the
model default and propagate that reset. Older string-only backups and backups
without motion preferences remain valid. Deletion clears both maps.
An image writes no `motionByModel`; entries older versions saved for images are
ignored.
The library lazily discovers missing choices in old stored models when selected.
The standalone developer preview retains its legacy expression-only controls,
which now list an image's states too (a demo character gets `usercustomed`); the
motion UI is in the reader.

## Files

```text
untitled-pixi-live2d-engine/src/
  avatar/          adapter contracts, registry, built-in adapters, choice discovery
  image/           image mesh/spritesheet implementation and configuration
  pngtuber/        layered renderer and Python converter bridge
  import/          shared package, assets and archive importer
app/src/
  avatar/
    formats.ts     application registry; register future adapters here
    scene.ts       one Pixi canvas; routes common adapter operations
    library.ts     imported/site model catalog, files and discovered choices
    appearance.ts  pure per-collection/line selection and resolution
    repository.ts  IndexedDB storage
  image/
    adapter.ts     the site's image format: the owner's states as expressions
    states.ts      the designed states and the sets that pick from them
  avatar-ui/
    picker.ts      model, expression and motion controls
    stage.ts       persistent reader scene and temporary previews
    import.ts      upload form, using registry extensions
```
