# Backstage behaviour

How the backstage figures live in the room: what they do, how they move,
how they come and go, and how the code for it is organised. This extends
[CHARACTER_PAGE_V2 §3](CHARACTER_PAGE_V2.md#3-backstage-scene) and prepares
step 7b in `local/implement_progress.md` (the chibi art and the figure
table). Guide steps 1–3 are built (the split, the furniture, the names);
the rest is not yet.

Status (2026-12-23): the decisions in §2 (with the vocabulary, §2.8) and
the code organisation in §4 are agreed. Needs, personality and persistence are still open (§6).
Effects stay simple for now: get the structure right first, then tune the
look. Keep the code extensible rather than designing every feature now.
How and in which order to build it: [BACKSTAGE_IMPLEMENTATION.md](BACKSTAGE_IMPLEMENTATION.md).

## 1. Where we start

[`app/src/figures.ts`](../app/src/figures.ts) holds the rules (pure):
the room's geometry (`ROOM`, `areas`, `furniture`, `halfSlots`), sizes, and
a state machine (`update`) with a body layer (idle, walk, hop, sleep, leave,
gone, stay, drop, carried) and a voice layer (line, passing expression).
[`app/src/home/scene.ts`](../app/src/home/scene.ts) turns time, clicks, the
card and the cast into events, carries out the effects, and draws the
backstage's own things (furniture, shadows, the DOM actors with nameplates
and bubbles). [`app/src/avatar/scene.ts`](../app/src/avatar/scene.ts) is the
shared model canvas, also used by the reader's stage. It knows nothing about
the backstage, and its `pose()` only sets lift, facing and lean.

What this gives today:

- **One global roll.** When an activity ends, the next is drawn from
  `FIGURE.chances` (walk 55%, idle 27%, hop 12%, sleep 6%), whatever came
  before.
- **Mostly walking.** By estimate, not measured: a walk averages about
  400px at 42px/s on desktop, so a figure walks about 75% of the time
  (about 60% on a phone). Sleep is under 10%, in naps of 6–14s.
- **Everyone starts idle.** On opening the page, no one is already asleep.
- **Sliding.** A walk moves the figure along a straight line; a hop is a
  480ms sine. Arrivals and departures walk in or off from beyond the edges.
- **Furniture only with half bodies.** `furniture(stage, halves)` returns
  the screen for the first half body and the table for the second.
- **A flat floor.** Walks go to a random point of one rectangle. The
  furniture, lantern and sign are only drawings or cover.
- **Nothing saved.** Each visit's random choices are forgotten.

## 2. Decisions

### 2.1 The furniture is always in the room

