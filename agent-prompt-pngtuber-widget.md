# Task: support layered PNGTuber models in my live2d-widget setup

## What I want
My website already embeds **live2d-widget** (a fork of stevenjoezhang/live2d-widget) as a **git submodule**. Look at my project first to see how it is wired in.

I want the same widget to also show **layered PNGTuber models**, alongside Live2D (Cubism) models.

Requirements:
- Keep what I like about the widget: the **toolbar** (including its separator lines) and the **speech-bubble lines** (`waifu-tips.json`, hover/click/idle messages).
- **Layered** PNGTuber models are the point. Plain image swapping is not needed: I can do that without any PNGTuber pipeline. The main source format is PNGTube-Remix (`.pngRemix`); PNGTuber Plus (`.save`) is nice to have.
- Live2D support stays.
- The site is **static on GitHub Pages**. No server code.
- **No voice for now.** A mouth that moves while a line is shown is fine.
- Tools can differ per model type. If a model has no use for a tool, hide the tool.

## What I found so far (verified, but check it yourself)
- **live2d-widget's `ModelManager`** (`src/model.ts`) is hard-wired to Live2D. The rest of the widget (toolbar, bubble, lines) is renderer-independent: it only reacts to `live2d:hoverbody` / `live2d:tapbody` events and reads `canvas#live2d` for the photo tool.
- **Project N.E.K.O** (github.com/Project-N-E-K-O/N.E.K.O, Apache-2.0) has a working layered PNGTuber renderer in `static/pngtuber-core.js`. It is plain JavaScript using Canvas 2D: rigid layer images with motion rules (blink, breathing, springs/physics, mouse-follow, states, emotion mapping).
  - It ran standalone in a headless browser with two small global shims.
  - It is full of N.E.K.O-specific code to strip: its own UI, API calls, drag and zoom, and global keyboard shortcuts.
- **N.E.K.O's importers** (`main_routers/pngtuber_importers/`, Python, standard library + Pillow only) convert `.pngRemix` and `.save` files into a static folder: model JSON + metadata JSON + layer PNGs. So Python can run **once, offline**, and the browser does all the rendering.
- **Known limits:**
  - No mesh deformation at runtime.
  - The source formats have no hit areas. Mouse-follow carries over; a click reaction exists only if a state is named `click`.
  - Converting a raw `.pngRemix` from start to finish has not been tested.
  - One converted N.E.K.O model is about 29 MB, so the size needs attention.
  - N.E.K.O's bundled YUI models have no stated licence: test with them locally only, never publish them.
- **Licences:** the widget is GPL-3.0-or-later; N.E.K.O is Apache-2.0. Apache-2.0 code can go into a GPLv3 project if notices are kept.

## Proposed approach (a suggestion: evaluate it, improve it, or argue for something better)
- Core idea: **a PNGTuber model should be an object with the same API as the Live2D model, as far as the widget is concerned.** The widget (toolbar, lines, drag) shouldn't know or care which kind is loaded. "Same API" means the small surface the widget actually uses, not Live2D's full API: PNGTuber has no motions or parameters, and doesn't need them.
- Put a small **renderer interface** between the widget and the model: load, destroy, snapshot, optional abilities (variants/states, emotions, show-hide actions, mouth flap), and hover/tap events. These abilities work at two levels:
  - **Buttons the visitor clicks:** variants/states and show-hide actions. The toolbar shows a button only if the model has the ability.
  - **Hooks the widget calls automatically:** emotion (when a line carries one) and mouth flap (while a line is shown). They have no button. If a model lacks one, the widget skips it silently.

  Wrap the existing Live2D code as one implementation. Note that the widget's Live2D code today only exposes variants (Cubism 2 textures). Emotions (expressions) and mouth flap (mouth parameter) exist in the Live2D format, but would need new wiring, so they're optional for the Live2D side. Port a trimmed `pngtuber-core.js` as the other.
- Pick the renderer from the model file (e.g. `model_type: "pngtuber"`).
- PNGTuber hover/tap: hit-test against the canvas pixel's transparency. Clicking can also show the model's `click` state.
- Model shortcuts (show/hide toggles) become toolbar actions, not keyboard listeners.
- Lines can optionally carry an emotion. The mouth moves while a line is visible.
- An offline `convert.py` wraps the importers and compresses the output.

Questions I'd like you to think through:
- Should the changes live in my fork of the submodule (and I update the pointer), or in my site as a wrapper/plugin around an unchanged widget? What keeps future upstream merges easiest?
- Is porting N.E.K.O's renderer the right base? Or is there a simpler or better-maintained web runtime for PNGTube-Remix models, or a cleaner way to write the layered renderer from scratch with N.E.K.O as reference?
- Is the renderer interface the right size, or over-engineered for my use?

## Scope of the first step
The first step is to prove the workflow works end to end, not to build every feature.
- **Must work:** a layered PNGTuber model shows in the widget, and the **lines in the bubble** work with it: idle, hover and click lines, triggered from the PNGTuber character the same way they are from Live2D.
- **Buttons (variants/states, show-hide actions):** define them in the interface so they can be added later. Don't implement them now. Existing tools that already work (e.g. photo, quit) can stay as they are.
- **Hooks (emotion, mouth flap):** implement a minimal version, just enough to confirm the connection works. For example, the mouth flaps while a line is shown, and one line with `"emotion": "happy"` switches the state. No polish.

## How to work
- Start by reading my project and both repos. Understand the architecture. Then tell me your plan, including where you disagree with the proposal above. Try to implement the minimum version but with all the interface open. and be very careful when you need to change the things not related to animation. 
- Verify by actually running things: render in a browser and look at screenshots. Don't assume. The live2d part is verified already and works. Now the change happens on a new branch.
- At the end, tell me what works, what was verified and how, and what is still open.
