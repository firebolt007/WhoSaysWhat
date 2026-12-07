# Layered PNGTuber proof of workflow

For the browser-side Python import experiment, see
[PNGTUBER_PYODIDE.md](PNGTUBER_PYODIDE.md).

Work is on `feat/layered-pngtuber` in both this repository and the widget fork.
The widget remains self-contained: `initWidget(config)` has the same public API.
Implementation changes live in the fork; website model registrations and model
assets live here. No subtitle pipeline changes are required.

## Why the renderer lives in the fork

`ModelManager` selected and managed Cubism directly. A website wrapper around an
unchanged widget would still have to bypass that manager and coordinate its
canvas, tools and event listeners. The small internal renderer boundary keeps
those decisions together. There is no new public controller object.

The fork owns loading, rendering and toolbar capabilities. The website owns its
model registrations and artwork. This leaves the integration at two clear
places when merging upstream: model loading and capability-aware tools. Message
changes preserve existing strings and add an optional emotion field.

The Canvas implementation adapts the layered renderer and offline importers from
[N.E.K.O at a pinned revision](https://github.com/Project-N-E-K-O/N.E.K.O/tree/683d484f5645efb7ac7e92eb8c119230352a07da).
This avoids writing format parsing and physics from scratch. Its application UI,
audio, API and global shortcuts are excluded. Mesh support in that revision is
also excluded from this first implementation. This is an adaptation, not a full
port or a claim of compatibility with every PNGTube-Remix export.

## Using the original demo

`app/config/widget-models.json` appends the original geometric layered demo to
the widget's existing Live2D models. Build and preview:

```sh
npm run build
npm run preview
```

Use the existing switch-model toolbar button to reach **Layered PNGTuber demo**.
The initial Live2D model list and messages are preserved. Switching to the demo
shows a structured line carrying `emotion: "happy"`.

Models and browser preferences are remembered in local storage. For a fresh
selection, remove `modelId` and `modelTexturesId` in DevTools and reload.

## Converting a model offline

The converter runs on your computer. GitHub Pages only receives static files;
Python and Pillow are not needed on the server or by visitors.

```sh
python3 -m venv .venv-pngtuber
.venv-pngtuber/bin/pip install -r live2d-widget/pngtuber/requirements.txt
.venv-pngtuber/bin/python live2d-widget/pngtuber/convert.py /path/to/character.pngRemix app/public/models/my-character
```

The output directory must be empty. `.save` input is also accepted. Keep any
external `.save` layer assets with the source file so its importer can find them.

Add an entry to `app/config/widget-models.json`:

```json
{
  "name": "My layered character",
  "paths": ["./models/my-character/model.json"],
  "message": {"text": "Hello!", "emotion": "happy"}
}
```

Paths in the model list are relative to the webpage. Paths inside a model's
JSON/metadata are relative to those files. This also works under a GitHub Pages
repository prefix.

The converter emits model JSON, layered metadata and losslessly optimized PNGs.
It deduplicates identical PNGs, strips absent metadata fields, and excludes raw
source copies and flattened idle/talking previews. It preserves pixel dimensions
and geometry. It does not turn a layered model into image swapping.

## Messages and optional capabilities

Existing strings/string arrays continue to work. A selected message may also be
`{"text":"Hello!","emotion":"happy"}`. For example, put such a record in
`message.tapBody` in a website-owned tips configuration. Accepted visible lines
start silent mouth pulses; when that line expires the mouth closes and the
emotion returns to neutral. Existing message priorities and markup remain intact.

Emotion mappings require an explicit mapping or recognizable source state label.
Costume order is not treated as evidence of an emotion. Models without a mouth
or supported emotion simply ignore those hooks. No microphone is requested.

The internal renderer interface defines loading, destruction, snapshots and
optional mouth/emotion/state/visibility-action methods. Visitor buttons for
states and show/hide actions are reserved, **not implemented** in this phase.
The current PNGTuber adapter supports automatic emotion selection and a temporary
click state only if the imported state is named `click`.

`tools` may include `"separator"`. Leading, trailing and redundant separators are
omitted when adjacent tools are unavailable. The original toolbar layout stays;
photo and quit work for both renderers. PNGTuber has no texture-switch button.

## Building fork changes

The website copies the fork's committed `dist` artifacts. Editing `src` alone
does not update those artifacts. Follow the fork README to install its build
dependencies and Cubism SDK for Web 5-r.4 (including Core type declarations), then:

```sh
npm --prefix live2d-widget run build
npm run build
```

The SDK source remains ignored, as in the existing fork. Retain all notices in
generated artifacts. `prepare-live2d.mjs` publishes the additional Apache license
and third-party notices alongside the widget.

Before deploying, commit and push the fork's source and distribution on its
feature branch, then commit the submodule reference and website files here.
The parent reference can only identify a **committed** fork revision. Nothing is
pushed automatically by this work.

## Verification

```sh
.venv-pngtuber/bin/python -m unittest discover -s tests -p test_pngtuber_converter.py -v
node --test tests/pngtuber-core.test.mjs
```

The test inputs in `tests/fixtures/pngtuber/` contain original CC0 geometric
artwork. `scripts/create-pngtuber-fixture.py` writes the raw Godot Variant
`.pngRemix` fixture and the JSON `.save` fixture. The Remix fixture is generated
from the format, **not saved by the native editor**. It proves this converter's
binary-input-to-browser path, not arbitrary real-world package compatibility.

Browser checks use `tests/pngtuber-browser.mjs`, Playwright Core and an installed
Chrome. Install the test helper outside the project if desired:

```sh
npm install --prefix /tmp/wsw-browser-tools playwright-core
node tests/pngtuber-browser.mjs --playwright /tmp/wsw-browser-tools/node_modules/playwright-core/index.mjs
```

Start the preview server first. Use `--chrome /path/to/chrome` on other systems.
The test overrides messages/model order only in its isolated browser, leaving
production settings unchanged. Evidence is written to
`/tmp/whosayswhat-pngtuber-evidence/` by default. It checks idle/hover/click lines,
alpha hit testing, emotion and mouth hooks, layer movement, tool visibility,
separators, photo, quit/restore, and switching through Cubism models.

Actual local results for this implementation:

- Fork TypeScript/Rollup build and website typecheck/production build passed.
- Four converter tests and two emotion-mapping tests passed.
- Chrome rendered the layered demo and displayed idle, opaque-hover and click
  messages. Transparent pixels did not trigger character events. Happy cheeks
  and silent mouth pulses appeared, then reset when the line ended.
- Photo download and quit/restore passed. The removed PNG renderer stopped
  updating its detached canvas. Cubism 2 and Cubism 5 rendered after switching;
  switching back to PNGTuber passed without JavaScript errors.
- The optional Plus fixture rendered with distinct body, head, eye and mouth
  positions. Its ten costume slots did not cause guessed emotion mappings.
- Screenshots were opened and inspected. The original Remix demo's runtime
  JSON and PNGs total 26,803 bytes, excluding its short artwork README.

Cubism 5 verification used the official SDK's Hiyori sample files downloaded
locally and routed into the isolated browser at their original URLs. No SDK
sample files were added to the website. The helper accepts `--hiyori-assets`
for that directory and `--plus` for a separately converted Plus fixture.

## Limits

- Rigid layers; no mesh deformation, Godot editor timeline, or full clipping parity.
- Source keyboard shortcuts are metadata only; no global model key listeners.
- State/show-hide toolbar controls are deferred.
- Physics and mouse-follow are an adaptation of N.E.K.O, not a claim of exact
  PNGTube-Remix/Godot behavior for all packages.
- Newer format revisions and editor-authored exports need further real-model
  verification. No N.E.K.O YUI artwork is published or included.

See the fork's `THIRD_PARTY_NOTICES.md` for the pinned N.E.K.O source and license.