The folding screen and the low table are part of the room on every visit,
with or without half bodies, in the app and in the prototype. Their
positions stay as in [UI_IMPLEMENTATION_V2 "Half-body models"](UI_IMPLEMENTATION_V2.md#half-body-models).

Consequences:

- **Depth.** Floor figures and furniture are ordered by their foot line
  (the y where each touches the floor). A figure whose feet are behind the
  table's feet is drawn behind the table; the screen, near the front, hides
  figures that pass behind it. Half bodies stay behind their piece as now.
- **Where figures rest.** A free walk may pass behind a piece but never
  ends inside a piece's footprint. The current single `Avoid` becomes a
  list of places to keep clear (pinned figure, screen, table, sign).
- **Furniture has uses.** Pieces offer activities at places (§2.6).
  Later the screen may become the room's wing, where figures come out and
  leave (§2.2).
- **Furniture is data.** Each piece is one entry in a table (drawing,
  position per composition, foot line, footprint, whether it hides half
  bodies, its places), so new pieces such as the stove and the bowl are
  one entry each.

### 2.2 Appearing and disappearing are animated

A figure never walks in from, or off to, beyond the scene's edges. Each
cause has its own way, provisionally:

| When | How (first pass) |
| --- | --- |
| The page opens | No entrance. Each figure is already doing something, drawn from its long-run share of activities (some already asleep). |
| Back from the cast, or newly checked | Appears in a puff. |
| Sent on stage (上场) | Disappears in a puff. |
| Unchecked, hidden, 「属性关闭」 | Disappears in a puff. |
| A new character | Appears in a puff, like the others. |
| Back from the floating window | Appears in a puff by the lantern. |
| Reduced motion | A short fade for all of them. |

Decided 2026-12-23: for now every arrival and departure is a puff in
place, a new character's included (its drop is dropped for now). The figure squashes and fades (the
outer layer, so it works for every model) while a little smoke grows and
fades. Nothing walks to a door and nothing hides behind the screen. If 上场
should look different from being unchecked, a hop before the puff is a
cheap way to tell them apart. Coming out from and leaving behind the
screen is [later](BACKSTAGE_IMPLEMENTATION.md#later).

### 2.3 Movement is never a slide

Every figure, whatever its model, moves with body language. The first pass
keeps it simple:

- **Walk.** A step every 0.4–0.5s: a small rise and fall, a slight rock
  from side to side, a slight squash as each foot lands. The steps follow
  the distance walked, not the time, so the feet never slide at any speed.
  A picture on a marshmallow rises 2% with no rock, with alternating
  little feet on the base. Removing the base stops a free walk. Pictures
  without a base skip free walks and glide when called to the card or
  making room. The other free activities retain their relative weights.
- **Picture rebound.** Clicking a picture on a marshmallow or pressing
  Enter gives it a small push in the direction it faces. The picture
  tilts and stretches above its lower edge while the base stays level.
  The usual click reaction still plays. The rebound settles even during
  speech or hover. Changing models, removing the base or enabling reduced
  motion clears it.
- **Marshmallow.** The cushion follows the same spring as the picture.
  Its top bends slightly towards the pull. It grows taller and narrower
  when stretched and spreads out when compressed. Both layers settle
  together. The picture's lower edge stays tucked in, and the spring
  leaves the feet, floor shadow and drag target in place.
- **Pull.** A drag starting on the picture holds its current spring and
  pauses the activity. Total pointer travel relative to picture height
  controls the tilt and stretch. Releasing lets the picture rebound.
  Escape or a cancelled pointer restores the spring from the start of
  the drag. The bottom strip around the marshmallow carries the whole
  figure, including to the lantern. A drag retains its original action
  when the pointer crosses the strip. With reduced motion, dragging
  anywhere on the figure carries it.
- **Bounce activity.** On a marshmallow, 8 percentage points of the usual
  31% idle chance go to a big jump. The smiling base crouches and takes
  the picture with it, leaving the shadow on the floor. The picture gets
  an upward push at takeoff and a downward push on landing. The jump takes
  600 ms and the spring settles over the rest of the 1.8-second activity.
  Hovering, focusing or speaking lets the bounce finish before pausing.
  Pulling the picture still holds the pose. An immediate repeat becomes
  idle. A click can give the picture another push without restarting the jump.
- **Start and stop.** A small lean forward before the first step, a small
  settle after the last. On a marshmallow the base stays level. The
  picture trails the base at the start, tips ahead when it stops and
  rebounds on a turn. Moving towards or away from the viewer also
  stretches or compresses it slightly. Brisk walks give a stronger push.
- **Turn.** For now an instant mirror, as today. A card-like flip through
  zero width is [later](BACKSTAGE_IMPLEMENTATION.md#later).
- **Hop.** Squash before, stretch in the air, squash on landing.
- **Rest.** Breathing, as now, and it stays the model's own: the chibi,
  Live2D and most pictures already breathe, so the shared body movement
  adds none (it would breathe twice). Asleep, the chibi breathes slower
  and deeper; other models lean a little instead.
- **Interrupted.** When an event ends an activity early (sent on stage
  while sitting), the activity's `out` plays first, shortened to at most
  ~150ms, then the new one starts. Nothing snaps. Most activities have no
  `out` (idle, walk: 0ms); those that change posture (sit, lie, sleep)
  use their `in` reversed. Only the poses are designed; `in` and `out` are
  blends between them, and the outer layer eases its numbers back to
  rest.

Half bodies behind the furniture do not walk. They shift along their line
with the same rise and fall.

### 2.4 Chibis and Elizabeth are drawn with Pixi

Both stay Pixi `Graphics` built from parts (as in step 7a). The user-made
chibi takes its style from two reference pictures (2026-12-23):

1. A small girl in a red A-line coat: a black bob framing a white face,
   closed arc eyes, solid round red cheeks, a tiny smile, short dark legs,
   one arm raised, loose strands of hair in the air. Thick even ink line,
   three colours.
2. A storybook figure in a long orange hooded coat and wide hat: small dot
   eyes, pink cheeks, sleeves over the hands, small feet, a soft oval
   shadow, muted warm colours on textured paper.

What this means for the rig in `chibi/draw.ts`:

- The head is about 45% of the height (the placeholder is about 48%).
- The body is an A-line coat in the character's colour, replacing the
  capsule body. Whether the scarf stays as an accessory is open.
- Hair is one large shape around the face with bangs, in a few styles.
- The face is white, with a set of eye shapes (dots, closed arcs…) that
  double as expressions, solid round cheeks and a small mouth.
- Short dark legs, which make a walk cycle easy. Sleeves with small round
  hands.
- An even ink outline, few colours, a soft oval contact shadow.
- Each part is its own `Container`, so poses move parts, not the drawing.

Elizabeth keeps its own parts and gets its own gait (a wider waddle, less
rise and fall).

How much of the look a user can choose on the card (hair, eyes, accessory)
is open (§6). The `Chibi` record has only `base` and `outfit` today.

### 2.5 Back views are allowed

A figure may turn its back (sitting at the table, looking at the lake;
later, walking off behind the screen). A model that can draw its back does so
(the chibi: back hair, coat back, no face). Any other model shows a
mirrored silhouette instead, switched the moment it turns. The
silhouette's colour is open (§6).

### 2.6 Some activities happen only at a place

A **place** is a spot that offers activities to some species: on a piece
of furniture (sit at the table end) or on a figure (pet the cat). An
activity marked with a place in the behaviour table is chosen only when a
free place offers it; a place can make its activity more likely when it
is needed (an empty bowl). Two figures interact only through the scene:
one figure's effect becomes an event for the other. Which places come
first is open (§6).

### 2.7 A bowl, a cat and a stove, kept simple

- **Bowl.** A small prop whose food drops at random moments. A character
  refills it; the emptier it is, the more likely someone goes.
- **Cat.** A system figure, not a character (no card, roster, cast,
  nameplate or lines), that appears at random, lives by its own table,
  eats from the bowl and can be petted.
- **Stove.** A new piece. Its use and the room layout with the new pieces
  are open (§6).

These exist to prove the structure (room state, places, a second
species); their play is not designed further now.

### 2.8 Vocabulary

Approved 2026-12-23 (guide step 3). Names are English and match the code.
A new activity, pose, face, place or species is added here first, never
invented inside a step.

| Term | Meaning | In code |
| --- | --- | --- |
| species | A kind of figure with its own tables: `character`, `cat` | `Species` |
| activity | What the body is doing | `Activity` |
| flourish | A short overlay that does not change the activity: `hop`, `look`. Starts at any moment of an activity that allows it | `FigureState.flourish` |
| pose | What the model is asked to show; falls back when it cannot | `Pose.pose` |
| view | `front` or `back` | `Pose.view` |
| phase | `in` → `loop` → `out` within an activity | `Pose.phase` |
| face | The chibi's eye and mouth shapes | `Pose.face` |
| mark | A symbol beside a figure's head, the same for every model: `zzz` first | `markOf`, `home/effects.ts` |
| voice | An off-stage line being said | `Voice.speaking` |
| way | How a figure arrives or leaves: `poof` now; `drop`, `screen` later | `enter`, `exit` |
| place | A spot that offers activities, hosted by a piece or a figure | `Place` |
| world | Room state that belongs to no figure (the bowl's food) | `World` |
| behaviour table | Per species and activity: `at`, duration, next with weights, guard | `figures/behaviour.ts` |
| motion table | Per species and activity: pose, phase lengths, outer numbers, face override | `figures/motion.ts` |
| style | Overrides of motion rows, stacked row ← body style (`stick`, `elizabeth`) ← character style (one character) | `figures/styles.ts` |
| foot line | The y where a figure or a piece meets the floor; sets depth | `Piece.foot` |
| footprint | Where feet would be hidden by a piece; a free walk never ends there | `Piece.footprint` |

**Character activities.** Free: `idle`, `walk`, `bounce` (a picture on a
marshmallow bouncing in place), `sit`, `lie`, `sleep`
(lying down), `doze` (sitting, head nodding);
at a place only: `fill` (bowl), `pet` (cat). Directed: `enter`, `exit`,
`stay` (beside the open card), `carried`; end: `gone`. Today's `drop`
goes (a new character arrives by `enter` with way `poof`; a drop is
later), `leave` becomes `exit`, `hop` becomes a
flourish.

**Cat activities.** `idle` (sitting), `walk`, `loaf`, `sleep`, `eat`
(bowl), `enter`, `exit`, `gone`.

**Poses.** Character: `stand`, `walk`, `sit`, `lie`. Cat: its own set,
named in its motion table. Chain: `lie` → `sit` → `stand`; `walk` →
`stand`.

**Faces (chibi).** `neutral`, `happy`, `surprised`, `closed`, `cross`.
Other models ignore faces; a click on them still picks from their own
expressions. A picture's expressions are its character's psychological
states (the engine's `WhoSaysWhatDoc` states doc; `app/src/image/states.ts`),
and on the backstage each situation allows only some of them: a click
allows only 开心 (`happy`) and 认真 (`serious`), of those the character's
set has (§6, item 13). Faces fall back like poses, ending at `neutral`. A
face only one character has (later) is added here with its fallback, for
example `mask` → `closed`.

**Precedence.** The body overrides the face: `sleep` shows `closed`,
`carried` shows `surprised`; otherwise a passing face shows for its time,
then `neutral`; no blinking while `closed`.

**Marks.** `zzz` while asleep. Later candidates: `!` when picked up, `♪`
when happy. A mark comes from the activity's motion row; none while the
figure's speech bubble is showing (they would share the space above the
head).

**Half bodies.** `idle`; `walk` shifts along their line; `sleep` dozes in
place; `sit`, `lie` fall back to `idle`; places on their piece may offer
half-body activities later (peek, chin on the table).

### 2.8a Motion table (approved 2026-12-23)

How each activity looks. The inner layer (the chibi, from guide steps 6–7)
draws the pose, face, breathing and nodding; the outer layer (every model)
moves the whole model. Models without an inner layer show `stand` and the
outer column only, with their own animation (breathing, blinking,
physics) running as usual. The exact numbers live in `figures/motion.ts`
and may be tuned later.

| Activity | Pose | Face | Breathing (inner) | Outer layer | Mark | In / out |
| --- | --- | --- | --- | --- | --- | --- |
| idle | `stand` | `neutral` | its own | still | — | — |
| bounce | `stand` | `happy` | its own | jump with the base, up 20% of fitted height (22–32 px), squash to 0.8 before takeoff and on landing | — | — |
| walk | `walk` (by `gait`) | `neutral` | its own | step: rise 4% of the height, rock ±3°, squash 3% per footfall, a step every ~0.45s; a small lean forward to start, a settle to stop | — | ~150ms start, ~150ms settle |
| sleep | `lie` | `closed` | slow | lean ~8°, only when shown standing | `zzz` | 400ms / 400ms |
| doze | `sit`, head nodding about every 4s | `closed` | slow | lean ~8°, only when shown standing | `zzz` | 300ms / 300ms |
| stay | `stand` | `neutral` | its own | still | — | — |
| carried | `stand` | `surprised` | its own | sway: a slight swing | — | — |
| leave / exit | `stand` | `neutral` | its own | until step 8: steps like a walk; from step 8: squash and fade with the puff | — | — |
| hop (flourish, over idle or walk) | the activity's | the activity's | — | added: crouch (squash 0.85), jump (stretch 1.15, up 18px), land, ~480ms | — | — |
| sit (later) | `sit` | `neutral` | its own | still | — | 300ms / 300ms |
| lie (later) | `lie` | `neutral` | its own | still | — | 400ms / 400ms |

Styles: `stick` as the table; `elizabeth` waddles (rock ±5°, rise 2%).
No character styles for now. Left out for now: a turn animation, the drop
(until step 8 it keeps today's fall), an outer deform, outer breathing.

### 2.9 Marks beside the head

A sleeping figure shows a small "zzz" beside its head: a few "z" shapes
that float up and fade, in a loop. It is a mark, not a face or a pose: it
sits outside the model, so every model gets it, Live2D and pictures
included. Which activity shows which mark is in the motion table; the
first is `zzz` for `sleep`. With reduced motion it is a still "z". The look
(shape, colour, speed) is approved by eye with screenshots.

### 2.10 Seen on the canvas, used on the page

Anything only seen is drawn with Pixi, on the canvas; anything clicked,
focused or read stays a page element over it.

| Pixi (canvas) | Page elements (DOM) |
| --- | --- |
| Models, shadows, furniture | The body button (click, keyboard focus) |
| The puff, marks, and later effects | The tag: nameplate and 上场 |
| The silhouette | The speech bubble (real text, fonts, screen readers) |

Why: page elements cannot interleave with the canvas's depth order (all
of them sit above it), so a puff or a mark behind the table would show
over the table; on the canvas, effects sort with the figures and the
furniture, follow the figure without per-frame page layout, and use the
same ticker and reduced-motion check as the outer layer. If a mark should
mean something to screen-reader users, it goes into the body button's
label (for example 「冲田，睡着了」), not into the drawing.

## 3. What other projects do

| Project | Structure | What we take |
| --- | --- | --- |
| [vscode-pets](https://github.com/tonybaloney/vscode-pets) (TypeScript) | `states.ts`: one class per state, `nextFrame()` says whether it ended. `pets/<pet>.ts`: each pet's table of possible next states, chosen with equal chances. `effects/` apart. Pre-drawn GIF per state. | A table per kind of figure; effects kept apart. |
| [libshijima](https://github.com/pixelomer/libshijima) / [Shijima-Qt](https://github.com/pixelomer/Shijima-Qt) (C++, Shimeji) | An engine library apart from the host. `behavior/` chooses what to do (weights, conditions, next-behaviour lists); `action/` is how the body moves (move, fall, dragged, jump, look…); `animation`/`pose` are the frames. `broadcast/`: a mascot announces something it offers and others look for it. | The split into deciding, moving and drawing (§4). Places that offer something (§2.6). |
| [VPet](https://github.com/LorisYounger/VPet) (C#) | Stats in `GameSave` (saved). `MainLogic` settles them on a 15s timer. Animations keyed by action (StartUP, Shutdown, Idel, Sleep, Move, Raised…), phase (`A_Start → B_Loop → C_End`) and mood (Happy, Nomal, PoorCondition, Ill). | Every action has a start, a loop and an end; appearing and disappearing are actions too. Mood picking a variant, later. |
| The Sims | Hidden needs plus objects that advertise which need they satisfy; a choice among the best few, not always the best. | Weights scaled by needs, if we add needs (§6). |
| Neko Atsume | Cats mostly sit and sleep on items; the item decides the pose; the pleasure is finding them. | Mostly resting is fine; what you find on arrival matters. |
| Tamagotchi, Finch | Tamagotchi punishes neglect and was criticised for it; Finch's pet lives while you are away and never punishes. | Neglect is never a cost on our home page. |

Where we differ: those projects draw each state as pre-made frames. Our
models are of every kind (drawn chibis, user pictures, Live2D, PNGTuber),
so movement must work on any model (§4). They also mutate objects each
frame; we keep a pure `update(state, event) → state + effects`, which keeps
the whole table testable.

## 4. Code organisation

The full picture is in the implementation guide's
[How it works](BACKSTAGE_IMPLEMENTATION.md#how-it-works). In short:

- **Roles.** `figures/` holds the rules (pure); `home/scene.ts` drives the
  backstage and draws its own things; `avatar/scene.ts` draws models and
  knows nothing of the backstage; adapters show what their model can.
- **One state machine** for all figures, `update(state, event, context)`;
  each figure keeps only its own state. When an activity ends, the
  behaviour table (per species) picks the next one, taking places into
  account.
- **Motion.** `poseOf(state)` translates the state into this frame's
  `Pose`. The outer layer applies it to every model as a whole (lift,
  lean, squash, flip, fade, silhouette); the inner layer, where a model
  offers `setPose`, moves its parts (legs, face, sit, lie, back view). The
  two add up; each property has one owner; a back view falls back to the
  silhouette.
- **Places and world.** Pieces and figures offer activities at places; a
  room state holds things like the bowl's food; the scene passes both to
  `update` and forwards interactions between figures.
- **Nothing in the engine package changes.**

## 5. Steps

See [BACKSTAGE_IMPLEMENTATION.md](BACKSTAGE_IMPLEMENTATION.md#order): 14
steps ordered by dependency, each about the size of v2 step 1a.

## 6. Open questions

1. **Needs.** None (the table alone), two or three hidden drives that only
   scale weights (sleepiness, boredom, sociability; clicks count as
   attention), or visible meters to look after. Leaning: hidden drives, or
   none for now.
2. **Personality.** A few presets that scale weights (lazy, lively, shy,
   sociable…), authored for built-ins; for user characters derived from the
   ID or chosen on the card. Or none. If adopted, a personality is one
   bundle: behaviour weight factors plus a motion style (a partial motion
   table that only changes numbers of existing activities, stacked as
   base ← body ← character). New activities are never per character: they
   join the shared vocabulary, and the behaviour table decides who uses
   them. A model's own motions (Live2D) cannot be referred to by a style.
3. **Persistence.** Nothing saved (fresh each visit), saved state worked
   forward from a timestamp (life while away; needs a `ReaderData` field
   and backup handling), or no storage but the real clock (sleepier at
   night). Leaning: nothing saved, plus the clock.
4. **Going on stage.** Decided 2026-12-23: a puff in place, like every
   departure for now (§2.2). Behind the screen, or a hop first, is later.
5. **Chibi choices.** Hair, eyes and accessory chosen on the card, or fixed
   for built-ins and a default for user characters at first. Whether the
   scarf stays.
6. **Interruptions.** Decided 2026-12-23: the activity's `out` plays first,
   shortened to at most ~150ms (§2.3).
7. **Silhouette colour.** Ink, the character's colour darkened, or ink half
   transparent. Leaning: the character's colour darkened.
8. **First places, capacity, sharing.** Which places come first; how many
   figures a place holds; what happens when half bodies use a piece full
   bodies would use (suspend those places, or put places only at the
   ends).
9. **Room layout.** Where the stove and the bowl stand in both
   compositions; what the stove is for.
10. **The cat.** Draggable or not; can it be turned off; does 「属性关闭」
    hide it; a name.
11. **Dropping onto furniture.** Whether a dragged figure dropped at a
    place starts its activity.
12. **Image inner layer.** A full one (lean with the walk, squash on each
    footfall) would change the engine package (the image model's 25×25
    mesh); approve before it is planned. Part of it needs no engine
    change: the engine's `setEffect` already moves a picture (`droop`
    could show a nap).
13. **Picture states on the backstage.** Which situations allow which
    states (today only a click: 开心 and 认真); whether their symbols and
    backgrounds appear on the backstage; whether the states' symbols and
    the `zzz` mark become one system. Until then a state's symbol is drawn
    as part of the picture, as in the states prototype.

Starting values to tune once the table exists (provisional, from the
discussion): resting (idle, sit, lie, sleep) 60–70% of the time, walking
20–25%, flourishes 5–10%; shorter walks, more often nearby; naps of 20–60s,
only after a minute or two awake; at most one or two flourishes at once
across the scene.

## 7. Documents to update when implemented

- [UI_IMPLEMENTATION_V2 "Half-body models"](UI_IMPLEMENTATION_V2.md#half-body-models):
  "Add the table for the second … Hide both when all models are full-body"
  becomes: both pieces always present; layer order by foot line.
- [CHARACTER_PAGE_V2 §3](CHARACTER_PAGE_V2.md#3-backstage-scene): the
  movement ("walk, idle, sleep, speak and hop as in the prototype"), and
  arrivals and departures.
- [ART_DIRECTION_V2 "Chibi poses"](ART_DIRECTION_V2.md#chibi-poses): the
  user-made chibi's look (§2.4).
- The comment at the top of `home/scene.ts` ("figures that arrive during
  the visit walk in from a side…").
- ART_DIRECTION_V2 "Composition" and the prototype, when the stove and the
  bowl are placed.
