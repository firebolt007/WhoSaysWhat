# Backstage behaviour: implementation guide

How to build what [BACKSTAGE_BEHAVIOUR.md](BACKSTAGE_BEHAVIOUR.md) decides:
where each piece of code goes, in which order, and when a step is done. The
design doc says what and why; where the two disagree, the design doc wins
and this guide is fixed.

The steps follow dependencies, not the order of the discussion. Read
[How it works](#how-it-works) first: it explains the pieces every step
touches.

## Working rules

- **One step at a time**, each about the size of v2 step 1a. Do not start
  the next step inside the current one.
- **Track progress.** After each step, update its entry under 7b in
  `local/implement_progress.md` (what changed, tests run, results).
- **Commits need approval** (`AGENTS.md`): prepare the change and its
  checks, summarise them, ask before committing.
- **Rules stay pure.** Nothing under `app/src/figures/` imports Pixi or
  touches the page. Randomness comes in as a function; times in
  milliseconds, distances in scene pixels.
- **Respect the roles** (below). `update` is the only place a state
  changes.
- **Leave the engine package alone.** `untitled-pixi-live2d-engine` is not
  changed by any step here. Extensions are app-side, optional interfaces.
- **Reduced motion.** Every movement has a still version: nothing walks or
  bounces; arrivals and departures are short fades.
- **Tests.** `npm run test:frontend`. Pure rules in `app/tests/figures.spec.ts`
  and new spec files beside it; the page in `app/tests/home.spec.ts` and
  `app/tests/backstage.spec.ts`.
- **Names come from the [vocabulary](#vocabulary).** A new activity, pose,
  face, place or species is added there first, never invented inside a
  step.

---

## How it works

### Today

```
app.stage
 ├─ furniture Sprites (screen, table)     home/scene.ts furnish(); zIndex −10000
 ├─ figure (one per characterId)          home/scene.ts apply(): x, y, zIndex = feet y
 │    ├─ shadow Graphics                  home/scene.ts drawShadow()
 │    └─ root                             avatar/scene.ts pose(): lift, facing, lean
 │         └─ view                        avatar/scene.ts fit(): size, feet at origin
 │              └─ the model itself       made by an adapter
 └─ …
```

- **Figure.** One per character on the veranda. Its checked models all
  hang under the same figure, one at a time; a random model change replaces
  `root` and `view` and keeps the figure, its place and its state.
- **Adapter.** One per model format, shared by everyone: `chibiAdapter`
  (ours, `app/src/chibi/adapter.ts`) and `live2dAdapter`,
  `pngtuberAdapter`, `imageAdapter` (engine package). Registered in
  `app/src/avatar/formats.ts`. `adapter.create(data)` makes an **instance**:
  the model in `view`, with optional `setExpression`, `setMotion`,
  `setSpeaking`, `focus`.
- **Self-timed animation.** Every instance also animates itself from the
  shared ticker, whatever the figure does: chibi breathing, blinking and the
  speaking bounce; the image model's mesh breathing, sway and speaking
  squash; PNGTuber blinking and mouth layers; Live2D physics, breathing and
  motions. These run on the reader's stage too.
- **State.** `FigureState`: everything about one figure at one moment
  (x, y, facing, activity, elapsed, length, target, flags), plus `Voice`
  (time left on a line and a passing face). `home/scene.ts` keeps one per
  figure in `placed`.
- **Rules.** One state machine for all: `update(figure, event, context) →
  { body, voice, effects }`. The first argument is the current state; the
  result is the next. `update` keeps nothing itself.
- **Each frame** (`home/scene.ts` `tick`), for every figure:
  1. `dispatch(id, { type: "tick", dt })` → `update` → the new state is
     stored. Inside, `stepFigure` advances time or the walk; when an
     activity ends, `next()` rolls `FIGURE.chances` for the next one.
  2. `apply(id)` positions the figure and calls `avatarScene.pose(id,
     { lift, facing, lean })` from `lift(state)` and `lean(state)`.

  Clicks, the card, the cast and drags go through the same `dispatch`.

### After these steps

The skeleton stays: `tick` → `dispatch` → `update` (change) → `apply`
(draw). Three things are added.

1. **The behaviour table** (`figures/behaviour.ts`), one per species. When
   an activity ends, `next()` looks up the current activity's row instead
   of one global roll: where it happens (`at`), how long, what may follow
   with weights, and guards.
2. **Motion** (`figures/motion.ts`). `apply` calls `poseOf(state, voice,
   …)`, a pure function that translates the state into this frame's `Pose`; the phase
   (`in`, `loop`, `out`) and the step are worked out from `elapsed` and
   the distance walked.
3. **Places and the world.** Furniture and figures offer activities at
   places; a small room state (`world`) holds things like the bowl's food.
   The scene collects them each frame and passes them to `update` in the
   context; effects from one figure reach another through the scene.

### Outer layer and inner layer

`avatarScene.pose(id, pose)` applies a `Pose` in two layers, which add up:

| | Outer layer | Inner layer |
| --- | --- | --- |
| Where | `root`, in `avatar/scene.ts`; one implementation | Inside the model: `instance.setPose(pose)`, optional, per adapter |
| What | The whole model as one rigid piece: lift, lean, squash, flip, fade; a silhouette | Parts relative to the body: legs, arms, head, eyes, mouth; back view |
| Who has it | Every model | Models whose instance implements `setPose` (first: the chibi) |
| Reads | `lift`, `lean`, `squash`, `flip`, `fade`, `view` (for the silhouette) | `pose`, `gait`, `face`, `phase`, `progress`, `view` |

- **Additive by default.** Both layers always run. The outer layer gives
  every model the same body rhythm; the inner layer adds detail where the
  model can. Adding an inner layer to a model never changes its outer
  movement.
- **One owner per property.** The outer layer moves only `root`; the inner
  layer only parts; an instance's self-timed animation only what
  `setPose` does not touch. Two writers on one property, or two layers
  expressing the same movement (a double bob), is a bug.
- **Fallback where both can.** A back view is drawn by the inner layer if
  the instance declares it; otherwise the outer layer shows a mirrored
  silhouette. Later, an inner layer that does a property better (a mesh
  bend for lean, Live2D's body angle) may take that property over; the
  outer layer then skips it. Not built until such an inner layer exists.
- **Same frame.** `setPose` sets the parts at once when called; the
  instance's own ticker keeps only self-timed things (blinking,
  breathing), so the two layers are never a frame apart.

---

## Vocabulary

**Draft. Approve in step 3 before it goes into the types.** Names are
English and match the code.

| Term | Meaning | In code |
| --- | --- | --- |
| species | A kind of figure with its own tables: `character`, `cat` | `Species` |
| activity | What the body is doing | `Activity` |
| flourish | A short overlay that does not change the activity: `hop`, `look` | `FigureState.flourish` |
| pose | What the model is asked to show; falls back when it cannot | `Pose.pose` |
| view | `front` or `back` | `Pose.view` |
| phase | `in` → `loop` → `out` within an activity | `Pose.phase` |
| face | The chibi's eye and mouth shapes | `Pose.face` |
| voice | An off-stage line being said | `Voice.speaking` |
| way | How a figure arrives or leaves: `screen`, `poof`, `drop`, `stage` | `enter`, `exit` |
| place | A spot that offers activities, hosted by a piece or a figure | `Place` |
| world | Room state that belongs to no figure (the bowl's food) | `World` |
| behaviour table | Per species and activity: `at`, duration, next with weights, guard | `figures/behaviour.ts` |
| motion table | Per species and activity: pose, phase lengths, outer numbers, face override | `figures/motion.ts` |
| foot line | The y where a figure or a piece meets the floor; sets depth | `Piece.foot` |
| footprint | Where feet would be hidden by a piece; a free walk never ends there | `Piece.footprint` |

**Character activities.** Free: `idle`, `walk`, `sit`, `lie`, `sleep`;
at a place only: `fill` (bowl), `pet` (cat). Directed: `enter`, `exit`,
`stay` (beside the open card), `carried`; end: `gone`. Today's `drop`
becomes `enter` with way `drop`, `leave` becomes `exit`, `hop` becomes a
flourish.

**Cat activities.** `idle` (sitting), `walk`, `loaf`, `sleep`, `eat`
(bowl), `enter`, `exit`, `gone`.

**Poses.** Character: `stand`, `walk`, `sit`, `lie`. Cat: its own set,
named in its motion table. Chain: `lie` → `sit` → `stand`; `walk` →
`stand`.

**Faces (chibi).** `neutral`, `happy`, `surprised`, `closed`, `cross`.
Other models ignore faces; a click on them still picks from their own
expressions.

**Precedence.** The body overrides the face: `sleep` shows `closed`,
`carried` shows `surprised`; otherwise a passing face shows for its time,
then `neutral`; no blinking while `closed`.

**Half bodies.** `idle`; `walk` shifts along their line; `sleep` dozes in
place; `sit`, `lie` fall back to `idle`; places on their piece may offer
half-body activities later (peek, chin on the table).

---

## Order

| # | Step | Needs | Decisions waiting |
| --- | --- | --- | --- |
| 1 | [Split figures.ts](#step-1-split-figurests) | — | — |
| 2 | [Furniture as data, always present](#step-2-furniture-as-data-always-present) | 1 | — |
| 3 | [Vocabulary into the types](#step-3-vocabulary-into-the-types) | 1 | approve the draft |
| 4 | [Pose and the outer layer](#step-4-pose-and-the-outer-layer) | 3 | interruption rule |
| 5 | [Chibi standing figure in parts](#step-5-chibi-standing-figure-in-parts) | — | scarf; look approval |
| 6 | [Inner layer: walk and faces](#step-6-inner-layer-walk-and-faces) | 4, 5 | — |
| 7 | [Inner layer: sit, lie, back view; silhouette](#step-7-inner-layer-sit-lie-back-view-silhouette) | 6 | silhouette colour |
| 8 | [Arrivals and departures](#step-8-arrivals-and-departures) | 2, 4 | going on stage |
| 9 | [Behaviour table](#step-9-behaviour-table) | 3, 4 | — |
| 10 | [Places](#step-10-places) | 2, 9 | first places; capacity; half/full conflict |
| 11 | [World, interactions between figures, the bowl](#step-11-world-interactions-between-figures-the-bowl) | 10 | bowl position |
| 12 | [The cat](#step-12-the-cat) | 11 | cat details |
| 13 | [The stove and the room layout](#step-13-the-stove-and-the-room-layout) | 10 | layout; stove's use |
| 14 | [Reactions to the user](#step-14-reactions-to-the-user) | 9 | drag onto furniture |

Step 5 is independent and can run beside 1–4 (it has a review loop with
screenshots). Step 8 can come right after 4. Personality, needs,
persistence and an image inner layer are [later](#later), outside this
order.

Why this order: the split first, so every later step lands in its own
file; the room as data before anything uses furniture; names before the
code that uses them; the outer layer early, because it stops sliding on
every model at once; the inner layer after the chibi exists in parts; the
behaviour table before places, because places plug into it; the world and
the cat on top of places; reactions last.

---

## Step 1: Split figures.ts

**Goal.** Move `app/src/figures.ts` (784 lines) into a folder. Behaviour
unchanged.

| File | Takes |
| --- | --- |
| `figures/room.ts` | `ROOM`, `Stage`, `Area`, `isPortrait`, `areas`, `Piece`, `furniture`, `HalfSlot`, `halfSlots`, `halfLimit`, `cutAt` |
| `figures/size.ts` | `FIGURE_SIZE` (`width`, `height`), `figureScale`, `halfScale`, `sharedWidth` |
| `figures/machine.ts` | `Activity`, `FigureState`, `FIGURE` (spreads `FIGURE_SIZE`, so `FIGURE.width` still works), `cardWidth`, `spotFor`, `Avoid`, `avoidAround`, `RULES`, `Voice`, `silent`, events, effects, `Context`, `update`, `stepFigure`, `next`, placement and pin helpers, `pickReaction`, `speechLength`, `lift`, `lean` |
| `figures/index.ts` | Re-exports everything, so `../figures` imports keep working |

**Tests.** None change except import paths if needed.

**Done when** the diff is moves and imports only, and the suite passes.

**Done (2026-12-23).** `cardWidth` and `spotFor` went to `machine.ts`, not
`room.ts`: they need `FIGURE.card` and `sharedWidth`, and `room.ts` imports
nothing, so there is no import cycle. Suite: 158 passed, 24 failed, 1
skipped; the 24 fail the same way before step 1. Commit 5192081 took 冲田
and 坂本 out of `app/public/characters.json`, and those tests use them.
With the old list (`characters.json.old`) put back for the run, the
backstage, home, floating, avatars and reader specs pass.

---

## Step 2: Furniture as data, always present

**Goal.** The screen and the table are in the room on every visit, drawn
in depth order with the figures. Furniture becomes a table, so the stove
and the bowl are later one entry each. (Design §2.1.)

**Changes**

- `figures/room.ts`
  - `PIECES`: one entry per piece: `rect` (wide, portrait, as shares),
    `walk` (for cover pieces), `cover` (`"half"` if it hides half bodies:
    screen, table), `places` (empty for now).
  - `furniture(stage)` returns every piece, without the `halves` count.
    `halfSlots` takes only the cover pieces; slot assignment (screen,
    table, alternating) is unchanged.
  - `Piece` gains `foot` (`top + height`) and `footprint` (an `Area`: its
    x span, feet from its top to its foot; the screen's bounding box).
  - `Avoid` becomes a list of places kept clear: the pinned spot (centre
    and radius, as now) and the footprints. `pointIn` picks outside all of
    them when there is room, as now otherwise. Walks may pass through.
- `home/scene.ts`
  - `layout` calls `furnish(scene, furniture(stage))`; the halves stay in
    the layout key (slots depend on them).
  - `furnish` draws every piece from `PIECES`; drawings are looked up by
    kind (today `DRAWINGS`); no visibility toggling.
  - A piece's `zIndex` is its `foot`, replacing `DEPTH.furniture`. Floor
    figures keep `y`; half bodies `DEPTH.half + y`; carried on top. DOM
    actors use the same numbers.
  - Pass the footprints with the pinned spot wherever `avoid` goes today.
- `prototype/controls/controls.js` `furniture()`: drop
  `.slice(0, this.halfBodies.length)`; check both pieces show with no half
  bodies and the depth order looks right.

**Known limit.** A figure standing behind a piece can still be clicked
through it (its DOM actor covers the hidden part). Leave it.

**Tests**

- `furniture(stage)` returns both pieces in both compositions; `halfSlots`
  unchanged for 1–4 half bodies; seeded walk targets never inside a
  footprint.
- `home.spec.ts`: with only full bodies both pieces are drawn; a figure
  behind the table's foot line is under the table, one in front is over
  it. Update "a half-body model stands behind the folding screen…" if it
  assumes the furniture comes with the half body.

**Docs.** UI_IMPLEMENTATION_V2 "Half-body models" (both pieces always;
order by foot line; keep the alternating slots); the `DEPTH` comment and
the top comment of `home/scene.ts`; `prototype/README.md` if it implies
otherwise.

**Done when** both pieces show on every visit, depth looks right, no
figure comes to rest with hidden feet, and the suite passes.

**Done (2026-12-23).** As built, differing from the plan above:

- `PIECES` entries are `kind`, `rect`, `cover`, `walk`; no `places` field
  yet (step 10 adds it with its type). The table's cut is `TABLE_CUT`.
- `Avoid` stays the pinned spot only. The footprints travel beside it: an
  optional `footprints` argument on `placeFigure`, `enterFigure`,
  `stepFigure`, `clearOf`, and `Context.footprints` (empty for half
  bodies). `footprints(stage)` lists them.
- `pointIn`: outside the pinned spot and the footprints at the chosen
  depth; when that row has no room, outside the footprints only (hidden
  feet are worse than crowding), then the pinned spot only, then anywhere.
- `halfSlots` alternates over the cover pieces (`i % n`; n is 2 today).
- Test hook: `.backstage-layer[data-furniture]` lists each piece's kind,
  footprint (left top right foot) and depth.
- The prototype (git-ignored, local only): `furniture()` no longer slices;
  each piece's `z-index` is 100 × its foot share.

---

## Step 3: Vocabulary into the types

**Goal.** Fix the names before code uses them.

**Changes**

- Approve the [vocabulary](#vocabulary) draft; record it in
  BACKSTAGE_BEHAVIOUR.md.
- `figures/machine.ts`: `Species`; the `Activity` union with the new names
  (`sit`, `lie`, `enter`, `exit`; `fill`, `pet`, cat activities can wait
  for their steps); `drop` and `leave` stay as aliases until step 8, `hop`
  until step 4.
- `avatar/pose.ts` (new, generic, no import from `figures`): the `Pose`
  type and the pose, view and face name types.

**Done when** the lists are approved, recorded, typed, and the suite
passes.

---

## Step 4: Pose and the outer layer

**Goal.** No figure slides. Every model, of every kind, gets body language
from the outer layer. (Design §2.3.)

**Decision first.** When an event interrupts an activity (sent on stage
while sitting): jump straight to the new activity (A), or play a shortened
`out` of ~150ms first (B, recommended).

**Changes**

- `avatar/pose.ts`

  ```ts
  export interface Pose {
    lift: number; lean: number;
    squash: number;            // 1 at rest
    flip: number;              // 1 … −1; passes 0 while turning
    fade: number;              // 1 fully shown
    view: "front" | "back";
    pose: PoseName; phase: "in" | "loop" | "out"; progress: number;
    gait?: number;             // 0–1 step phase
    face?: FaceName;
  }
  export interface Poseable {
    poses: readonly PoseName[];
    views: readonly ("front" | "back")[];
    faces: readonly FaceName[];
    setPose(pose: Pose): void;
  }
  ```

- `avatar/scene.ts` `pose(id, pose)`: on `root`, `y = −lift`,
  `rotation = lean`, `scale.x = flip × (2 − squash)`, `scale.y = squash`,
  `alpha = fade`. If the instance is `Poseable` (`'setPose' in avatar`),
  call `setPose`. The reader's stage never calls `pose`, so it is
  unchanged.
- `figures/motion.ts` (new, pure)
  - `MOTION[species][activity]`: `pose`, `in` and `out` lengths, an outer
    recipe (`step`, `rest`, `breathe-slow`, `hop`) with its numbers, an
    optional face override.
  - `poseOf(state, voice, figure: { stride, caps? }, still) → Pose`:
    phase and progress from `elapsed` and `length` (walks: the first `in`
    ms and the last stretch before the target); `gait = (travelled /
    stride) % 1`; `flip` from `turning`; the face by precedence; the pose
    and view down their fallbacks against `caps` (the instance's
    `Poseable` lists; none means `stand`, `walk`, `front` only).
  - `lift` and `lean` move here, inside `poseOf`.
  - Still: a neutral pose, fades only.
- `figures/machine.ts`: `FigureState` gains `travelled` (added while
  moving), `turning` (ms left, set when `facing` changes), `flourish?`
  (`{ kind, elapsed }`). `hop` becomes a flourish started by `next` with a
  small chance. The interruption rule as decided.
- `figures/styles.ts` (new, small): body styles (`stick`, `elizabeth`) as
  overrides of `MOTION` numbers; Elizabeth waddles (more rock, less rise).
- `home/scene.ts` `apply`: `this.scene.pose(id, poseOf(…))`; the shadow
  follows `lift`; stride is a share of the figure's drawn width.

**Starting numbers** (tune by eye): a step every 0.4–0.5s; rise 3–5% of
the height; rock ±2–4°; squash 3% per footfall; turn 150ms; hop squash
0.85, stretch 1.15.

**Tests** (`motion.spec.ts`)

- Every activity of every species has a motion entry; every pose reaches
  `stand`.
- The same distance gives the same gait at any speed.
- A turn passes `flip = 0` and ends at the new facing.
- A hop squashes before lifting and on landing.
- Asleep shows `closed`; a passing face does not override it.
- Without `caps`, `sit` and `lie` fall back to `stand`.
- Still: neutral for every activity.
- `home.spec.ts`: a walking figure's `root` changes scale over a footfall
  (expose it through a test hook or a data attribute on the actor).

**Docs.** CHARACTER_PAGE_V2 §3 "Random model changes", first paragraph:
point to the design doc for movement.

**Done when** every model kind walks without sliding, turns with a flip,
hops with squash and stretch; reduced motion is still; the suite passes.

---

## Step 5: Chibi standing figure in parts

**Goal.** Redraw the user-made chibi (`base: "stick"`) after the two
reference pictures (design §2.4), standing only, as separate parts.
Elizabeth unchanged.

**Changes**

- `chibi/draw.ts`: `RIG.stick` by part: `coat` (A-line, the character's
  colour), `hair` (back layer behind the face, front layer with bangs; one
  default style, ink), `face` (white), `eyes` (dots), `cheeks` (solid
  round), `mouth`, `sleeves` and `hands`, `legs` (short, dark). Head about
  45% of the height; even ink outline. Ask whether the scarf stays.
- `ChibiParts` gains `legs`, `arms`, `hair`, `mouth`; keeps `view`,
  `head`, `eyes`, `body`. Each part is a `Container` at its pivot (hips,
  shoulders, neck) for step 6.
- `chibi/adapter.ts`: breathing, blinking and the speaking bounce move the
  new parts. Nothing else.
- No data change: `Chibi` keeps `base` and `outfit`.

**Review loop.** Screenshots at roster, card and scene size, in three or
four colours, on the veranda; tune `RIG` until approved. Readable at the
smallest roster size.

**Tests.** `chibi.spec.ts`: the named parts exist; a new colour is a new
picture. Picture-count tests change only if the thumbnail size does.

**Docs.** ART_DIRECTION_V2 "Chibi poses": the user-made chibi's look.

**Done when** the look is approved and the suite passes.

---

## Step 6: Inner layer: walk and faces

**Goal.** The chibi moves its parts with the outer layer.

**Changes**

- `chibi/adapter.ts`: the instance is `Poseable` (`poses: stand, walk`;
  `views: front`; `faces: all five`). `setPose` sets parts at once: legs
  swing and arms counter-swing by `gait`; eyes and mouth by `face`;
  blinking pauses while `closed`.
- The adapter's own ticker keeps only breathing and blinking; neither
  writes a property `setPose` writes.
- Elizabeth: the same contract with its own parts (feet by `gait`; faces
  it can show).

**Tests.** A chibi given `gait` 0 and 0.5 has its legs on opposite sides;
`face: "closed"` closes the eyes and stops blinking.

**Done when** a walking chibi steps in time with its rise and fall, and
faces change; the suite passes.

---

## Step 7: Inner layer: sit, lie, back view; silhouette

**Goal.** Sitting, lying and back views exist; models without them still
read correctly.

**Decision first.** The silhouette's colour: ink, the character's colour
darkened (recommended), or ink half transparent.

**Changes**

- `chibi/draw.ts`, `chibi/poses.ts` (new): part offsets and angles per pose
  (`sit`, `lie`) and a back view (back hair, coat back, no face), as
  numbers. `setPose` eases between them by `progress`. `Poseable` lists
  `sit`, `lie`, `back`.
- `avatar/scene.ts`: when `pose.view` is `back` and the instance does not
  list `back`, put a `ColorMatrixFilter` silhouette on `root` (the same
  mechanism as the listener dimming) and mirror it. Switch at `flip = 0`.
- `figures/motion.ts`: the view fallback (inner back view, else
  silhouette) is decided in `poseOf`, as the pose fallback is.

**Tests.** `poseOf` asks a chibi for `lie` and a picture for `stand`; a
back view on a picture sets the silhouette, on a chibi does not; the
switch happens at `flip = 0`.

**Docs.** ART_DIRECTION_V2 "Chibi poses": sit and back view (lying is
already described).

**Done when** a chibi sits, lies and turns its back; a picture turns into
a mirrored silhouette; the suite passes.

---

## Step 8: Arrivals and departures

**Goal.** No figure crosses the scene's edges. (Design §2.2.)

**Decision first.** Going on stage: behind the screen, or a hop towards
the stage. Until decided, way `stage` behaves like `screen` (one line).

**Changes**

- `figures/room.ts`: the door: a place on the screen (feet inside its
  footprint) where figures come and go. It is the first place; step 10
  generalises places.
- `figures/machine.ts`
  - `enter` with way `screen` (from the door, `fade` in during `in`, then
    walk to a free point), `poof` (in place), `drop` (today's
    `dropFigure`).
  - `exit` with way `screen` (walk to the door, back view, fade during
    `out`), `poof`, `stage`; then `gone`.
  - `enterFigure`, `leaveFigure` replaced; the `leave` event becomes
    `exit { way }`; `recall` turns an exiting figure round.
  - Effect `poof`. Still: every way is a 150ms fade in place.
- `home/scene.ts`
  - `update(figures, pinned, dropping, departures?)`: why each leaving
    figure leaves (`stage` when sent on stage, otherwise `poof`), passed
    by `main.ts`, which knows the cast.
  - Arriving during the visit: `enter` / `screen`; back from the floating
    window: `poof` by the lantern; a new character: `drop`.
- `home/effects.ts` (new): `puff(stage, x, y)`, a few soft circles that
  grow and fade over ~400ms.

**Tests.** Pure: each way's path and timing, never beyond the scene's
width; `recall` during `exit`; still fades. Page: sent on stage, it
leaves by the door; its last model unchecked, it disappears in place;
taken off the cast, it comes out from behind the screen. Replace
"arriving figures walk in from a side…".

**Docs.** CHARACTER_PAGE_V2 §3 (arrivals and departures); the top comment
of `home/scene.ts`.

**Done when** no figure crosses the edges and the suite passes.

---

## Step 9: Behaviour table

**Goal.** What a figure does next depends on what it is doing.

**Changes**

- `figures/behaviour.ts`: `BEHAVIOUR[species][activity]` with
  `duration: [min, max]`, `next: { activity: weight }`, `guard?` (pure:
  sleep only after a while awake). `at` is reserved for step 10. Directed
  activities stay event-driven in `machine.ts` and override free ones.
- `next()` looks up the row: candidates from `next`, filtered by guards,
  chosen by weight, duration drawn from the range. Replaces
  `FIGURE.chances`.
- `placeFigure`: the starting activity from the table's long-run shares,
  at a random point of its duration (some are already asleep on
  arrival).
- `Context` gains a scene-wide flourish allowance (at most one or two at
  once).
- Base weights only. Personality and needs plug in [later](#later) as
  weight factors without changing this structure.

**Starting shares** (provisional): resting 60–70%, walking 20–25%,
flourishes 5–10%; naps 20–60s after a minute or two awake.

**Tests.** Every free activity reachable, with a way out and positive
weights; a seeded ~100k-tick run within the target shares; never outside
its area unless exiting; a Mermaid diagram generated from the table into
the design doc.

**Done when** the shares hold in the simulation and look right on the
page.

---

## Step 10: Places

**Goal.** Some activities happen only at a particular piece of furniture
or figure.

**Decisions first.** Which places come first (for example: sitting at the
end of the table, sitting on the veranda edge with the back turned,
peeking behind the screen); how many figures a place holds; what happens
when half bodies use a piece that full bodies would use (suspend the
places on that stretch, or put places only at the ends).

**Changes**

- `figures/room.ts`

  ```ts
  interface Place {
    id: string;
    host: { piece: string } | { figure: string };
    spot(): { x: number; y: number };   // fixed on a piece; follows a figure
    facing: 1 | -1; view: "front" | "back";
    offers: { activity: Activity; for: Species[] }[];
    capacity: number;
    urgency?(world: World): number;     // step 11
  }
  ```

  Pieces list their places in `PIECES`. The door from step 8 becomes one.
- `figures/behaviour.ts`: a row may have `at: "<activity offered>"`. In
  `next()`, an activity with `at` needs a free place offering it to the
  figure's species; none means weight 0; found means weight × the place's
  urgency (1 by default). Chosen: walk to `spot()`, remembering
  `{ place, then }`; on arrival enter `then` with the place's facing and
  view; on end release the place.
- `figures/machine.ts`: `FigureState.place?`; a guard re-check each tick
  (the place gone or moved away ends the activity).
- `home/scene.ts` `tick`: before dispatching, build `Context.places`: every
  place with its occupancy. A figure claims its place when it starts
  walking there.

**Tests.** An `at` activity is never chosen without a free place; two
figures never claim one place beyond its capacity; a figure ends the
activity when its place disappears; depth at a place behind a piece is
under the piece.

**Done when** figures use the first places on their own and never crowd
one.

---

## Step 11: World, interactions between figures, the bowl

**Goal.** Room state and figure-to-figure interaction exist, shown by the
bowl: its food drops at random; a character refills it.

**Changes**

- `figures/world.ts` (new, pure): `World = { bowl: { food } }`;
  `stepWorld(world, dt, random)` lowers the food at random moments;
  `applyEffect(world, effect)`.
- `PIECES.bowl`: a small prop, no cover; drawn full, half or empty by
  `food`; places `bowl-fill` (offers `fill` to characters, `urgency` grows
  as the food drops) and `bowl-eat` (offers `eat` to cats, only with
  food).
- Interactions through the scene: `update` returns
  `{ type: "interact", kind, place }`. The scene updates the world, or
  sends the place's host figure an event (for example `petted`). `update`
  still sees one figure only.
- `home/scene.ts`: keeps `world`; `stepWorld` each tick; carries out
  interact effects.
- Vocabulary: `fill`, `eat`.

**Decision first.** Where the bowl stands in both compositions (step 13
may move it).

**Tests.** Food never below 0 or above 1; `fill` raises it; urgency rises
as food falls; only one character refills at a time.

**Done when** the bowl empties now and then and someone refills it.

---

## Step 12: The cat

**Goal.** A system cat that appears at random, lives by its own table,
eats from the bowl and can be petted.

**Decisions first.** Can it be dragged; can it be turned off; does
「属性关闭」 hide it; does it have a name.

**Changes**

- A figure of species `cat`, with no character: not in the roster, cast,
  groups, floating window or capacity; no card, nameplate or lines. Its
  id is fixed (for example `cat`).
- Its model: drawn in Pixi with parts, like the chibi (`chibi/` or a new
  `cat/`), `Poseable` with its own poses.
- `BEHAVIOUR.cat`, `MOTION.cat`: `idle` (sitting), `walk`, `loaf`,
  `sleep`, `eat` (`at` the bowl).
- A place on the cat, `cat-pet`, offering `pet` to characters while it is
  idle, loafing or asleep. On `interact`, the scene sends the cat
  `petted`; it reacts (sits, a purr).
- The scene brings the cat in and out at random, with `enter` and `exit`
  (step 8).
- A click on the cat: a 「喵」 bubble.

**Tests.** The cat never appears in the roster or counts toward capacity;
it eats only with food; a character pets only a cat that is present.

**Done when** the cat comes and goes, eats and is petted.

---

## Step 13: The stove and the room layout

**Goal.** Add the stove and settle where every piece stands.

**Decisions first.** The layout in both compositions, sketched in the
prototype and approved (a suggestion: the stove at the back left by the
left door, the bowl on the floor at the front right between the table and
the sign). What the stove is for: decoration, the source of food before
filling the bowl, or cooking that others gather round.

**Changes**

- `PIECES.stove`, its drawing, its places as decided.
- Move the bowl if the layout says so.
- Prototype, ART_DIRECTION_V2 "Composition", UI_IMPLEMENTATION_V2 updated
  together.

**Done when** the layout is approved in both compositions and the pieces
match it.

---

## Step 14: Reactions to the user

**Goal.** Figures answer handling.

**Decision first.** Can a figure be dropped onto furniture (dropped at the
table end, it sits)? Today a drop only targets another figure (groups) or
the lantern.

**Changes**

- `carried`: legs dangle (pose), face `surprised`; put down: a squash.
- Repeated clicks: `surprised`, then `cross`, then the figure walks away.
- Drop onto furniture, if decided: the drop finds a free place offering a
  free activity there.

**Done when** handling reads clearly and the suite passes.

---

## Later

Not in the order above; each fits without changing the structure.

- **Personality.** A bundle per character: behaviour weight factors and a
  motion style (overrides stacked base ← body ← character). Built-ins name
  one in `app/public/characters.json`. New activities are never per
  character: they join the vocabulary; the table decides who uses them.
- **Needs.** Hidden drives on a third layer beside body and voice, scaling
  weights. Clicks count as attention.
- **Persistence.** Nothing is saved now. Options: saved state worked
  forward from a timestamp, or the real clock (sleepier at night).
- **Image inner layer.** `ImageAvatarModel` already bends a 9×9 mesh. A
  `setPose` could lean the mesh towards the walk, pulse its squash on each
  footfall, lower its base to sit, droop it to sleep, and claim `lean` from
  the outer layer. It lives in the engine package, so it needs that change
  approved first. Further off: depth-map parallax, user-assisted rigging.
- **Live2D inner layer.** Standard parameters such as `ParamBodyAngleX`
  when the model has them.
- **Capabilities read from files.** PNGTuber talk, blink, states and
  wiggle; Live2D standard parameters, motions and expressions; the image
  preset. Feeds `caps` and `pickReaction`.
