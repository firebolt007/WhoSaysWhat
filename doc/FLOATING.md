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
   upload control. The character lives by the backstage's rules
   (BACKSTAGE_BEHAVIOUR.md §2.8b), in place: it stands, sits, dozes, sleeps
   and hops, but never walks or uses a place; with the pointer over it, it
   pauses. Click it (or press Enter/Space while focused) for a reaction from
   the backstage's reaction table (§2.8c): a face (its symbol and background
   beside the model), a hop, a line, or a motion of the model. A line shows
   in a bubble under the toolbar, in the backstage's line languages, without
   a link to its source. A passing face or expression returns to the
   window's own choice, not the model's default.
5. Close using the window's × (or the native close). The reader resolves the
   current line again; floating choices never overwrite the reader's model,
   expression or motion settings.
6. 「透明」 in the toolbar makes the window's background the desktop behind it.
   It first explains that this shares the whole screen (the page can see the
   entire monitor, used only on this computer to draw the background, never
   uploaded or kept), then 「共享屏幕」 opens the browser's picker. While the
   screen is shared, 「停止共享」 stays visible in the window. The browser has
   to leave the floating window out of the shared screen; when it doesn't (the
   usual case on macOS), or with several monitors, the window keeps its solid
   background and says why. In Chrome and Edge it also says which
   `chrome://flags` (`edge://flags`) settings to change: "Exclude
   Picture-in-Picture windows from screen capture" Enabled, and in Chrome
   "Use ScreenCaptureKit picker for stream selection" Disabled, then a full
   restart. It names the visitor's browser version (PipThrough's
   `browserInfo()`), or leaves it out when unknown.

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

A group figure (CHARACTER_PAGE_V2 "Group mode") floats too, dropped on the
lantern: by its group's id, with the group's models (the stacked chibi by
default), the group's 台下 lines and the reaction table's rows for everyone.
Its two members leave the veranda with it and the roster marks them
「浮窗中」; when the window closes each comes back on its own. Deleting the
group, hiding or deleting a member, or sending a member on stage closes the
window. The reader stage still shows the members.

## Ownership and code

```text
vendor/pipthrough-0.0.0.tgz   PipThrough (source: ~/PipThrough): the window, its
                              background and screen sharing ("file:" dependency)
app/src/
  main.ts                     bindAvatarDrag(), reader exclusion and close restoration
  avatar-ui/floating.ts       FloatingAvatarController: the content, its independent
                              selection, one figure driven by figures/ (its
                              state machine and reaction table), 「透明」
  avatar-ui/floating.css      compact layout, brought inside the content
  avatar-ui/floating-hints.ts the flags to change after 「透明」 fell back, from
                              `browserInfo()` (messages only)
  avatar/scene.ts             shared renderer implementation, target-window frame clock
```

PipThrough opens and closes the Document PiP window, moves our content element
into it and back, draws the window's background (a solid lavender, or the
desktop behind it while the screen is shared) and adds its own close button. It
copies no stylesheets, so the content carries its own `<style>`. Its phases
drive the window's state: idle (after either window closes or the page is left)
ends the floating session; requesting, checking and running show 「停止共享」;
plain after a failed check shows the reason.

`FloatingAvatarController.open(character, selection)` calls PipThrough's
`open()`, which requests the native window before awaiting anything, inside the
drag's activation. The Pixi scene is created after the content has moved into
the window, so it runs on the window's own animation frames. A click inside the
window (「共享屏幕」) counts as the page's user action for `startCapture()`:
Chrome passes activation from the PiP window to its opener, and the request
stays with the main page's frame, which owns the window. `isFloating(characterId)` derives location from
that controller's state; no extra flags are added to character data or model
packages. `selectModel()` validates ownership. `getState()` returns a copy.
The controller holds actual Window/GPU handles privately, and subscribes to model
library changes. A generation counter cancels stale opening, and per-selection
revisions discard stale loading results. Closing unregisters input listeners,
stops frame callbacks and releases the floating scene before restoring the reader.

The controller uses `AvatarScene` directly, avoiding a second format dispatcher.
The scene continues to load packages through the shared avatar registry. Its
`playMotion()` operation deliberately permits replaying a selected one-shot clip.
The scene uses free placement, as the backstage does: the controller fits the
model to the window (a picture on its visible bottom edge), places it at one
point above the bottom and poses it each frame. The figure's rules are the
pure functions of `figures/` (`update`, `reactionTo` through it, `poseOf`,
`marksOf`); only `dispatch` changes its state. Drawing them for one figure
(the face's marks, the bubble) is the controller's own copy of what
`home/scene.ts` does for the veranda: `BackstageScene` keeps veranda state
in private methods and is not called. Lines come from main.ts
(`quotes.draw(id, "both")`), with the backstage's language setting.

PiP uses a separate canvas so another character can stay in the reader canvas.
The PiP window's requestAnimationFrame drives its supplied Pixi ticker; this
continues independently of the opener's rendering loop. The engine's Live2D
Automator starts a supplied ticker when attaching a model; the scene stops that
extra automatic loop after loading and continues with the PiP-owned frame loop.
Pixi global pools remain available when either scene closes; destroying one
renderer must not invalidate another renderer's global pooled resources.

The toolbar stays clear of PipThrough's close button in the top-right corner.
There is no custom return button. Floating controls live in their own content
and never mount the website's global overlays inside PiP.

## Browser limits

Document PiP requires a supporting desktop browser, HTTPS/localhost, the top-level
page and transient user activation. Detachment requests PiP during the active
mouse gesture, without awaiting assets first. A long pause after pressing may
expire activation; a rejected request leaves the reader avatar intact.
The browser determines initial window position and may clamp its size. This is a
web detach gesture, not a native desktop-window drag following the cursor outside
the browser. Native title-bar dragging moves the opened window. Closing the
originating page ends the floating session. The window is opaque: 「透明」
only copies the shared screen behind it into the background (no click-through,
a slight lag, one monitor at 100% zoom). It works only where the browser
leaves PiP windows out of screen capture: seen on Windows Chrome, and on macOS
Chrome only with two flags changed (see PipThrough's README).

## Checks

```sh
npm run typecheck
npm run test:frontend -- app/tests/floating.spec.ts
AVATAR_LIVE2D=/path/to/model.zip npm run test:frontend -- app/tests/floating.spec.ts
```

Playwright reuses a dev server already listening on port 4175; when one from
another checkout is running, the tests run against that checkout's code.

Floating tests use headed installed Chrome so native PiP and actual opener-window
minimization can be checked. These desktop-specific tests are skipped when `CI`
is set; the normal reader/rendering checks remain available for headless CI. They cover independent model/state changes, preserved
reader preferences, native closing, restoration, cancellation, rejected opening,
changing rendered pixels while the main Chrome window is minimized, a click's
reaction and line, a group figure floated from the lantern (its two off the
veranda and marked 「浮窗中」, both back on closing), and
「透明」 (the explanation first; a refused share keeps the solid background).
`floating-hints.spec.ts` checks the flag hints for each browser.
A live transparent background needs a person and a supporting setup: check it
by hand. The
optional real Live2D check imports a local archive into PiP and verifies pixels,
expression controls and reader restoration. No private model artwork is committed.
