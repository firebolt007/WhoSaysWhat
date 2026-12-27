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
  checks, summarise them, commit only when asked. An agent's commit
  subject ends with " (vibed)".
- **Rules stay pure.** Nothing under `app/src/figures/` imports Pixi or
  touches the page. Randomness comes in as a function; times in
  milliseconds, distances in scene pixels.
- **Respect the roles** (below). `update` is the only place a state
  changes.
- **Seen on the canvas, used on the page** (design §2.10). Effects and
  anything only seen are drawn with Pixi; anything clicked, focused or read
  stays a page element.
- **Leave the engine package alone.** `untitled-pixi-live2d-engine` is not
  changed by any step here. Extensions are app-side, optional interfaces.
- **Reduced motion.** Every movement has a still version: nothing walks or
  bounces; arrivals and departures are short fades.
- **Tests.** `npm run test:frontend`. Pure rules in `app/tests/figures.spec.ts`
  and new spec files beside it; the page in `app/tests/home.spec.ts` and
  `app/tests/backstage.spec.ts`.
- **Names come from the [vocabulary](BACKSTAGE_BEHAVIOUR.md#28-vocabulary).** A new activity, pose,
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

- **Figure.** One per character on the veranda. Its models all hang under
  the same figure, one at a time; a model change (the switch button, the
  card's preview) replaces `root` and `view` and keeps the figure, its
  place and its state.
- **Adapter.** One per model format, shared by everyone: `chibiAdapter`
  (`app/src/chibi/adapter.ts`) and `imageAdapter` (`app/src/image/adapter.ts`,
  which wraps the engine's image adapter: an image's expressions are its
  owner's states) are ours; `live2dAdapter` and `pngtuberAdapter` come from
  the engine package. Registered in `app/src/avatar/formats.ts`.
  `adapter.create(data)` makes an **instance**: the model in `view`, with
  optional `setExpression`, `setMotion`, `setEffect`, `setSpeaking`,
  `focus`.
- **Self-timed animation.** Every instance also animates itself from the
  shared ticker, whatever the figure does: chibi breathing, blinking and the
  speaking bounce; the image model's mesh breathing (its `breath` preset)
  and the motion and effect of its current state; PNGTuber blinking and
  mouth layers; Live2D physics, breathing and motions. An image no longer
  reacts to speaking or follows the pointer. These run on the reader's
  stage too.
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
     activity ends, `next()` picks the next one from the behaviour table
     (`choose` in `figures/behaviour.ts`).
  2. `apply(id)` positions the figure and calls `avatarScene.pose(id,
     { lift, facing, lean })` from `lift(state)` and `lean(state)`.

  Clicks, the card, the cast and drags go through the same `dispatch`.

### After these steps

The skeleton stays: `tick` → `dispatch` → `update` (change) → `apply`
(draw). Five things are added.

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
4. **Meetings** (`figures/meeting.ts`; step 10d). After the ticks, the
   scene notices figures that start touching. A meeting (always for a
   figure put down beside another, by chance otherwise) has both stand
   `together` for a while; the scene keeps it, with its heart or pink
   bubble, and ends it for both.
5. **The reaction table** (`figures/reactions.ts`), one per species
   (step 14). When the user clicks, picks up, puts down or hovers over a
   figure, `update` looks up the first row that fits and picks one of its
   reactions by weight, among those the model can do; the figure's own
   parts (a face, an activity, a hop) change its state, the rest (a line,
   an expression, a motion, a switch) go to the scene as an effect.

### Outer layer and inner layer

`avatarScene.pose(id, pose, color)` applies a `Pose` in two layers.

| | Outer layer | Inner layer |
| --- | --- | --- |
| Where | `root`, in `avatar/scene.ts`; one implementation | Inside the model: `instance.setPose(pose)`, optional, per adapter |
| What | Lift, lean, squash, flip and fade on the root, silhouette on the model view | Legs, arms, head, eyes and mouth relative to the body |
| Who has it | Every model | Models whose instance implements `setPose` (first: the chibi) |
| Reads | `lift`, `lean`, `squash`, `flip`, `fade`, `view` (for the silhouette) | `pose`, `gait`, `stepRise`, `face`, `phase`, `progress`, `view`, `nod`, `flip`, `lean` |

- **Additive by default.** Both layers always run. The outer layer gives
  every model the same body rhythm; the inner layer adds detail where the
  model can. Adding an inner layer to a model never changes its outer
  movement.
- **One owner per property.** The outer layer moves only `root`; the inner
  layer only parts; an instance's self-timed animation only what
  `setPose` does not touch. Two writers on one property, or two layers
  expressing the same movement (a double bob), is a bug.
- **Back views.** All models use a silhouette on `avatar.view`. The
  subject's alpha gives its outline. The shadow and base keep their colours.
- **Breathing belongs to the model.** The chibi, Live2D (its built-in
  breath) and pictures (the engine's `breath` preset; `puppet` and `jelly`
  no longer exist) already breathe on their own; the outer layer never
  adds breathing (it would breathe twice). At rest the outer layer is
  still: `lift 0`, `lean 0`, `squash 1`. A model that owns its breathing
  may change it through its inner layer (the chibi breathes slower
  asleep); the others keep theirs as it is, since it lives in the engine
  package. Models that do not breathe (PNGTuber, a picture with preset
  `none`) get none.
- **Outside both.** Marks and the puff are drawn by the scene beside the
  model (`home/effects.ts`), never inside `root`: they follow the figure
  but do not flip, squash or fade with the body.
- **Same frame.** `setPose` sets the parts at once when called; the
  instance's own ticker keeps only self-timed things (blinking,
  breathing), so the two layers are never a frame apart.

---

## Vocabulary

Approved on 2026-12-23. It lives in
[BACKSTAGE_BEHAVIOUR.md §2.8](BACKSTAGE_BEHAVIOUR.md#28-vocabulary): species,
activities (character and cat), flourish, pose, view, phase, face, mark,
voice, way, place, world, behaviour table, motion table, foot line, footprint;
the pose fallback chain, the face precedence and what half bodies do. Add
a name there before any code uses it. Added 2026-12-26 (step 14): user
action, reaction, reaction table.

---

## Order

| # | Step | Needs | Decisions waiting |
| --- | --- | --- | --- |
| 1 | [Split figures.ts](#step-1-split-figurests) | — | — |
| 2 | [Furniture as data, always present](#step-2-furniture-as-data-always-present) | 1 | — |
| 3 | [Vocabulary into the types](#step-3-vocabulary-into-the-types) | 1 | — (approved 2026-12-23) |
| 4 | [Pose and the outer layer](#step-4-pose-and-the-outer-layer) | 3 | approve the motion table |
| 5 | [Chibi standing figure in parts](#step-5-chibi-standing-figure-in-parts) | — | scarf; look approval |
| 6 | [Inner layer: walk and faces](#step-6-inner-layer-walk-and-faces) | 4, 5 | — |
| 7 | [Inner layer: sit, lie, back view; silhouette](#step-7-inner-layer-sit-lie-back-view-silhouette) | 6 | silhouette colour |
| 8 | [Arrivals and departures](#step-8-arrivals-and-departures) | 4 | — |
| 8b | [Marks](#step-8b-marks) | 8 | look approval |
| 9 | [Behaviour table](#step-9-behaviour-table) | 3, 4 | — (approved 2026-12-25); 9b waits for BACKSTAGE_BEHAVIOUR §6, item 14 |
| 10 | [Places](#step-10-places) | 2, 9 | — (decided 2026-12-26) |
| 10b | [Meetings by chance](#step-10b-meetings-by-chance) | 9, 10 | the open points of BACKSTAGE_BEHAVIOUR §6, item 16 |
| 10c | [Groups](#step-10c-groups) | 10b | — (decided 2026-12-26) |
| 10d | [Meetings that last](#step-10d-meetings-that-last) | 10c | — (decided 2026-12-26; built 2026-12-27) |
| 10e | [The group figure and group models](#step-10e-the-group-figure-and-group-models) | 10d | the defaults in step 10e; 10e-4 waits for step 7 |
| 11 | [World, interactions between figures, the bowl](#step-11-world-interactions-between-figures-the-bowl) | 10 | bowl position |
| 12 | [The cat](#step-12-the-cat) | 11 | cat details |
| 14 | [Reactions to the user](#step-14-reactions-to-the-user) | 9 | — (rows set by hand and built 2026-12-26); a landing when put down, if wanted |

Step 5 is independent and can run beside 1–4 (it has a review loop with
screenshots). Step 8 can come right after 4. Personality, needs,
persistence and an image inner layer are [later](#later), outside this
order. Step 13 (the stove and the room layout) was dropped on
2026-12-25; the other steps keep their numbers.

Why this order: the split first, so every later step lands in its own
file; the room as data before anything uses furniture; names before the
code that uses them; the outer layer early, because it stops sliding on
every model at once; the inner layer after the chibi exists in parts; the
behaviour table before places, because places plug into it; the world and
the cat on top of places; reactions last. Changed 2026-12-26: reactions
come before the world and the cat, which come last (the current order
below).

**Current order (2026-12-26).** The psychological states for pictures (the
engine's `WhoSaysWhatDoc`, "Psychological states for image avatars") come
in between:

1. States step A: the designed list and the complete sets
   (`app/src/image/states.ts`). Done.
2. States step B: pictures offer their owner's states as 表情 and no 动作
   (`app/src/image/adapter.ts`). Built.
3. Step 9, the behaviour table
   ([BACKSTAGE_BEHAVIOUR §2.8b](BACKSTAGE_BEHAVIOUR.md#28b-behaviour-table)):
   approved; 9a built, 9b (the walk's `poof` way) waits for
   BACKSTAGE_BEHAVIOUR §6, item 14.
4. Step 10, places: decided (2026-12-26): the table's long side, its own
   `table` activity; built, the look on the page not yet approved.
5. Step 10b, meetings by chance: built; the look on the page is not yet
   approved.
6. Built (2026-12-25), reviewed in one commit: step 6b, then 6a's
   emoticon faces, then the states' symbols and backgrounds, on the stage
   and on the backstage (through a figure's face: its marks and background
   patches, BACKSTAGE_BEHAVIOUR §2.8 "Faces"). The look on the page is not
   yet approved.
7. Step 14, reactions to the user: built (14a–e, 2026-12-26). Its
   reaction table
   ([BACKSTAGE_BEHAVIOUR §2.8c](BACKSTAGE_BEHAVIOUR.md#28c-reaction-table))
   is set by hand; the most specific row wins. A click on a picture shows
   only 开心 or 认真 when a row asks for an expression (once planned as
   states step C); the rows set by hand use faces instead. Still open: a
   landing when put down, and hover rows, if wanted.
8. Then groups, step 10c (designed 2026-12-26): a heart after a bump
   makes a group; they finish step 10b's group outcome (CHARACTER_PAGE_V2
   "Character groups"; v2 plan step 9). Built (2026-12-26, 10c-1 to
   10c-4): the heart, the roster's 「小组」, the encounter and the group
   card; the look on the page is not yet approved. The combined figure
   (the stacked chibis) waits: it needs step 7's `lie` pose.
9. Then step 10d, meetings that last (decided 2026-12-26): a meeting has
   both stand together for 5 s (a group's 15 s), then one walks away; a
   figure put down beside another always meets it; wandering bumps meet
   by chance; in a group's meeting, a member says the group's lines.
   Built (10d-1 to 10d-4, 2026-12-26 and 27); the look on the page is not
   yet approved. Next 10d-5 (decided 2026-12-27): two who form no group
   `greet`, a group's members `together`, each with its own face.
10. Then step 10e (decided in part 2026-12-27): group mode shows one
    figure of the group, a placeholder picture for now, which dissolves
    back into the two by the meeting rule; the stacked chibi (10e-4)
    waits for step 7.
11. Last: steps 11 and 12 (the world, the bowl, the cat).

The chibi's walk (step 6) and step 7 wait for the chibi's design and come
when it is ready.

Decided (2026-12-25): step 10 comes after item 6; the chibi's walk and
step 7 wait, since the chibi's look is still being designed. Until step 7
a figure at a place only stands. Before step 10: its decisions
(BACKSTAGE_BEHAVIOUR §6, item 8). Pictures stand on a base (§6, item 15),
designed and built later; steps 10–12 assume every figure stands on the
floor. Decided (2026-12-26): step 14 next, designed first; groups after
it; steps 11 and 12 last.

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
nothing, so there is no import cycle.

Home tests use 桂 and 高杉 from the published catalog. Tests that need
two more figures off stage create a pair of user characters in browser
storage before opening the scene.

---

## Step 2: Furniture as data, always present

**Design update.** This step records the original two-cover layout.
The approved [Book of Answers](ANSWER_BOOK.md#implementation-steps) moves
the screen farther back and makes the paper translucent. Keep both furniture
footprints and use only the table for half-body slots in the new layout.

**Goal.** The screen and the table are in the room on every visit, drawn
in depth order with the figures. Furniture becomes a table, so a new
piece such as the bowl is later one entry. (Design §2.1.)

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

- Approve the [vocabulary](BACKSTAGE_BEHAVIOUR.md#28-vocabulary) draft; record it in
  BACKSTAGE_BEHAVIOUR.md.
- `figures/machine.ts`: `Species`; the `Activity` union with the new names
  (`sit`, `lie`, `enter`, `exit`; `fill`, `pet`, cat activities can wait
  for their steps); `drop` and `leave` stay as aliases until step 8, `hop`
  until step 4.
- `avatar/pose.ts` (new, generic, no import from `figures`): the `Pose`
  type and the pose, view and face name types.

**Done when** the lists are approved, recorded, typed, and the suite
passes.

**Done (2026-12-23).** The vocabulary moved to BACKSTAGE_BEHAVIOUR §2.8.
`figures/machine.ts`: `Species`; `Activity` gains `sit`, `lie`, `enter`,
`exit` (unused until their steps). `avatar/pose.ts`: `PoseName`,
`ViewName`, `PhaseName`, `FaceName`, `POSE_FALLBACK`, `Pose` (types only;
`Poseable` comes with step 4). Test: `app/tests/pose.spec.ts`.

---

## Step 4: Pose and the outer layer

**Goal.** No figure slides. Every model, of every kind, gets body language
from the outer layer. (Design §2.3.)

**Approve the table first.** Before any code, draft the motion table
with the user and get it approved: for each activity that exists at this
step (idle, walk, sleep, stay, carried, leave; `drop` keeps today's fall
untouched until step 8 removes it), its pose, face, mark
(used from step 8b), `in` / `out` lengths and body rhythm, plus the
fallback for models that cannot show the pose (for example: does a
standing sleeper lean). Body styles (Elizabeth's waddle) are part of it,
and so is whether any character differs now (a character style, for
example another face while asleep) or everyone starts the same.
Record the approved choices in BACKSTAGE_BEHAVIOUR.md beside the
vocabulary; the exact numbers live only in `figures/motion.ts`.
The rhythm numbers below are starting values: build them, then tune them
with the user on recordings of each model kind (walk, hop, sleep)
before the step is done.

**Decided.** When an event interrupts an activity (sent on stage while
sitting), its `out` plays first, shortened to at most ~150ms (design
§2.3).

**Changes**

- `avatar/pose.ts`

  ```ts
  export interface Pose {
    lift: number; lean: number;
    squash: number;            // 1 at rest
    flip: number;              // 1 or −1 (facing); a turn animation is later
    fade: number;              // 1 fully shown
    view: "front" | "back";
    pose: PoseName; phase: "in" | "loop" | "out"; progress: number;
    gait?: number;             // 0–1 step phase
    face?: FaceName;
    breath?: "slow";           // inner layer: slow the model's own breathing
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
    recipe with its numbers, an optional face override, an optional
    `nod` for the inner layer.
    - Outer recipes: `still` (at rest: nothing), `step` (the walk's rise,
      rock and squash), `lean` (a fixed tilt, eased in and out), `sway`
      (carried), `fade` (arriving, leaving) and `jump` (crouch, lift and
      land). None of them breathes.
    - `lean` can be marked "only when the pose fell back": a sleeper that
      lies down does not also lean; one shown standing does.
    - Asleep or dozing, the face is `sleepy`. Each model type shows it its
      own way: the chibi's inner layer closes its eyes and slows its own
      breathing; models without faces ignore it.
  - `FLOURISH_MOTION[kind]`: each flourish's length and outer numbers
    added on top of the activity's. A `hop` uses the same `jump` calculation
    with its own elapsed time, preserving the underlying gait.
  - The `bounce` activity uses the `BOUNCE` jump. Its takeoff and landing
    times also determine when the state machine pushes the picture's spring.
    Split a tick at each crossing so the impulses stay in sync with the base.
  - `poseOf(state, voice, figure: { stride, caps? }, still) → Pose`:
    phase and progress from `elapsed` and `length` (walks: the first `in`
    ms and the last stretch before the target); `gait = (travelled /
    stride) % 1`; `flip` from `facing`, an instant mirror (no turn
    animation for now); the face by precedence; the pose
    and view down their fallbacks against `caps` (the instance's
    `Poseable` lists; none means `stand`, `walk`, `front` only).
  - `lift` and `lean` move here, inside `poseOf`.
  - Still: a neutral pose, fades only.
- `figures/machine.ts`: `FigureState` gains `travelled` (added while
  moving), `flourish?`
  (`{ kind, elapsed }`).
- **Interruptions.** One rule in `update`, the same for every activity:
  - An event that ends the current activity early (a directed one:
    `pin`, `leave` / `exit`, `grab`) does not switch at once if the
    activity has an `out` in `MOTION`. The figure enters its `out`,
    shortened to `min(out, 150ms)`, and keeps the event as `pending` in
    `FigureState`; when the `out` ends, `update` applies the pending
    event.
  - Activities with `out: 0` (idle, walk, and every activity until sit
    and lie are drawn in step 7) switch at once, as today.
  - A second event during the `out` replaces the pending one. `grab`
    never waits: a drag picks the figure up at once.
  - Still (reduced motion): no `out`; switch at once.
  - Nothing is designed per activity. `out` is a length in the motion
    row; its look is the outer numbers easing back to rest and, for an
    inner layer, the `in` blend played backwards.
- **`hop` becomes a flourish.**
  - It is no longer an activity: `"hop"` leaves `Activity`, and its 12%
    leaves `FIGURE.chances`, the rest scaled up to the same proportions
    (walk ≈ 0.62, idle ≈ 0.31, sleep ≈ 0.07). `next()` chooses activities
    only.
  - It can start at any moment of an activity that allows it, not only
    when one ends: on each `tick`, a small chance per second, `1 −
    e^(−rate·dt)`, so the frame rate does not change how often.
  - `FLOURISHES` in `machine.ts` (moves into the behaviour table in step
    9): per activity, which flourishes it allows and at what rate. Step 4
    has `hop` only: `idle` and `walk` allow it; `sleep`, `sit`, `lie`
    and every directed activity (`stay`, `carried`, arriving, leaving)
    do not. Starting rate: about one hop per 40–60s of idling, fewer
    while walking.
  - One flourish at a time per figure: none starts while one is playing.
    It runs to its end over the activity, which keeps its own timer and
    position (a walk keeps walking). If an event moves the figure into an
    activity that does not allow it (carried, sent on stage), the
    flourish is cleared at once.
  - Not while still (reduced motion), not while held or speaking, as for
    free activities today.
  - A click starting a hop is a reaction: step 14.
- `figures/styles.ts` (new, small): **styles**, overrides of motion rows,
  stacked `MOTION` row ← body style ← character style; the later one wins,
  field by field.
  - A style may override any field of a row: its numbers, `pose`, `face`,
    `mark`, `in` / `out`. Only fields it names change.
  - Body styles: `stick`, `elizabeth` (Elizabeth waddles: more rock, less
    rise), chosen by the chibi's `base`; other models have none.
  - Character styles: keyed by character ID, for example
    `{ "gintama:katsura": { sleep: { face: "happy" } } }`. Empty unless the
    motion table approval adds one. Built-ins would name theirs in
    `app/public/characters.json` (a `style` field) only once there is
    one; user characters have none.
  - `styleOf(figure)` gives the merged rows; `poseOf` reads those, never
    `MOTION` directly.
- `avatar/pose.ts`: faces fall back like poses. `FACE_FALLBACK` maps a
  face to the next one to try, ending at `neutral`; a face an instance
  does not list in `Poseable.faces` goes down its chain in `poseOf`. With
  only the shared faces it changes nothing; it is there for faces only
  one character has (later).
- `home/scene.ts` `apply`: `this.scene.pose(id, poseOf(…))`; the shadow
  follows `lift`; stride is a share of the figure's drawn width.

**Starting numbers** (tune by eye): a step every 0.4–0.5s; rise 3–5% of
the height; rock ±2–4°; squash 3% per footfall; hop squash
0.85, stretch 1.15.

**Tests** (`motion.spec.ts`)

- Every activity of every species has a motion entry; every pose reaches
  `stand`.
- The same distance gives the same gait at any speed.
- `flip` follows `facing` at once.
- No outer recipe breathes: idle and stay give exactly `lift 0`, `lean 0`,
  `squash 1` on the outer layer.
- Sleep: `lean` when the pose fell back to `stand`, none when the model
  lies down; the face is `sleepy`.
- A hop squashes before lifting and on landing; `pose` and `phase` stay
  the activity's during it.
- A hop starts during an idle or a walk without changing the activity, its
  `elapsed`, or the walk's target; never during sleep or a directed
  activity; never while still; never two at once.
- Seeded: the hop rate is the same at 30 and at 120 frames a second.
- Carried mid-hop: the flourish is gone.
- Interrupted with an `out` (a test row with `out: 400`): the event waits
  ~150ms in `out`, then applies; a second event replaces it; `grab` does
  not wait; with `out: 0`, or still, it switches at once.
- `next()` never returns `hop`.
- Asleep shows `sleepy`; a passing face does not override it.
- Without `caps`, `sit` and `lie` fall back to `stand`.
- Styles: a character style changes only the fields it names; a
  character style wins over a body style, which wins over the row; a
  figure without styles gets the row unchanged.
- A face the instance does not list falls back down `FACE_FALLBACK`.
- Still: neutral for every activity.
- `home.spec.ts`: a walking figure's `root` changes scale over a footfall
  (expose it through a test hook or a data attribute on the actor).

**Docs.** CHARACTER_PAGE_V2 §3 "Model changes" (then "Random model changes"), first paragraph:
point to the design doc for movement.

**Done when** the motion table is approved and recorded; every model kind
walks without sliding, hops with squash and stretch
while idling or walking, without the hop ending what it was doing; the
rhythm is tuned with the user; reduced motion is still; the suite passes.

**Done (2026-12-23).** As built:

- The motion table was approved with `doze` (sitting, head nodding) as a
  second sleep; recorded in BACKSTAGE_BEHAVIOUR §2.8a. The user accepted
  the starting numbers; tuning is left for later.
- `figures/motion.ts`: `MOTION`, `FLOURISH_MOTION`, `poseOf`, `rowOf`,
  `styled`, `resolvePose`, `resolveFace`. Outer recipes `still`, `step`,
  `lean` (only when shown standing), `sway`, and `fall` (the drop's,
  until step 8). A walk's start and settle are by distance (the first and
  last 20% of a stride), like its steps, not by time. The leave walk
  steps like a walk until step 8.
- `figures/styles.ts`: `BODY_STYLES` (Elizabeth: rock 5°, rise 2%),
  `CHARACTER_STYLES` (empty), `styleOf`. The scene reads the chibi's
  `base` from its package when it loads (`chibiLookOf`).
- `figures/machine.ts`: `hop` is a flourish (`FLOURISHES`: idle 1/50 s,
  walk 1/120 s); chances walk 0.62, idle 0.31, sleep 0.04, doze 0.03;
  `travelled`, `flourish`, `pending`, `out`. Interruptions: `pin`,
  `leave` and `clear` wait for the `out` (at most 150ms); `unpin` and
  `recall` drop a waiting `pin` or `leave`. The wait uses the base row's
  `out`, not a styled one. A carried figure's clock runs (its sway).
- `avatar/pose.ts`: `Poseable`, `Capabilities`, `isPoseable`,
  `FACE_FALLBACK`, `Pose.nod`. `Pose.face` missing means
  the model's own current expression shows (a passing expression).
- `avatar/scene.ts` `pose(id, pose)` applies the outer layer and calls
  `setPose`; `capabilities(id)`.
- Test hook: `data-squash` and `data-lift` on the actor. Tests:
  `app/tests/motion.spec.ts`; `home.spec.ts` "a walking figure steps".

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

**Built (2026-12-24), look not yet approved.** `chibi/draw.ts` `RIG.stick`
and `stick()`, reshaped after the user's first review (longer neck, taller
triangle body after Monument Valley, softer arms, shorter legs, rounder
head, cuter): a round bob (back layer) with a short sheen, a round face
whose chin shows below it, a shaded side, dot eyes with a shine, solid
cheeks, a smile, bangs with a sagging cut and two strands (front layer); a
slim neck; a tall cone coat with a vertical `FillGradient` wash, a deeper
plane on the right and a pale edge on the left, two buttons; soft sleeves
that swell to the wrist, with round hands, over the coat; short dark legs
with shoes. Second review: a short neck; a bigger head (about 45%), eyes
low and wide-set, cheeks beside them, a tiny smile (baby schema; Miffy,
Molang, Sumikko Gurashi); the cone's flanks swell slightly. Third review:
the head a little smaller (about 42%); the hem waves in four soft
scallops (`coat.waves`, `coat.depth`). Fourth review: the hem is one
soft curve with rounded corners (`coat.corner`, `coat.depth`); the face is
mochi-shaped, wider in its lower half (`head.top`, `head.wide`,
`head.chin`, `head.width`, drawn by `faceOutline`), and the bob follows it
with rounded ends (`bob.scale`, `bob.cut`); the face's outline is open
where the neck joins, and the neck has no top line; the legs taper from
the hem to the ankle (`legs.width`, `legs.ankle`). Fifth review: the
coat is a bell drawn in cubic curves (right half, mirrored): rounded
collar, soft shoulders (`coat.shoulder`), a fitted top, flanks flaring out
(`coat.flare`) to `coat.hemWidth`, and the hem rolling round from the
corners into one curve (`coat.depth`); the darker plane and the pale strip
follow the flanks. Elizabeth (2026-12-24), after anime pictures, in the
same manner: a bean of curves (`body.crown`, `body.belly`, `body.tuck`,
`body.hem`) with the feet half under the hem (`legs`, white), a vertical
wash and a deeper plane on the right, the scene's ink line; tall oval eyes
with dot pupils and three lashes; a lens-shaped bill split by a line, its
lower half in `mouth`, with a soft shadow; the sash between two points
(`sash.from`, `sash.to`). Costumes are not drawn yet. The curve helpers (`Curve`, `trace`,
`mirror`, `backwards`) are shared by both figures. Sixth review (both
figures, after the furniture's manner and the curve rule of few anchors at
the extremes): the line 2 units; no gradients, flat fills with light and
shade as flat planes at low opacity (`stick.lit`, `stick.shade`,
`elizabeth.shade`); the coat colour lifted a tenth. Seventh review (Elizabeth, after full-length pictures): a robe, its
right half four curves (crown to `body.shoulder`, side to `body.flare`,
corner to `body.corner`, hem sagging `body.sag`) flattened for the planes
(`flatten`, `crossings`); a vertical shade plane at `body.split`, a pale
strip inside the left side, the sash's corners from the outline; yellow
webbed duck feet (`feet`: three round toes on a fan, turned out by
`splay`, heels under the hem, in `legs`); the eyes rounder and higher, the bill just under them, its shadow a flat
crescent. Eighth review (after cute fan art): the outline convex all the
way, a circle's arc (`body.arch`) that the sides leave at `body.depart`
still heading out, bulging to `body.widest` low near the hem, a rounded
base to `body.corner`; two flippers (`arms`, `length` 0 for none) in `ChibiParts.arms`. Ninth
review (both figures): arms stroked only along their free edges (`edge`
open, the fill closed and reaching 2 units into the body), so no line crosses the shoulder. Tenth review: the chibi's sleeves hang
from the shoulder points nearly straight down (`arms.angle` 0.16, from
0.44); Elizabeth's flippers moved out to her sides and behind the body
(drawn before the torso), drooping out (`arms.angle` 0.35). Eleventh review (after twelve
standing-chibi references): the sleeves rebuilt as soft tubes in the
coat's colour from an origin on the shoulder curve (`arms.at` along
`half[1]`, `pointOn`), hanging at `arms.angle` 0.16, `width` 11 flaring
to a rounded cuff, drawn for the right side and mirrored (`scale.x`); the
hand under the cuff; the far sleeve takes the shade plane, the near one a pale edge. Twelfth
review: the pose itself changed, not just the construction: the coat is
fitted down to `coat.waist` (168) and flares below it (`coat.flare` 11),
and the sleeves hang splayed (`arms.angle` 0.27, `length` 38) so they
form the silhouette beside the fitted top with the hands out at the
coat's sides, after the red-coat chibi reference. Thirteenth review (the
twelfth was invisible at screen size: the hands moved about 2 px): the
coat is loose again, its side one convex curve from the collar to the
hem's corner (`half` is now collar, side, hem; no `shoulder`, `waist` or
`flare`); the arms are out to the sides along a curved spine (`arms.out`
1.0 at the shoulder, `arms.hang` 0.6 at the cuff, `width` 10 widening to
`cuff` 14, the outer line starting on the coat's outline at `arms.at`
along the side, `directionOn`), the hands about 23 units (10 px on
screen) further out than before. Fourteenth review (Elizabeth, after
pictures of Katsura and Takasugi and of Elizabeth in their looks): the
sash is gone; `ChibiLook.outfit` picks a wig (`wigs.katsura`: long
straight blue-black hair, fringe tips just above the eyes, locks to
`lock.end`; `wigs.takasugi`: short purple hair, ends at the cheeks, a lock
over the right eye to `lock`), drawn in the head container as
`hair.front` (`katsuraWig`, `takasugiWig`, `wigShape`, `path`); any other
outfit is plain Elizabeth. Fifteenth review (Takasugi, after cropping his
chibi pictures): sharp hair, an outline of straight segments between
tips (`wigs.takasugi.left`, `right`, `bangs`) with `spikes` on the crown
and dark lines parting the strands; a linen bandage (`bandage`: a band
along a curve, `wraps` lines, masked by her outline) drawn under the bill
in the head container, the hair over it. Sixteenth review: no crown
spikes (the crown a smooth arc from `sides` to `sides`); short sideburns
rising diagonally to it (`left`, `right`); hair sections as soft curves
from the fringe's notches (`pieces`). Seventeenth review: the side hair's
slope was backwards; it is now short by the face and longer towards the
back (`left`, `right`: inner edge high, outer edge low), and the crown is
a smooth arc from side to side with two soft curved `locks` lifting out
of it. Known:
mirroring a figure (facing left) mirrors its light side too. Line: `#264b5b`,
3.4 units, round caps. `ChibiParts` gains optional `legs`, `arms` (each a
container at hip or shoulder), `hair` (`back`, `front`) and `mouth`;
Elizabeth has none. The scarf is gone from the user-made chibi (the coat
carries the colour). The adapter is unchanged: breathing, blinking and
the speaking bounce still move `body`, `eyes` and `head`. Per the user, no
tests were run for this step; `chibi.spec.ts` parts test not added yet.

---

## Step 6: Inner layer: walk and faces

**Goal.** The chibi moves its parts with the outer layer, and every model
type shows the face words its own way (BACKSTAGE_BEHAVIOUR §2.8 "Faces").
Split (2026-12-25) into 6b (the face map, pictures, weighted faces), 6a
(the chibi's faces, simple emoticons for now) and, later with the chibi's
design, the walk. Built in that order, followed by the states' symbols and
backgrounds, for one review.

The sprite adapter uses `gait` and `stepRise` to alternate the feet and
sleeves while keeping the supporting foot on the floor. The ticker handles
breathing, blinking, speech and dozing. The `sleepy` face closes the eyes.

**6b: the face map, pictures, weighted faces**

- `avatar/pose.ts`: `FaceName` gains `speechless` (falls back to
  `neutral`), `smug` (falls back to `happy`) and `touched` (falls back to
  `neutral`): eight face words. Later (user, 2026-12-26): `serious`
  (borrows 认真), and `smug` falls back to `neutral`: nine face words; the
  chibi's `serious` is a placeholder emoticon.
- `avatar/faces.ts` (new, pure): the face map, from §2.8's face table.
  `FACES[face]` is the state the face borrows (`happy` → `'happy'`), its
  own entry (`sleepy`: `{ motion: 'none', effect: 'droop', symbol: 'zzz' }`,
  no background), or `null` (`neutral`). `faceLook(face, set)` gives the
  look: the owner's version of the state when the character's set has it
  (`stateIn(set, id)`), otherwise the designed one (`STATES[id]`): its
  movement (motion, effect), symbol and background. Read by the image
  adapter (the movement) and by the backstage scene (the mark and the
  background, step 8b's redesign).
- `image/adapter.ts`: the image instance is `Poseable` for faces only
  (`poses: stand, walk`, as without an inner layer; `views: front`;
  `faces: all eight`). `setPose` reads
  only `face` and plays `faceLook`'s movement (`setMotion`, `setEffect`)
  when the face changes, never its symbol or background: the scene draws
  those for every model. A face and a passing expression (a click, a
  stage line) combine as `poseOf` already rules: the activity's face
  wins; with no face in the pose, the expression shows.
- Weighted faces: a motion row's or a style's `face` may be one word or
  weights (`{ speechless: 4, angry: 1 }`). `update` draws one random
  number when an activity starts and keeps it in `FigureState` (`roll`);
  `poseOf` turns it into the face, so `poseOf` stays pure, the machine
  needs no styles, and the face never flickers.
- Grab reactions select the carried face. Picture rebound uses the separate
  `figures/spring.ts` simulation. The `bounce` activity drives the jump and
  supplies its takeoff and landing impulses.

**6a: the chibi's faces (simple emoticons for now)**

- `chibi/adapter.ts`: the instance is `Poseable` (`poses: stand, walk`,
  as without an inner layer, the walk itself comes later; `views: front`;
  `faces: all eight` for the user-made chibi; Elizabeth only `neutral`
  and `sleepy` for now, closing her eyes). `setPose` sets the eyes and mouth
  by `face` at once, drawn as simple emoticon strokes until the chibi's
  face is designed: `neutral` the designed eyes and mouth, `happy` ^ ^,
  `surprised` o o, `sleepy` – –, `angry` > <, `speechless` • • with a flat
  mouth, `smug` ¬ ¬ with a one-sided smile, `touched` ; ;. Blinking pauses
  while `sleepy`.
- The adapter's own ticker keeps only breathing and blinking; neither
  writes a property `setPose` writes. Breathing stays the adapter's:
  `setPose` only changes its parameters. With face `sleepy` (asleep,
  dozing) the period lengthens and the amount deepens, eased over a
  second so it does not jump; otherwise the current 3.2s and 1.8%.
- A passing face with a name: `express` may carry a face word, kept in
  `Voice` beside its time; `poseOf` puts it in the pose while it lasts
  (the activity's own face still wins). A meeting's face (step 10b) goes
  this way, so a chibi shows it too.

**Later, with the chibi's design:** the walk (`poses: stand, walk`; legs
swing and arms counter-swing by `gait`) and Elizabeth's own parts (feet
by `gait`; the faces it can show).

**Tests.** `faceLook`: 高杉's `happy` is his own 开心 (ripple); a state his
set lacks uses the designed one; `sleepy` is its own entry with no
background; `neutral` is nothing. A picture given `surprised` plays 惊讶's
movement and no symbol, and `neutral` returns it to its own motion; the
activity's face wins over a passing expression. A weighted face stays the
same through one activity, and over a seeded run 高杉's carried faces come
out about 4 : 1. A chibi given `face: "sleepy"` closes its eyes, stops
blinking and lengthens the breathing period, and normal breathing returns
after it; every face word draws something on the chibi. Later, with the
walk: a chibi given `gait` 0 and 0.5 has its legs on opposite sides.

**Done when** faces change on the chibi and on pictures, the suite passes
and the user approves the look; the walk's part, when a walking chibi
steps in time with its rise and fall.

**6b and 6a's faces built (2026-12-25), look not yet approved.** As
above; the emoticons live in `chibi/faces.ts` (`emoticonFaces`, drawn once
and hidden, shown one face at a time; `BLINKING`: only `neutral`,
`surprised` and `speechless` blink). Tests: `faces.spec.ts`,
`chibi-faces.spec.ts`, `image-adapter.spec.ts`.

---

## Step 7: Inner layer: sit, lie, back view; silhouette

**Goal.** Sitting, lying and back views exist; models without them still
read correctly.

**Changes**

- `chibi/adapter.ts` caches the three drawings from `chibi/draw.ts` as
  needed. Each drawing uses the same floor anchor. `setPose` returns its
  width, height and horizontal head offset.
- `figures/motion.ts` switches drawings halfway through a dip while
  entering or leaving a rest. Existing sleep and doze activities request
  the prone and knee-hug drawings. A motion row can specify `view: "back"`.
- `avatar/scene.ts` filters the model with a vertical gradient from
  character colour to blue-green ink. It removes the filter on return
  to the front and converts the drawing measurements to scene pixels.
- `home/scene.ts` positions the shadow, hit area, nameplate, speech and
  sleep mark using those measurements. The standing size still governs
  placement and stride. A wide prone figure shifts inward at screen edges.

**Tests.** Check pose fallback, transition timing, colour changes and exact
restoration of front pixels. Check both phone edges with the head facing
outwards and the floor anchor unchanged.

---

## Step 8: Arrivals and departures

**Goal.** No figure crosses the scene's edges. Every arrival and departure
is a puff in place, a new character's included. (Design §2.2.)

**Changes**

- `figures/machine.ts`
  - `enter` with way `poof` (appears where it will stand: `fade` and
    `squash` grow in during `in`). The only way for now.
  - `exit` with way `poof` (squash and fade out during `out`, in place);
    then `gone`.
  - `enterFigure` and `leaveFigure` replaced; the `leave` event becomes
    `exit`; `recall` during an `exit` plays the puff in again where it
    stands. The `drop` and `leave` activity names go, with `dropFigure`
    and the fall in `lift`; a new character appears in a puff on the spot
    beside its card.
  - Effect `poof`, for the scene to draw the smoke. Still: a 150ms fade
    in place, no smoke.
- `home/scene.ts`
  - Arriving during the visit (back from the cast, newly checked) and
    back from the floating window (by the lantern), and a new character
    (beside its card): `enter` / `poof`. Every departure (sent on stage, unchecked,
    hidden, 「属性关闭」): `exit` / `poof`.
  - Carries out `poof`: `puff(...)` at the figure's feet, sized to it.
- `home/effects.ts` (new): `puff(stage, x, y, size)`, a few soft circles
  drawn with Pixi `Graphics` that grow and fade over ~400ms, then remove
  themselves.

**Tests.** Pure: `enter` and `exit` by `poof` stay where they are; their
fade and squash over `in` and `out`; `recall` during `exit`; still fades
with no `poof` effect. Page: sent on stage, unchecked, or back from the
cast, the figure never crosses the scene's edges and disappears or
appears where it stands; a new character appears in a puff beside its
card. Replace "arriving figures walk in from a side…", "one sent on stage
walks off" and "a new character falls onto the spot with a bounce".

**Docs.** CHARACTER_PAGE_V2 §3 (arrivals and departures); the top comment
of `home/scene.ts`.

**Done when** no figure crosses the edges, every model kind puffs in and
out, and the suite passes.

**Done (2026-12-23).** As built:

- `machine.ts`: `enterFigure(state, still)` and `exitFigure(state,
  still)` (400ms, or a 150ms fade with reduced motion); the `exit` event
  replaces `leave`, with effect `poof`; `drop`, `leave`, `dropFigure`,
  `leaveFigure`, `FIGURE.offstage` and `FIGURE.drop` are gone;
  `leaveSpeed` is now `brisk`. A pin while a figure is still appearing
  waits for the arrival (the `pending` of step 4). With reduced motion
  only `enter` and `exit` advance.
- `motion.ts`: outer recipe `fade` (`way` in or out; fades and grows
  from, or sinks to, squash 0.7); with reduced motion, the fade only.
- `home/effects.ts`: `Effects` with `puff(x, y, size)`, stepped by the
  scene's frame, sorted by the feet (zIndex `y + 1`).
- Back from the floating window: a puff where it will stand, not yet by
  the lantern.
- Test hook: `.backstage-layer[data-puffs]`, puffs this visit.

---

## Step 8b: Marks

**Goal.** A sleeping figure shows a "zzz" beside its head, whatever its
model. (Design §2.9, §2.10.)

**Changes**

- Vocabulary: `mark`, first value `zzz` (already in design §2.8).
- `figures/motion.ts`: a `mark?` field in the motion row
  (`MOTION.character.sleep.mark = "zzz"`); `markOf(state, voice, still)
  → MarkName | undefined`, pure: the row's mark, none while speaking.
  Kept out of `Pose`: the model never sees it.
- `home/effects.ts`
  - `Mark`: a small Pixi `Container` with a few "z" shapes drawn with
    `Graphics` (no font needed), each floating up and fading, staggered,
    in a loop. Still: one static "z".
  - Added as a child of the figure's container, beside the shadow and
    `root`, at the top of the drawn figure and to the side it faces; so it
    follows the figure and sorts with it, without flipping or squashing.
  - Shown, swapped or removed when `markOf` changes; destroyed with the
    figure.
- `home/scene.ts` `apply`: `markOf(…)` each frame; the mark's place
  follows the drawn height and `lift`. A half body dozing behind its piece
  shows it too.
- The body button's label: none yet (decide with step 14 whether
  「睡着了」 is added).

**Tests.** Pure: `markOf` gives `zzz` while asleep, none otherwise and
none while speaking; still the same. Page: a sleeping figure has a mark
(test hook: `data-mark` on the actor), none after it wakes; reduced
motion: the mark does not move.

**Review.** Screenshots of the mark beside a chibi, a picture and a half
body, wide and portrait, for approval of the look before the step is
done.

**Done when** the look is approved, every model kind shows the mark while
asleep, and the suite passes.

**Built (2026-12-23), look not yet approved.**

- `motion.ts`: `MarkName` (`zzz`), `mark` on the `sleep` and `doze` rows,
  `markOf(state, voice, figure)`.
- `home/effects.ts`: `MarkView`, three "z"s drawn as `Graphics` strokes
  (ink `#3d4a5c`), each floating up and to the side it faces over 2.4s,
  0.8s apart, fading in and out; still: one "z". Size: 12% of the drawn
  width (at least 8px), at 92% of the drawn height, 32% of the width to
  the facing side.
- `home/scene.ts`: one `MarkView` per figure while it has a mark, in the
  figure's container and kept last (above the model after a switch).
- Test hooks: `data-mark`, and `data-lean` beside `data-squash` and
  `data-lift`.

**Redesign (2026-12-25), built with the states' symbols and backgrounds,
look not yet approved.** Marks come from the face (BACKSTAGE_BEHAVIOUR §2.8
"Faces", §2.9):

- `marksOf(face, voice, set)` (`figures/motion.ts`) replaces `markOf`: the
  symbol and the background of the look the figure's face borrows
  (`faceLook`, step 6) in its character's set; no symbol while its bubble
  shows. The rows lose `mark`, and `MarkName` gives way to the states'
  symbol names.
- `MarkView` is gone: the mark is the shared symbol drawing
  (`image/symbols.ts` `SymbolView`, ported from the states prototype's
  `markers.ts`), the same code the stage uses for a state's symbol. Only
  the placement differs: beside the head on the side the figure faces
  (`facing` × 32% of the drawn width, 92% of its height up, with `lift`),
  about 21% of the figure's smaller side, outside the model, last in the
  figure's container.
- The face's background is a soft patch behind the figure
  (`image/backgrounds.ts` `BackgroundView`, ported from `background.ts`),
  first in the figure's container, so it sorts with the figure by its foot
  line and never flips or squashes.
- Test hooks: `data-mark` (the symbol) and `data-background` on the
  actor. Reduced motion: both still (a single Z).

---

## Step 9: Behaviour table

**Goal.** What a figure does next depends on what it is doing.

**Approve the table first.** Before any code, draft the behaviour table
with the user and get it approved: for each free activity, how long it
lasts, what may follow it and how likely, its guards (sleep only after a
while awake), which flourishes it allows and how often, and the target
shares of time (resting, walking, flourishes, naps). Record the approved
choices in BACKSTAGE_BEHAVIOUR.md beside the vocabulary, with the
generated diagram; the exact numbers live only in `figures/behaviour.ts`.

**Changes**

- `figures/behaviour.ts`: `BEHAVIOUR[species][activity]` with
  `lasts: [min, max]`, `next: { activity: weight }`, `flourishes: {
  kind: rate per second }` (from step 4's `FLOURISHES`), `guard?` (pure:
  sleep only after a while awake). `at` is reserved for step 10. Directed
  activities stay event-driven in `machine.ts` and override free ones.
- `next()` looks up the row: candidates from `next`, filtered by guards,
  chosen by weight, the length drawn from `lasts`. Replaces
  `FIGURE.chances`.
- `startFigure` (opening the page): the starting activity from the
  table's long-run shares, at a random point of its length (some are
  already asleep). `placeFigure` stays for figures that appear in a puff.
- `Context` gains a scene-wide flourish allowance: `Context.flourishing`
  (how many other figures play one now), at most
  `FIGURE.flourishesAtOnce` (one).
- A walk's way (BACKSTAGE_BEHAVIOUR §2.8a): `step`, as today, or `poof`. A
  `poof` walk keeps the walk's start and end (`x, y` → `to`) but runs on
  a fixed time, not the walking speed: it fades out with a puff at the
  start (~0.4s), jumps to `to` facing its way, fades in with a puff at the
  end (~0.4s), then `next()` as usual. The scene draws both puffs
  (`puffAt`, step 8); the figure's depth, tag, bubble and marks jump with
  it. Which models use which way is open (BACKSTAGE_BEHAVIOUR §6, item 14).
- Base weights only. Personality and needs plug in [later](#later) as
  weight factors without changing this structure.

**Starting shares** (simulated, BACKSTAGE_BEHAVIOUR §2.8b): desktop
resting 68%, walking 23%, napping 8%, spring 0.2%; phone resting 82%,
walking 9%, napping 9%; a hop about every 1¾ minutes per figure.

**Tests.** Every free activity reachable, with a way out and positive
weights; a seeded ~100k-tick run within the target shares; never outside
its area unless exiting; a Mermaid diagram generated from the table into
the design doc.

**Done when** the table is approved and recorded, the shares hold in the
simulation, and the user agrees they look right on the page.

**9a built (2026-12-25), look on the page not yet approved.** The table
in `figures/behaviour.ts` (`BEHAVIOUR`, `choose`, `longRunShares`), naps
only after `NAP_AFTER` awake, strolls of 8–30% of the width
(`strollTo`), `startFigure`, the flourish allowance; `lie` is no longer
an activity. 9b, the walk's `poof` way, waits for BACKSTAGE_BEHAVIOUR §6,
item 14.

---

## Step 10: Places

**Goal.** Some activities happen only at a particular piece of furniture
or figure.

**Decisions (2026-12-26).** The first places: the table's long side, split
into two places, one figure each; a figure there stands behind the table
(which hides its legs) and faces the viewer. A figure goes there for its
own activity, `table` (BACKSTAGE_BEHAVIOUR §2.8b: 15–30 s, then idle 50 ·
walk 30 · doze 20; idle → table 8), not as a kind of `sit`. Every figure
is assumed to stand on the floor (pictures on a base, BACKSTAGE_BEHAVIOUR
§6, item 15), so places need no half- or full-body rule. Until step 7 a
figure at the table stands.

**Changes**

- `figures/room.ts`: `Place` (`id`, `kind`, the piece it is on, its spot
  as shares along the piece's long side and just behind its foot line,
  `view: "front"`, `capacity: 1`, `for: ["character"]`); the table lists
  its two places; `places(stage)` gives every place with its spot in
  scene pixels, in both compositions. Places on a figure, `urgency` and
  the world come with steps 11 and 12.
- `figures/behaviour.ts`: the `table` row, `at: "table"`. A row's `at`
  names the kind of place it needs (as `fill`'s `"bowl"`); `choose` leaves
  it out unless a free place of that kind is offered.
- `figures/machine.ts`: `Activity` gains `table`. `FigureState.place`: the
  place it holds, walking there or using it. `Context.places`: the places
  it may use (free ones, and its own). Starting an activity whose row has
  `at` walks to a free place of that kind first; on arrival the activity
  starts there, facing the viewer. The place is freed when the activity
  ends or anything else starts (carried, pinned, making room, a bump);
  its place gone ends the activity; at its place a figure follows the
  place's spot (after a resize).
- `figures/motion.ts`: the `table` row (`sit`, `neutral`, still, 300ms /
  300ms).
- `figures/meeting.ts`: a figure walking to its place does not bump, so it
  keeps its place.
- `home/scene.ts`: for each figure, `Context.places` from the furniture's
  places, without those other figures hold. Until pictures have their
  base, a half body is offered only the places on the piece it stands
  behind, in the stretch it owns there, moved onto its line
  (`placesOnLine`: as near across as its line allows, at the line's
  height); it only slides, and the piece keeps hiding its cut. The screen
  has no places.

**Tests.** An `at` activity is never chosen without a free place; two
figures never claim one place beyond its capacity; a figure ends the
activity when its place disappears; depth at a place behind a piece is
under the piece.

**Done when** figures use the first places on their own and never crowd
one.

**Built (2026-12-26), look not yet approved.** As above: the table's two
places at 30% and 70% across its long side, 55% down its height (behind
its foot line, so it hides the feet); `places(stage)` and `placesFor(all,
held, own)` and `placesOnLine(all, slot)` in `room.ts`; `keepPlace` in
`machine.ts` (follows the spot; its place gone ends the activity, or drops
it on the way); test hook `data-place`. A half body is wide (about 180px
on a 1440px scene), so its line behind the table is short and the places
come onto its line, a little inward of their spot. Tests: `places.spec.ts`
(the two places in both compositions, one figure each, walking there and
using it, letting go, the place gone or moved, a half body behind the
table along its line and none behind the screen) and, in `home.spec.ts`,
figures going to the table on their own, one per place. Until step 7 a figure at the table
stands, so its head reaches above the floor's back edge; on opening the
page nobody starts at the table (the long-run shares leave places out).

---

## Step 10b: Meetings by chance

**Goal.** Two figures that bump into each other react: the group's
encounter at its chance, otherwise a face or an activity
(BACKSTAGE_BEHAVIOUR §2.11). No place, no line and no greeting activity:
the scene notices the bump and tells each figure its part.

**Changes**

- `figures/meeting.ts` (pure): `MEETING` (reach, cooldown, the group's
  chance, the outcome weights, and the faces and activities, set by
  hand), `canMeet`, `touching`, `bumps` (a pair counts once when it starts
  touching; cooldown; a figure bumps into one other at a time; a figure
  checked for the first time bumps into nobody it already touches; the
  touches of a figure in the user's hands, `Meeter.handled`, are not
  remembered, so a figure put down beside another meets it once let be)
  and `chooseMeeting` (nothing when neither list has anything).
- `home/scene.ts`: after every figure's tick, `bumps` over the floor
  figures (`free`: `canMeet`; `handled`: carried, or just put down until
  the pointer leaves it, `justPut`; a figure in a half-body slot never
  bumps until pictures have their base), keeping `MeetingMemory` from
  frame to frame. For each pair, `chooseMeeting`, with whether the two form a
  saved group (no until groups exist), then:
  - face: each figure gets `{ type: "express", face }`, a passing face
    with its word (step 6a): every model that shows faces shows it its own
    way (a picture the state's movement, the chibi its emoticon), with its
    symbol beside the head and its background behind (step 8b).
  - activity: each figure gets `{ type: "meet", activity }`.
  - group: the group's encounter, with the groups work.
- `figures/machine.ts`: the `meet` event starts the given free activity
  at once, its length from the behaviour table (`begin`, shared with
  `next`; the table's guards are skipped). It interrupts like `pin`: a
  sitting figure plays a short `out` first. Ignored while busy (carried,
  pinned, making room, waiting for another event) and for an activity
  that needs a place.

**Tests.** `meeting.spec.ts`: the table names only faces that exist and
free activities that need no place; touching across and in depth; one
bump per touch, then the cooldown; only free figures, one other at a time;
a figure that has just appeared bumps into nobody it already touches; a
figure in the user's hands touches nobody until let be; the outcome
shares; the `meet` event (starts at once, a sitter gets up first, never
while busy or for a place's activity). `home.spec.ts`: over a visit, two
figures bump and both show what it led to; a figure put down beside
another meets it once the pointer leaves it.

**Done when** two figures that bump react once, and the user agrees it
looks right on the page.

**Built (2026-12-25): `figures/meeting.ts`, the scene's part and the
`meet` event, with their tests.** The look on the page is not yet
approved. Fixed 2026-12-26: two figures put together by hand never met,
because a bump needs a new touch while both are free, and the touch began
while one was carried or under the pointer; the touches of a figure in
the user's hands are no longer remembered.

**Redesigned by step 10d (2026-12-26).** A bump no longer always leads to
something at once: a meeting lasts, both stand `together`, and the face
and activity outcomes give way to a face at the start of the meeting.

---

## Step 10c: Groups

**Goal.** Two characters who bump into each other can become a group with
one click on a heart. When a group's members meet again, they stay
together for a while. The roster lists the groups, and a group opens a
card like a character's.

**Decided (user, 2026-12-26).**

- A bump between two characters who form no group shows a heart button
  above them, every time. Clicking it creates the group: saved, listed in
  the roster, and named by its members' names joined with "x" (for
  example 「桂x高杉」).
- Once two characters form a group, their bumps show no heart.
- A group's encounter lasts 10 s: the two stay together. No combined
  figure for now: the two figures side by side, with a pink bubble above
  them, stand in for it.
- The roster: after all the characters, one 「小组 N」 entry; its expand
  button lists every group, and a group opens its card, like a character
  card.
- This replaces CHARACTER_PAGE_V2's "only a deliberate overlapping drop
  creates a group" and its temporary editor entry. A drop still works: a
  figure put down next to another meets it (step 10b), and the heart
  shows.

**Details, decided (user, 2026-12-26; proposed defaults, the bubble
changed).**

1. The heart stays until the two part, or for 6 s at most.
2. Clicking the heart also starts the group's first encounter at once.
3. A later bump of a group's members leads to the encounter at the
   group's chance (`MEETING.group`, now 50%); otherwise a face or an
   activity, as now.
4. The pink bubble shows a small heart (♡) only, not the group's name.
5. During the encounter both stand still and a click reacts as usual.
   Dragging one away, pinning it beside its card or sending it on stage
   ends the encounter for both. Neither bumps anyone else meanwhile.
6. The group card: its name (from the members, not editable), its members
   (each opens its own card), the group's 台下台词 (edited as on a
   character card) and 「删除小组」 (a confirmation counting its lines). No
   colour picker (the members' colours blend); no models until a combined
   figure exists.
7. Groups of two for now; trios later.
8. The name follows the roster's order of the members.
9. While 「属性关闭」 hides a member, its groups are not listed (a hidden
   built-in's groups stay inactive).

**Changed by step 10d (2026-12-26).** The encounter becomes a meeting in
group mode, 15 s like every meeting of a group; the heart shows for the
whole meeting (not 6 s, nor until the two part), and its click starts
group mode for a fresh 15 s; a later bump of a group's members meets by
hand always and by chance otherwise, in group mode at the group's
chance; in their meetings the members say the group's lines.

**A group is neither an activity nor an event.** It is saved data
(`ReaderData.groups`, like a character). Being together is an activity of
each member, `together` (a new vocabulary word, added to
BACKSTAGE_BEHAVIOUR §2.8 first), started by an event from the scene, as a
bump's `meet` is. The heart's click is a user action the scene passes to
the app.

**Changes**

- `app/src/groups.ts` (new, pure): `groupOf(groups, a, b)` (the group with
  exactly these members), `createGroup(data, pair, order, name)`
  (`group_<uuid>`, members in the roster's `order`, with its own off-stage
  list; an existing group of the pair comes back unchanged),
  `groupName(group, name)` ("桂x高杉"; never stored), `deleteGroup(data,
  id)` (the group, its list and its lines).
- `store.ts`: `newPool` for a group owner too, and `ensurePools` gives a
  group without one its list (the existing code keeps a group's list while
  the group exists).
- Vocabulary and tables: the activity `together`. Its behaviour row: it
  lasts 10 s, then idle or walk; nothing else ever chooses it. Its motion
  row: `stand`, `neutral`, still. `canMeet` is false while together.
- `figures/machine.ts`: the bump's `meet` event, with the activity
  `together`, starts it at once (a sitter gets up first); its 10 s come
  from the behaviour row. It is in `RULES.free`, so a grab, or a click's
  activity, can end it. With reduced motion its clock still runs, and it
  ends into idle.
- `home/scene.ts`, after a bump (`meet`, `carryOutMeeting`):
  - an ungrouped pair gets the heart: a page element above the pair,
    `actions.makeGroup(a, b)` on its click, removed when they part or
    after 6 s (`HEART`);
  - a grouped pair's "group" outcome starts the encounter: `together` for
    both, and the pink ♡ bubble above the two;
  - the heart's click starts the pair's first encounter, in the scene;
  - the scene ends the encounter for both when either leaves `together`:
    the other stands (`start` with `idle`); the bubble hides while either
    speaks;
  - `chooseMeeting(grouped, …)` gets the real answer (`actions.grouped`).
- `main.ts`: the scene's actions `makeGroup` (creates and saves the group,
  redraws) and `grouped`.
- `home/roster.ts`: the 「小组 N」 entry with its expand toggle, and the
  group rows.
- `home/group-card.ts` (new): `renderGroupCard` (name, members, lines,
  delete); `home/card.ts` shares its off-stage list (`offStage`, for a
  character or a group); `home/door.ts` tries the group card first;
  `view.card` can hold a group; `main.ts` passes the backstage only a
  character card's id (a group card has no figure beside it).

**Pieces**

| Piece | What | On the page |
| --- | --- | --- |
| 10c-1 | `groups.ts` and a group's off-stage list, with tests | nothing |
| 10c-2 | The heart after a bump creates the group; the roster's 「小组」 entry lists the groups | yes |
| 10c-3 | The encounter: `together`, the pink bubble, the group outcome of later bumps | yes |
| 10c-4 | The group card: its lines and 「删除小组」 | yes |

**Tests.** `groups.spec.ts`: create, find, name and delete; one group per
pair; its off-stage list. Rules: the `together` event, its end, and no
bumps while together. `home.spec.ts`: a bump of an ungrouped pair shows
the heart; clicking it lists 「桂x高杉」 under 「小组」, and the two stand
together with the pink bubble; carrying one away ends it for both; a
later bump shows no heart, and at the group's chance the two stand
together; the group card edits its lines and deletes the group.

**Done when** the user can make a group from a bump, find it in the
roster, open and edit it, and see its members meet as a group.

**Built (2026-12-26): 10c-1 and 10c-2.** The look on the page is not yet
approved. `groups.ts` with `groups.spec.ts`; `store.ts` `newPool` and
`ensurePools` for groups (`groups.ts` and `store.ts` import each other,
as `characters.ts` and `store.ts` do). The heart: `HEART` in
`home/scene.ts` (6 s at most; gone once the two are more than 1.5 figure
widths apart across, or a quarter of the floor's depth). It floats 34 px
above the higher head, with its hop, so it clears the tag (name, 上场, ⇄)
that the figure just put down still shows. A bump of an ungrouped pair
still has its face or activity, and the heart comes too; until 10c-3,
`chooseMeeting` still gets `false`, and the heart's click starts no
encounter. The roster: 「小组 N」 between the characters and 「已隐藏」 (N
counts the groups listed); `view.groupsOpen` shows each group's name. A
group's row opens nothing until 10c-4.

**Built (2026-12-26): 10c-3.** The look on the page is not yet approved.
`together` in the vocabulary (`Activity`, `RULES.free`), its behaviour
row (10 s; idle 50 · walk 50; no row leads to it) and motion row (stand,
neutral, still); `meeting.ts` `canMeet` is false while together, and
`inEncounter` (together, or about to be: a sitter getting up). The
scene: `startEncounter` (from the group outcome and the heart's click),
`placeEncounters` each frame, `endEncounter`; the bubble
(`.backstage-together`, a pink pill with a tail and ♡, read as
「桂和高杉在一起」) sits where the heart did, 6 px higher so its tail clears
a figure's tag. The heart and the bubble share `overPair`. A member's
switch (⇄) leaves the encounter running: the two show as separate
figures until the combined figure exists. Found while testing: the page
tests' `meetByHand` could press a figure already at its spot, a click
whose line kept it from bumping; the spot now keeps away from it.

**Built (2026-12-26): 10c-4.** The look on the page is not yet approved.
`home/group-card.ts`: the header 「小组卡」; the members' chibis side by
side, the name and 「你结成的小组 · 保存在这个浏览器」; 成员, a button per
member opening its card; 台下台词; 「删除小组」, whose confirmation reads
「删除小组「桂x高杉」？…」 with 「N 句台下台词」 and has the delete-character
look; confirmed, the card closes. The card's accent mixes the two members'
colours (`color-mix`). A group's row in the roster opens it; a group with
a hidden member has no card. Deleting a group during its encounter ends
the encounter. The delete-character dialog names a character's groups
「AxB」 too.

---

## Step 10d: Meetings that last

**Goal.** A meeting is something that lasts: the two stand together for a
while, each with a face, then one walks away. A figure the user puts
down beside another always meets it, at once; figures that bump while
wandering meet only sometimes (BACKSTAGE_BEHAVIOUR §2.11, redesigned). In
a group's meeting, the members say the group's lines.

**Decided (user, 2026-12-26).**

- A bump leads to a meeting: always by hand (a figure put down next to
  another, at once, even with the pointer still on it and within the
  cooldown), by chance while wandering (`MEETING.chance`, 30%);
  otherwise the two pass by.
- A meeting lasts 5 s for two who form no group and 15 s for a group,
  in either mode (`MEETING.lasts`): both stand `together`, side by side,
  and each shows a face at the start. The activity outcome goes.
- Two who form no group: the heart, for the whole meeting. Its click makes
  them a group and starts group mode for a fresh 15 s.
- A group: group mode at the group's chance (`MEETING.group`, 50%), with
  the pink ♡ bubble; otherwise only the faces, and deleting the group then
  changes nothing.
- Group lines: each is said by one member, chosen with speaker chips in
  the group card; a new line goes to the other member than the line
  above, the first to the first member. In any meeting of the group (both
  modes), a member whose click reaction is a line says one of the group's
  lines it says; with none there, one of its own. Outside a meeting, its
  own lines only.
- The end: one, at random, walks away (keeping clear of the other's spot),
  the other stands. Earlier, for both, when either is dragged away,
  pinned, sent on stage or given an activity by a click, or when the
  group is deleted during group mode. With reduced motion it ends on
  time and nobody walks.
- Members of a meeting bump nobody: a third figure passes by.
- Put down beside a sleeper or a busy figure, a figure meets nobody.
- The activity keeps its name, `together` (the body's part); "meeting" is
  the pair's, kept by the scene.
- Decided 2026-12-27: two who form no group `greet`, a group's members
  (in group mode or not) stand `together`. Each activity has its own
  motion row, so the two kinds of meeting can show different faces, set
  by hand (one face or several by weight); both start `neutral`.

**Changes**

- `figures/meeting.ts`:
  - `MEETING`: `reach`, `cooldown` (by chance only), `chance` (0.3),
    `lasts` (`{ ungrouped: 5_000, grouped: 15_000 }`), `group` (0.5) and
    `faces`; `outcomes` and `activities` go.
  - `Meeting`: `{ group: boolean; faces: [FaceName?, FaceName?] }`.
  - `chooseMeeting({ grouped, byHand }, random)`: none for a wandering
    bump that misses the chance, else a meeting, in group mode at the
    group's chance.
  - `bumps`: a `Meeter` just put down (`byHand`) touches at once, even
    with either figure under the pointer, and skips the cooldown;
    carried (`handled`), it still touches nobody. A figure under the
    pointer or keyboard focus (`held`) keeps a touch it had but starts
    none until it is let be.
  - `inEncounter` becomes `inMeeting`.
- `figures/machine.ts`, `figures/behaviour.ts`: `together` stays free (a
  grab, a click's activity end it) but never ends on its own, like
  `stay`; its behaviour row and the reduced-motion clock go (the scene's
  clock ends it).
- `home/scene.ts`: one map, `meetings` (the pair, `group`, `until` and
  its mark: the heart, the pink bubble or none), replaces `hearts` and
  `encounters`; the bump memory is now `touches`:
  - on a bump: `chooseMeeting`, then `startMeeting`: both get `meet`
    with `together`, and `express` with their faces; the mark; `until`
    from `MEETING.lasts` (grouped or not);
  - each frame, `placeMeetings`: a member that left `together` ends it,
    and the other stands (`start` with `idle`); past `until`, one at
    random walks away (`start` with `walk`, avoiding the other's spot)
    and the other stands; in group mode, the group deleted ends it;
    otherwise the mark goes above the two (`overPair`), the bubble hidden
    while either speaks;
  - the heart's click: `makeGroup`, then group mode: the bubble replaces
    the heart, `until` 15 s on;
  - the put-down: the figure is `byHand` for its bumps in the next frame
    (`dropped`, replacing `justPut`);
  - `HEART` becomes `MARK`, with only `above`;
  - `react`: a member in a meeting passes its partner to `lines`.
- `main.ts`: `grouped` and `makeGroup` unchanged; the action `lines(id,
  partner?)`: with a partner it forms a group with, the group's lines
  `id` says, else its own.
- `home/card.ts` `offStage(app, owner, members?)`: for a group, speaker
  chips on each line (`setSpeakers`, `lines.ts`); a new line goes to the
  other member than the line above, the first to the first member.
- `lines.ts` `newLineSpeakers(data, collection, after?)`: a group's new
  line gets one member, the one after whoever says the line above
  (`insertCustom` passes `after`).

**Pieces**

| Piece | What | On the page |
| --- | --- | --- |
| 10d-1 | A meeting lasts (5 s, a group's 15 s): `together` for every pair, the faces, the heart or the bubble for the whole meeting, the walk away at the end | yes |
| 10d-2 | A figure put down beside another always meets it, at once | yes |
| 10d-3 | Wandering bumps meet only by chance | yes |
| 10d-4 | Group lines: one speaker each, chosen in the group card; said by that member in the group's meetings | yes |
| 10d-5 | `greet` for two who form no group, `together` for a group: each its own motion row and face | yes |

**Tests.** `meeting.spec.ts`: `chooseMeeting` by hand always, by chance at
its share, group mode at the group's chance, a face each; `bumps` by hand
at once and within the cooldown, never while carried; put down beside a
busy figure, nothing, then or once it is free; a figure under the pointer
starts no touch but keeps one it had; `together` never ends on its own. Rules for the end: who walks and who stands. `lines`
or `groups` specs: a group's new line gets one member, the next the
other. `home.spec.ts` (the meeting's time with `page.clock`): put down
beside another, the heart shows at once, without moving the pointer, and
goes after 5 s with one walking away; its click turns it into the pink
bubble for 15 s; carrying one away ends the meeting for both; members of
a meeting bump nobody; the group card's speaker chips; in a group's
meeting a member says the group's line, after it its own.

**Done when** meetings read on the page as the user designed them: a
drop always meets, the heart stays for the meeting, a meeting ends with
one walking away, and a group's members say its lines when they meet.

**Built (2026-12-26): 10d-1.** The look on the page is not yet approved.
As in the changes above: `MEETING.lasts`, `Meeting`, `chooseMeeting`
(every bump still meets), `inMeeting`; `together` waits for the scene;
the scene's `meetings` (`Ongoing`), `startMeeting`, `markMeeting`,
`placeMeetings`, `endMeeting` and `MARK`. Found while testing, older than
10d: during a quick drag the figure lags a frame behind the pointer, so
the pointer leaves it early and is over the other figure at the drop. The
dropped figure then stayed "just put down" for good (the pointer never
left it again), and the other, under the pointer, had its touch recorded
while it could not meet, so no meeting came. Fixed with `held` (above)
and by marking a figure just put down only while the pointer is over it.

**Built (2026-12-26): 10d-2.** `Meeter.byHand` and the scene's
one-frame `dropped`; `handled` means carried only. A by-hand pair
ignores the pointer for both figures and the cooldown; a busy partner
(asleep, at a place, in a meeting, speaking) still meets nobody, then or
when it is free again.

**Built (2026-12-27): 10d-3.** `MEETING.chance` (0.3) and
`chooseMeeting({ grouped, byHand }, random)`; the scene tells it whether
either figure was just put down. A wandering bump that misses still
starts the pair's cooldown (`bumps` records it), so the two do not try
again at every brush. The page test of wandering meetings puts nobody on
stage, so all four figures wander and more pairs bump.

**Built (2026-12-27): 10d-4.** `newLineSpeakers` with `after` (the
members take turns); the group card's speaker chips (`offStage` with the
members, `speakersOf`: the reader's speaker discs, a member's initial,
the speaker ringed); `main.ts` `lines(id, partner?)` (the group's lines
the member says, only non-empty ones, else its own); the scene's
`partnerOf`. Only a click's line comes from the group's lines; how the
combined figure (later) speaks is still open.

**10d-5 (decided 2026-12-27, not built).** A new activity `greet` beside
`together`:
- `figures/machine.ts`: `greet` in `Activity` and `RULES.free`, held
  until told like `together` (`stepFigure`).
- `figures/motion.ts`: its row (`stand`, `neutral`, still); `together`'s
  row stays, its face now a group's own.
- `figures/meeting.ts`: `canMeet` and `inMeeting` take both activities
  (one list of meeting activities).
- `home/scene.ts`: `startMeeting` sends `meet` with `greet` or
  `together`, by whether the two form a group; the heart's click switches
  the two to `together` with group mode.
- Tests: the meeting activities in the rule tests; the page tests'
  `together` checks for two who form no group become `greet`.

---

## Step 10e: The group figure and group models

**Goal.** In group mode the two characters' figures make way for one
figure of the group, with a model of its own: for now a placeholder
picture; later the stacked chibi and models the user adds
(CHARACTER_PAGE_V2 "Character groups").

**Decided (user, 2026-12-26 and 27).**

- In group mode the two figures disappear and the group figure stands in
  for them. It follows the meeting rule: after its 15 s it disappears,
  the two reappear side by side, and one walks away.
- No pink bubble with the group figure.
- For now its model is a placeholder picture.
- A group's meeting without group mode stays two figures standing
  `together` (10d-5); two who form no group `greet`.

**Defaults, to confirm (proposed 2026-12-27).**

1. The group figure stands still (`together`) for its 15 s.
2. The members are set aside: hidden, frozen in `together`, out of bumps
   and clicks; they reappear where the group figure stands.
3. The placeholder picture is drawn for the site: two silhouettes and a
   ♡, a whole body on a transparent background. Nothing is fetched from
   the web.
4. Clicking the group figure: one of the group's lines, whoever says it;
   with none, 「……」.
5. Dragging it ends group mode: the two reappear where it is put down and
   stand. Dropped on the lantern, the same for now; floating the group
   comes later (CHARACTER_PAGE_V2 "Floating window").
6. Opening a member's card, sending a member on stage, hiding a member
   (「属性关闭」) or deleting the group: the group figure splits first.
7. A puff when it appears and when it goes.

**Changes**

- Group models (`avatar/library.ts`, `public/avatars/`):
  - the placeholder picture (`group/placeholder.png`) and its catalog
    entry (`site:group:placeholder`, kind `image`, owner `group`: every
    group's);
  - a group's models: `list(groupId)` gives the placeholder; the group's
    default (`chibi`, the group chibi) resolves to it until the group
    chibi exists.
- `main.ts`: the scene action `groupFigure(a, b)` (the group's id, its
  name, its blended colour, its model); `lines` for a group id: the
  group's lines, whoever says them.
- `home/scene.ts`:
  - the meeting record holds the group figure (`Ongoing.figure`);
  - `combine(pair)` when group mode starts (at the group's chance, or
    after the heart's click): the members are set aside, and the group
    figure is placed at their midpoint and loaded (the existing loading
    path, its id the group's), standing `together`;
  - `split(pair)` when group mode ends: the group figure goes and the
    members reappear side by side at its spot; on time, one walks away;
  - the group figure's tag: its name (opening the group card), no 上场,
    no ⇄; it stays out of the bump check.
- Later: the stacked group chibi (`chibi/`, after step 7's `lie` pose)
  as the group's default model; models the user adds to a group (the
  group card's models section; deleting a group deletes them).

**Pieces**

| Piece | What | On the page |
| --- | --- | --- |
| 10e-1 | Group models: the placeholder picture, its catalog entry, a group's models in the library | nothing yet |
| 10e-2 | The swap: the group figure in group mode, and back into the two | yes |
| 10e-3 | The group figure's click, drag and lantern | yes |
| 10e-4 | The stacked group chibi as the default model (after step 7) | yes |
| 10e-5 | Models the user adds to a group, in the group card | yes |

**Tests.** The library: a group's models and its default.
`home.spec.ts` (the meeting's time with `page.clock`): group mode hides
the two and shows one figure with the group's id and a picture model;
after 15 s it is gone, the two are back, and one walks off; deleting the
group, or opening a member's card, splits it at once; a click on it says
a group line; a drag splits it where it is put down.

**Done when** group mode shows the group figure and the meeting dissolves
back into the two, as the user designed it.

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

**Decision first.** Where the bowl stands in both compositions.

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

## Step 14: Reactions to the user

**Goal.** Figures answer handling, by one table instead of scattered
switches.

**The table first.** The reaction table is
[BACKSTAGE_BEHAVIOUR §2.8c](BACKSTAGE_BEHAVIOUR.md#28c-reaction-table),
the same rows as `REACTIONS` in `figures/reactions.ts`; the user fills it
in by hand and approves it before it changes what figures do (from 14b).
Each row: when the user does something (click, quick repeated clicks,
pick up, put down, put down at a place, hover or focus) while the figure
is in some activities (or any), one of its reactions follows, by weight.
A reaction is one or more parts: a face, an activity, a hop, a line, the
model's own expression or motion, another model (a mark comes with its
face, BACKSTAGE_BEHAVIOUR §2.9). A reaction never adds a new kind of
state: each lands in a part that already exists. Decisions inside it:

- Does a click wake a sleeper, or does it start and keep sleeping?
  Decided 2026-12-26: it wakes up, surprised.
- Quick repeated clicks: how many, and what follows (for example
  `surprised`, then `angry`, then it walks away)? Decided 2026-12-26: the
  rows set by hand (from the 4th, for everyone and for 高杉).
- Can a figure be put down onto furniture (put down at the table, it
  starts `table`)? Decided 2026-12-26: yes, at a free place there. A drop
  onto another figure comes with groups.
- Hover: a small reaction, or none? None for now (no hover rows).

How `carried` looks is not here: it is the motion table's `carried` row
(step 4), with no face of its own since 2026-12-26, so a grab row's face
shows while the figure is carried.

**Changes**

- `figures/reactions.ts` (new, pure): `REACTIONS` per species, rows of
  `on` (the user action), `who` (characters by ID; none: everyone),
  `while` (activities, or `"any"`), `clicks`
  (from this many quick clicks in a row, `REPEAT.within` apart), `at`
  (put down at a free place of this kind) and `does` (the reactions,
  each a weight and its parts). `reactionTo(rows, action, situation,
  can, random)`: the most specific row that fits (`moreSpecific`: more
  quick clicks, then a place, then named activities, then a character's
  own; the order of rows does not matter), then a reaction by weight
  among those the model can do (`Can`); a part it cannot do is left out.
  `NO_REACTION`, a fixed rule: leaving, gone or carried, a click or hover
  gets nothing. It replaces `pickReaction` and the click switches in
  `RULES` (`deaf`, `clickWakes`); `stillWhileSpeaking`, `held` and
  `RULES.expression` stay as they are.
- `figures/machine.ts`: the `click` event carries what the model can do
  (`Can`) and whose figure it is, since the rules now choose. `update`
  applies the parts that are the figure's own: an activity started as a
  bump's is (a sitter or sleeper gets up first: a new `start` event waits
  for the `out`), a hop as a flourish (only where the activity allows
  hops), a face as a passing face word. The others (a line, an
  expression, a motion, another model) go to the scene in the `react`
  effect, which now carries the reaction as it happened (a hop or an
  activity that could not start left out); `applyReaction` does this for
  every action. 14c: `FigureState.clicks` (how many quick clicks, the
  time since the last; forgotten after `REPEAT.within`), counted on each
  click and passed to the table. 14d: `grab` and `put` carry `Can` and the
  character too; `grab` asks the grab rows for what it was doing (a face
  shows while carried); `put` finds a free place near the feet
  (`room.ts` `placeNear`, `PUT_REACH` 60 px) for a row's `at`, and a row
  starting that place's activity starts it right there, holding the
  place (`beginAt`). 14e: a new `hover` event asks the hover rows.
- `home/scene.ts`: works out what the model can do before it sends a
  click, a grab, a put-down or a hover (moved out of `react`: its
  expressions, its motions; never a switch, which is the tag's ⇄ button;
  a face word on every model); a hover is sent when the pointer or focus
  first comes onto a figure. `react` no longer chooses: it carries out the
  parts it is given (the bubble, the expression, the motion).
- For a picture, "an expression" is one of the states its situation
  allows (a click: 开心, 认真), kept only if the character's set has it: a
  reaction's `expression` list.
- Put down at a place: the free place near the figure's feet, of the
  row's `at` kind, starts its activity there (step 10).

**Pieces**

| Piece | What | On the page |
| --- | --- | --- |
| 14a–b | The changes above: the page reads the table, with the click rows set by hand (faces, hops, lines, motions; sleepers wake). One piece, since the rows no longer copy the old clicks. Built 2026-12-26 | yes |
| 14c | Quick repeated clicks: the count and its rows. Built 2026-12-26 | yes |
| 14d | Grab and put down: their rows, and put down at a place. Built 2026-12-26; the landing (a squash) not built, if wanted | yes |
| 14e | Hover: its rows (none yet). Built 2026-12-26 | none until a hover row |

**Tests.** Pure (`reactions.spec.ts`): every row names activities, faces
and states that exist, and an activity that needs a place only in a `put`
row at its kind; equal weights give each possible reaction an equal share,
in the row's order; `who` fits only its characters; the most specific row
that fits wins, whatever the order; the fixed rule (leaving, gone,
carried); no two rows of the real table tie; a part the model cannot do
is left out; a picture keeps to the listed states; the weights hold. The
rules are tested on rows of their own, so the table can be changed by
hand. `figures.spec.ts`: a click's row decides and the scene is told what
happened; a face for its time, a hop only where hops are allowed, an
activity once the last has got out (at once with reduced motion), never
while pinned or for a place's activity; quick clicks counted and
forgotten in time; a grab row's face while carried; put down at a free
place, its activity starts there, elsewhere the plain put row; hover
rows. Page: a click on a figure without lines says 「……」 (it may first
show a face, or wake up), and Enter does the same; a click never switches
the model; a figure put down at the table sits there, and away from it
simply stands.

**Done when** the table is approved and recorded, handling reads clearly
to the user, and the suite passes.

**Built (2026-12-26): 14a–b.** `figures/reactions.ts` (the table,
`reactionTo`, `who`); in `machine.ts` the click case, the `start` event,
`mayStart` (shared with the bump's `meet`), `Context.reactions` (tests
give their own rows) and the `react` effect carrying the reaction;
`pickReaction`, `ReactionKind`, `RULES.deaf` and `RULES.clickWakes` are
gone. `home/scene.ts`: `canOf`, `react(id, reaction)`, and the test hook
`data-reaction` (the parts in words, for example "line hop"). Found while
testing: the page redraws a moment after the card closes, and a redraw
moves the figures' buttons, which drops a figure's keyboard focus (older
than step 14; the page tests focus again).

**Built (2026-12-26): 14c–e, and the most specific row wins.** The
reaction table's rows set by hand (clicks, grab, put; no hover rows);
`reactions.ts` `moreSpecific`, `NO_REACTION`; `machine.ts`
`FigureState.clicks`, `applyReaction`, `beginAt`, the `grab`, `put` and
`hover` cases; `room.ts` `placeNear`; the scene sends grab, put-down and
hover with `canOf`. With the user's own change, `carried` shows no face
of its own, and 高杉's and 桂's carried faces became their grab rows.

---

## Later

Not in the order above; each fits without changing the structure.

- **Personality.** A bundle per character: behaviour weight factors and a
  character style (the motion overrides, structure built in step 4). New
  activities are never per character: they join the vocabulary; the table
  decides who uses them.
- **Character styles in use.** Which characters get which overrides (a
  different face, mark or rhythm for an activity). Faces only one
  character has (Okita's sleep mask, a nose bubble): the name joins the
  vocabulary with its fallback (`mask` → `sleepy`), only that character's
  chibi draws it and lists it in `Poseable.faces`, every other model falls
  back. Choosing a style on the card for user characters. Mapping an
  activity to a model's own expression (a Live2D "sleepy") goes with
  "capabilities read from files".
- **Needs.** Hidden drives on a third layer beside body and voice, scaling
  weights. Clicks count as attention.
- **Persistence.** Nothing is saved now. Options: saved state worked
  forward from a timestamp, or the real clock (sleepier at night).
- **Image inner layer.** `ImageAvatarModel` already bends a 25×25 mesh,
  and its `setEffect` already moves it without an engine change (`droop`
  could show a nap). A `setPose` could lean the mesh towards the walk,
  pulse its squash on each footfall, lower its base to sit, droop it to
  sleep, and claim `lean` from the outer layer. That part lives in the
  engine package, so it needs that change approved first. Further off:
  depth-map parallax, user-assisted rigging.
- **Live2D inner layer.** Standard parameters such as `ParamBodyAngleX`
  when the model has them.
- **Turning.** A card-like flip through zero width (~150ms) instead of an
  instant mirror: `FigureState.turning`, `flip` passing 0, the silhouette
  switching at `flip = 0`.
- **Drop.** A new character falls onto its spot with a squash and a
  bounce: `enter` with way `drop` (today's `dropFigure`, removed in step
  8).
- **The screen as the room's wing.** A door place on the screen where
  figures come out and leave: walk there, turn their back (inner back
  view or silhouette, step 7), fade behind the screen. Ways `screen` (and
  `stage` for 上场, perhaps with a hop first). Needs steps 7 and 10.
- **Capabilities read from files.** PNGTuber talk, blink, states and
  wiggle; Live2D standard parameters, motions and expressions; the image
  preset. Feeds `caps` and `pickReaction`.
