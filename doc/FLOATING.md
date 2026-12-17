# Independent floating avatar

A character can be detached from the reader with a mouse drag. The reader keeps
its saved line appearances; the floating window has its own temporary selection.
The implementation uses the existing Pixi adapters for Live2D, PNGTuber and images.

## Interaction

1. Press the mouse on a character portrait in text or stage reading mode.
2. Moving 8 CSS pixels starts a thumbnail preview. Pull 20 CSS pixels beyond the
   portrait bounds to request PiP. Escape or releasing before detachment cancels.
3. The native window opens. Only after its initial model loads does the reader
   hide that character's avatar. Reading and other website avatars continue.
4. Hover or focus inside PiP to reveal the compact overlaid model selector and
   upload control. Click the character (or press Enter/Space while focused) for
   a random native expression/state or supported motion. PNGTuber baseline is
   included so a model with one additional state can return to baseline.
5. Close using the native ×. The reader resolves the current line again; floating
   choices never overwrite the reader's model, expression or motion settings.

The compact PiP uploader accepts self-contained model archives and source files.
For a JSON model needing a companion folder, use the website's full import form
and then select the resulting shared model in PiP.

The initial floating selection is copied from the reader's resolved appearance.
After opening it does not follow line changes. Switching models remembers choices
for each model within this floating session. Model files/catalog are shared, so
uploads appear in both views; the selections remain independent. A deleted active
model falls back to the character initial. Closing discards the floating session.

There is one floating character at a time; detaching another replaces it. The
reader still supports two avatars on its own canvas, excluding the floating
character. If a later line uses two other characters, both can remain on the
website while the detached character stays in PiP. There is no global two-avatar
limit across windows.

## Ownership and code

```text
app/src/
  main.ts                 bindAvatarDrag(), reader exclusion and close restoration
  floating/
    types.ts              FloatingAvatarState and AvatarSelection
    controller.ts         window lifecycle, independent selection and reactions
    view.ts               DOM created in the PiP document, no reader overlays
    style.css             compact PiP layout
  avatar/scene.ts          shared renderer implementation, target-window frame clock
```

`FloatingAvatarController.open(character, selection)` requests the native window
before awaiting any model work. `isFloating(characterId)` derives location from
that controller's state; no extra flags are added to character data or model
packages. `selectModel()` validates ownership. `getState()` returns a copy.
The controller holds actual Window/GPU handles privately, and subscribes to model
library changes. A generation counter cancels stale opening, and per-selection
revisions discard stale loading results. Closing unregisters input listeners,
stops frame callbacks and releases the floating scene before restoring the reader.

The controller uses `AvatarScene` directly, avoiding a second format dispatcher.
The scene continues to load packages through the shared avatar registry. Its
`playMotion()` operation deliberately permits replaying a selected one-shot clip.

PiP uses a separate canvas so another character can stay in the reader canvas.
The PiP window's requestAnimationFrame drives its supplied Pixi ticker; this
continues independently of the opener's rendering loop. The engine's Live2D
Automator starts a supplied ticker when attaching a model; the scene stops that
extra automatic loop after loading and continues with the PiP-owned frame loop.
Pixi global pools remain available when either scene closes; destroying one
renderer must not invalidate another renderer's global pooled resources.

The lavender background, bottom-aligned proportional model and hover/focus toolbar
borrow layout ideas from `feat/floating-window`. Old waifu controllers, toolbars,
iframe messages and model-specific Pio/Hiyori configuration are not reintroduced.
There is no custom return button. Floating controls use their own document and
never mount the website's global overlays inside PiP.

## Browser limits

Document PiP requires a supporting desktop browser, HTTPS/localhost, the top-level
page and transient user activation. Detachment requests PiP during the active
mouse gesture, without awaiting assets first. A long pause after pressing may
expire activation; a rejected request leaves the reader avatar intact.
The browser determines initial window position and may clamp its size. This is a
web detach gesture, not a native desktop-window drag following the cursor outside
the browser. Native title-bar dragging moves the opened window. Closing the
originating page ends the floating session. The native window is opaque even
though the character canvas has transparent pixels.

## Checks

```sh
npm run typecheck
npm run test:frontend -- app/tests/floating.spec.ts
AVATAR_LIVE2D=/path/to/model.zip npm run test:frontend -- app/tests/floating.spec.ts
```

Floating tests use headed installed Chrome so native PiP and actual opener-window
minimization can be checked. These desktop-specific tests are skipped when `CI`
is set; the normal reader/rendering checks remain available for headless CI. They cover independent model/state changes, preserved
reader preferences, native closing, restoration, cancellation, rejected opening
and changing rendered pixels while the main Chrome window is minimized. The
optional real Live2D check imports a local archive into PiP and verifies pixels,
expression controls and reader restoration. No private model artwork is committed.
