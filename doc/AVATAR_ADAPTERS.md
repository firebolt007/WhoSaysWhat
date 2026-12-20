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

Register developer-provided code in `app/src/avatar/formats.ts`:

```ts
avatarFormats.register(myFormatAdapter);
```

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
| Image | None for a single picture | breath, inflate, elastic, shock wave, explosion, shatter, No deformation |

Images now use the existing `ImageAvatarModel` implementation, not a plain Sprite.
Its motion presets deform the mesh, animate the portrait, or add temporary
particles and image fragments; they do not generate facial expressions.
Reactions play once, then return to breathing. Inflate snaps outward, holds for
about 2.7 seconds with a small wobble and bob, and settles without an inward pinch.
`shockwave` is the stored ID for the displayed label **shock wave**. `null` restores the imported preset (Breath unless configured).
Previously stored Puppet, Float and Jelly presets fall back to Breath.
Images do not follow the pointer or react to speaking. `none` disables all image motion effects. If a spritesheet was supplied via
`ImportOptions.imageAnimation.spritesheet`, frame playback remains independent of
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
The stage's existing outer ring switches between the two lists when both exist;
image models use that ring for motions. Emoji icons remain arbitrary stable IDs.
Hover/focus previews; click saves. Leaving or closing restores the saved selection.

Each `collection.avatars.lines[uuid][characterId]` stores `stateByModel` and optional
`motionByModel`. Switching models preserves both selections for each model. The
same UUID in another collection has independent values. Model, expression and
motion selections inherit along collection order for the same character. A model
change resets inherited expression/motion values unless that line has its own
saved choices. Missing map entries inherit; explicit `null` entries restore the
model default and propagate that reset. Older string-only backups and backups
without motion preferences remain valid. Deletion clears both maps.
The library lazily discovers missing choices in old stored models when selected.
The standalone developer preview retains its legacy expression-only controls;
the new motion UI is in the reader, as requested.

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
  avatar-ui/
    picker.ts      model, expression and motion controls
    stage.ts       persistent reader scene and temporary previews
    import.ts      upload form, using registry extensions
```
