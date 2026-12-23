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
- **Furniture has uses.** The screen is the room's wing: figures come out
  from behind it and leave behind it (§2.2). Pieces offer activities at
  places (§2.6).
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
| Back from the cast, or newly checked | Comes out from behind the screen. |
| Sent on stage (上场) | Leaves behind the screen, or hops up towards the stage (open, §6). |
| Unchecked, hidden, 「属性关闭」 | Disappears in a puff. |
| A new character | Drops in, as now, with a squash on landing. |
| Back from the floating window | Appears in a puff by the lantern. |
| Reduced motion | A short fade for all of them. |

### 2.3 Movement is never a slide

Every figure, whatever its model, moves with body language. The first pass
keeps it simple:

- **Walk.** A step every 0.4–0.5s: a small rise and fall, a slight rock
  from side to side, a slight squash as each foot lands. The steps follow
  the distance walked, not the time, so the feet never slide at any speed.
- **Start and stop.** A small lean forward before the first step, a small
  settle after the last.
- **Turn.** A flip through zero width (about 150ms), like turning a card,
  instead of an instant mirror.
- **Hop.** Squash before, stretch in the air, squash on landing.
- **Rest.** Breathing, as now.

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

A figure may turn its back (sitting at the table, looking at the lake,
walking off behind the screen). A model that can draw its back does so
(the chibi: back hair, coat back, no face). Any other model shows a
mirrored silhouette instead, switched at the middle of the turn. The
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
4. **Going on stage.** Leave behind the screen, or hop up towards the
   stage.
5. **Chibi choices.** Hair, eyes and accessory chosen on the card, or fixed
   for built-ins and a default for user characters at first. Whether the
   scarf stays.
6. **Interruptions.** An event during an activity jumps straight to the new
   one, or plays a shortened end (~150ms) first. Leaning: the shortened
   end.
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
12. **Image inner layer.** It would change the engine package (the image
    model's mesh); approve before it is planned.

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
