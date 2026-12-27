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
  (the y where each touches the floor). In the approved
  [Book of Answers layout](ANSWER_BOOK.md#the-book-on-the-floor), the
  paper lets figures behind the screen show through. The solid table
  hides the lower edge of half-framed animated models.
- **Walking and resting.** Figures may appear, walk and stop on either side
  of furniture. Automatic stops leave space for the book when possible. The
  [ground contact checks](ANSWER_BOOK.md#furniture-and-walking) keep its
  feet clear of the sloping frame and table legs throughout a walk.
- **Furniture has uses.** The book in front of the screen opens
  「答案之书」. The screen itself has no action. Possible future activities
  at furniture are described in §2.6.
- **Furniture is data.** Each piece is one entry in a table (drawing,
  position per composition, ground shape, reserved space, whether it hides half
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
  `out` (idle, walk: 0ms); those that change posture (sit, sleep, doze)
  use their `in` reversed. Only the poses are designed; `in` and `out` are
  blends between them, and the outer layer eases its numbers back to
  rest.

Half bodies behind the furniture do not walk. They shift along their line
with the same rise and fall.

### 2.4 Chibis and Elizabeth are drawn with Pixi

Both designs use Pixi `Graphics` in the same frame and follow
[Chibi poses](ART_DIRECTION_V2.md#chibi-poses). The character card and
the live model use the same drawing. The robe of a user-created figure
takes its gradient from that character's single colour. Elizabeth keeps
her cool white body and the wig chosen by the outfit.

Keep the eyes in a container that blinks around the eye line. The head
carries the hair and face when speaking. The body breathes around the
feet, with separate arms and legs for the poses. Elizabeth retains her
wider waddle and smaller rise.

How much of the look a user can choose on the card (hair, eyes, accessory)
is open (§6). The `Chibi` record has only `base` and `outfit` today.

### 2.5 Back views are allowed

When a motion row requests `view: "back"`, every model uses a silhouette
that fades from the character's colour at the top to blue-green ink at
the feet. The model keeps its pose and facing. A marshmallow keeps its
colour and hides its face. Returning to `front` restores the drawing.
No activity requests a back view by default yet.

### 2.6 Some activities happen only at a place

A **place** is a spot that offers activities to some species: on a piece
of furniture (sit at the table end) or on a figure (pet the cat). An
activity marked with a place in the behaviour table is chosen only when a
free place offers it; a place can make its activity more likely when it
is needed (an empty bowl). Two figures interact only through the scene:
one figure's effect becomes an event for the other. A bump is not a
place: the scene notices it and tells each figure (§2.11). Which places
come first is open (§6).

### 2.7 A bowl and a cat, kept simple

- **Bowl.** A small prop whose food drops at random moments. A character
  refills it; the emptier it is, the more likely someone goes.
- **Cat.** A system figure, not a character (no card, roster, cast,
  nameplate or lines), that appears at random, lives by its own table,
  eats from the bowl and can be petted.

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
| face | A feeling the face shows; it borrows a state, and each model type shows it its own way (§2.8 "Faces") | `Pose.face` |
| mark | The symbol of the state a figure's face borrows, beside its head, for every model (`sleepy`: Zzz; `surprised`: !) | `marksOf` (`figures/motion.ts`), `SymbolView` (`image/symbols.ts`) |
| voice | An off-stage line being said | `Voice.speaking` |
| way | How a figure arrives or leaves: `poof` now; `drop`, `screen` later | `enter`, `exit` |
| place | A spot that offers activities, hosted by a piece or a figure | `Place` |
| world | Room state that belongs to no figure (the bowl's food) | `World` |
| behaviour table | Per species and activity: `at`, duration, next with weights, guard | `figures/behaviour.ts` |
| motion table | Per species and activity: pose, phase lengths, outer numbers, face override | `figures/motion.ts` |
| figure state | Where one figure is and what it does now: its activity, how long it has been at it, pinned or not, the place it holds, an event waiting; its voice (a line, a passing face) beside it. Not a picture's psychological state (`image/states.ts`), which a face borrows | `FigureState`, `Voice` |
| event | Something that happens to one figure: time passing (`tick`), a user action, or the scene's word (`meet`, `start`, `pin`, `exit`…). The figure's rules turn its state and the event into its next state | `FigureEvent`, `update` |
| user action | What the user does to a figure: `click` (or Enter), `grab` (a drag picks it up), `put` (the drag puts it down), `hover` (the pointer or focus comes onto it) | `UserAction` |
| reaction | One thing a figure may do back, its parts together (a face, an activity, a hop, a line, an expression, a motion, a switch), with a weight | `Reaction` |
| reaction table | Per species: rows of a user action, the activities it applies in (and quick clicks, or a place), and the reactions that may follow, by weight (§2.8c) | `figures/reactions.ts` |
| style | Overrides of motion rows, stacked row ← body style (`stick`, `elizabeth`) ← character style (one character) | `figures/styles.ts` |
| bump | The moment two figures' feet start touching, noticed by the scene each frame; by hand when the user has just put one down there (§2.11) | `bumps` (`figures/meeting.ts`) |
| meeting | What a bump may lead to: for a while the two stand side by side (`greet`; a group's members `together`), each with a face, then one walks away. The scene keeps it, since it sees both figures (§2.11) | `Meeting`, `MEETING` (`figures/meeting.ts`) |
| group | Two characters made one with the heart; saved, like a character, with its own off-stage lines (CHARACTER_PAGE_V2 "Character groups") | `Group` (`types.ts`), `groups.ts` |
| group mode | A group's meeting with the pink ♡ bubble above the two | `Meeting.group` |
| foot line | The depth where a figure or piece touches the floor at a given x | `groundAt`, `depthAt` |
| ground | Contact segments or polygons that block feet and determine depth | `Piece.ground` |
| reserved space | A prop's area to avoid for automatic stops when possible | `Piece.reserve` |

**Character activities.** Free: `idle`, `walk`, `bounce` (a picture on a marshmallow), `sit`, `sleep`
(lying down), `doze` (sitting, head nodding), `spring` (the whole figure
bounces like a spring: an outer-layer movement with a fixed length);
at a place only: `table` (the table's long side, facing the viewer),
`fill` (bowl), `pet` (cat). Directed: `enter`, `exit`,
`stay` (beside the open card), `carried`, `greet` (two who form no group,
meeting: side by side until the meeting ends, §2.11; added 2026-12-27,
guide step 10d), `together` (a group's members, meeting, the same; added
2026-12-26, guide step 10c); end: `gone`. Today's `drop`
goes (a new character arrives by `enter` with way `poof`; a drop is
later), `leave` becomes `exit`, `hop` becomes a
flourish.

**Cat activities.** `idle` (sitting), `walk`, `loaf`, `sleep`, `eat`
(bowl), `enter`, `exit`, `gone`.

**Poses.** Character: `stand`, `walk`, `sit`, `lie`. Cat: its own set,
named in its motion table. Chain: `lie` → `sit` → `stand`; `walk` →
`stand`.

**Faces.** `neutral`, `happy`, `surprised`, `sleepy`, `angry`,
`speechless`, `smug`, `touched` and `serious` (added 2026-12-26); each
falls back to `neutral` (`smug` too, since 2026-12-26). A
face word names a feeling and borrows a designed state, or has its own
entry like `sleepy` (table below). Each model type shows the face its own
way: the chibi draws its eyes and mouth
(`sleepy`: closed eyes, slower breathing), a picture plays the state's
movement, PNGTuber and Live2D show nothing special for now. Every model
gets the state's symbol beside its head (the mark) and its background as
a soft patch behind the figure only, never across the room. A face uses
the owner's version of the state when the character's set has it,
otherwise the designed one.

| Face word | Borrows | Picture's movement | Symbol | Background |
| --- | --- | --- | --- | --- |
| neutral | — | its own | — | — |
| happy | 开心 | breath + hop | — | a few small pink flowers |
| surprised | 惊讶 | elastic | ! | flickering concentration lines |
| angry | 生气 | explosion | red anger vein | pulsing dark red, rising heat |
| speechless | 无言 | none (still) | … (dots one by one) | flat, pale |
| smug | 得意 | breath + puff | glint | sparkles |
| touched | 感动 | none + jelly | — | — |
| serious | 认真 | none + push | — | aura |
| sleepy | — (its own entry) | none + droop | Zzz | — |

The chibi's `serious` is a placeholder emoticon (eyes set at a slant, a
firm mouth) until its face is designed.

What a click shows is the reaction table's (§2.8c): a face word, or the
model's own expression or motion. A picture's
expressions are its character's psychological states (the engine's
`WhoSaysWhatDoc` states doc; `app/src/image/states.ts`), and on the
backstage each situation allows only some of them: a click allows only
开心 (`happy`) and 认真 (`serious`), of those the character's set has
(a reaction's `expression` list, §2.8c; built with guide step 14; §6,
item 13). Faces fall back like poses,
ending at `neutral`. A face only one character has (later) is added here
with its fallback, for example `mask` → `sleepy`.

**Precedence.** The body overrides the face: `sleep` shows `sleepy`;
otherwise a passing face shows for its time, then `neutral`; no blinking
while `sleepy`. `carried` shows no face of its own (2026-12-26), so the
face of a grab reaction shows while the figure is carried (§2.8c).

**Marks.** A mark is the symbol of the state the figure's face borrows
(table above): Zzz while asleep or dozing (`sleepy`), ! with `surprised`.
None while the figure's speech bubble is showing (they would share the
space above the head).

**Half bodies.** `idle`; `walk` shifts along their line; `sleep` dozes in
place; `sit` falls back to `idle`; behind the table, `table` at its places
(along their line); places on their piece may offer half-body activities
later (peek, chin on the table).

### 2.8a Motion table (approved 2026-12-23)

How each activity looks. The inner layer (the chibi, from guide steps 6–7)
draws the pose, face, breathing and nodding; the outer layer (every model)
moves the whole model. Models without an inner layer show `stand` and the
outer column only, with their own animation (breathing, blinking,
physics) running as usual. The exact numbers live in `figures/motion.ts`
and may be tuned later.

| Activity | Pose | Face | Outer layer | In / out |
| --- | --- | --- | --- | --- |
| idle | `stand` | `neutral` | still | — |
| bounce | `stand` | `happy` | jump with the base, up 20% of fitted height (22–32 px), squash to 0.8 before takeoff and on landing | — |
| walk | way `step`: `walk` (by `gait`); way `poof`: `stand` | `neutral` | way `step`: rise 4% of the height, rock ±3°, squash 3% per footfall, a step every ~0.45s; a small lean forward to start, a settle to stop. Way `poof`: fades and squashes out with a puff at the start position, jumps to the end position, fades back in with a puff; a fixed time whatever the distance, not the walking speed | `step`: ~150ms start, ~150ms settle; `poof`: ~0.4s out, ~0.4s in |
| sleep | `lie` | `sleepy` | lean ~8°, only when shown standing | 400ms / 400ms |
| doze | `sit`, head nodding about every 4s | `sleepy` | lean ~8°, only when shown standing | 300ms / 300ms |
| stay | `stand` | `neutral` | still | — |
| greet (a meeting of two who form no group, §2.11) | `stand`, side by side with the other | `neutral` (to set by hand: one face or several by weight) | still; above the two the scene draws the heart | — |
| together (a group's meeting, §2.11) | `stand`, side by side with its partner | `neutral` (to set by hand, apart from `greet`'s) | still; in group mode the scene draws the pink ♡ bubble above the two, hidden while either speaks | — |
| carried | `stand` | `neutral` (a grab reaction's face shows, §2.8c) | sway: a slight swing | — |
| spring | `stand` | `surprised` | spring: the whole model bounces like a spring (squash down, stretch up, smaller bounces, settle), for every model like the other recipes; a fixed length, which is the activity's (~1.5s to start; numbers to tune); still with reduced motion | — |
| leave / exit | `stand` | `neutral` | until step 8: steps like a walk; from step 8: squash and fade with the puff | — |
| hop (flourish, over idle or walk) | the activity's | the activity's | added: crouch (squash 0.85), jump (stretch 1.15, up 18px), land, ~480ms | — |
| sit (later) | `sit` | `neutral` | still | 300ms / 300ms |
| table (at the table, step 10) | `sit`, facing the viewer behind the table | `neutral` | still | 300ms / 300ms |
| fill (at the bowl, step 11) | `stand` | `neutral` | still; its look comes with step 11 | — |

Styles: `stick` as the table; `elizabeth` waddles (rock ±5°, rise 2%).

Character styles (2026-12-26):
高杉 spring, face `speechless` 9 · `surprised` 1;
桂 spring, face `surprised` 1 · `smug` 1.
Their carried faces moved to the reaction table's grab rows (§2.8c).
A face given with weights is picked once when the activity starts and kept until it ends. Left out for now: a turn animation, the drop (until step 8 it keeps today's fall), an outer deform, outer breathing.

### 2.8b Behaviour table

Approved (2026-12-25) and built (guide step 9a). What a figure does next
on its own (guide step 9); reactions to the user are the reaction table
(§2.8c).
The numbers now live only in `app/src/figures/behaviour.ts`; this section
keeps the rules and the diagram generated from that file.

| Activity | Lasts | What follows (weights) | Only if | Hops |
| --- | --- | --- | --- | --- |
| idle (standing) | 4–13 s | walk 55 · sit 22 · idle 12 · doze 8 · fill 8 · table 8 · sleep 3 · spring 3 | — | 1 per 50 s |
| walk | a stroll: 8–30% of the room's width (2–9 s on desktop) | idle 55 · sit 30 · walk 15 | — | 1 per 120 s |
| fill (at the bowl, step 11) | 5-10 s | walk | a free place at the bowl; it walks there first | — |
| table (step 10) | 15–30 s | idle 50 · walk 30 · doze 20 | a free place at the table; it walks there first | — |
| sit | 8–16 s | idle 35 · walk 35 · doze 18  | — | — |
| doze | 6–12 s | idle 55 · sit 30 · sleep 15 | awake ≥ 90 s | — |
| sleep | 20–40 s | idle 60 · sit 40 | awake ≥ 90 s | — |
| spring | fixed: its animation's length (§2.8a) | idle 80 · doze 20 | — | — |
| greet (§2.11) | the meeting's 5 s | the scene's: one walks away, the other stands | never chosen: a meeting of two who form no group starts it and ends it, for both; with reduced motion it still ends on time, and nobody walks | — |
| together (§2.11) | the meeting's 15 s | the scene's: one walks away, the other stands | never chosen: a group's meeting (in group mode or not) starts it and ends it, for both; with reduced motion as `greet` | — |

- **Weights** are relative; they need not add up to 100. When a guard
  blocks an option, the others share its chance.
- **Awake** counts the time a figure is not napping. It starts again when
  the figure wakes from a nap, so a doze can still deepen into sleep.
- **Opening the page:** each figure starts in an activity drawn from the
  long-run shares, partway through it, so some are already asleep.
- **Hops:** at most one at a time in the room, and none while an
  expression shows (开心 already hops).
- **Half bodies** use the same table: sit shows as idle, a walk shifts
  along their line, sleep shows the lean and the zzz (§2.8); a half body
  behind the table may use its places, sliding along its line. The cat
  gets its own table (guide step 12).
- **Until guide step 7,** sit shows as standing still: the chibi cannot
  draw it yet, and pictures never can.

The table as a diagram, generated from `BEHAVIOUR`:

```mermaid
stateDiagram-v2
  idle --> walk: 55
  idle --> sit: 22
  idle --> idle: 12
  idle --> doze: 8
  idle --> fill: 8
  idle --> table: 8
  idle --> sleep: 3
  idle --> spring: 3
  walk --> idle: 55
  walk --> sit: 30
  walk --> walk: 15
  fill --> walk
  table --> idle: 50
  table --> walk: 30
  table --> doze: 20
  sit --> idle: 35
  sit --> walk: 35
  sit --> doze: 18
  doze --> idle: 55
  doze --> sit: 30
  doze --> sleep: 15
  sleep --> idle: 60
  sleep --> sit: 40
  spring --> idle: 80
  spring --> doze: 20
  note right of fill: only at the bowl
  note right of table: only at the table
  note right of doze: awake ≥ 90 s
  note right of sleep: awake ≥ 90 s
```

Simulated shares (one figure alone, the table's places free, no bowl
yet): desktop (1440 × 900) resting 68% (idle 35, sit 26, table 7),
walking 25% (3 of it to the table), napping 7% (doze 4, sleep 3), spring
0.2%, about 11 table visits an hour; phone (390 × 844) walking 14% (1 of
it to the table), table 8%. With several figures the places are often
taken, so each visits the table less. A nap comes about every 3 minutes;
hops at these rates about every 1¾ minutes per figure.

### 2.8c Reaction table

Set by hand 2026-12-26 (guide step 14) and built (14a–e). What a figure
does back when the user does something to it. The rows are the same as
`REACTIONS` in `app/src/figures/reactions.ts`; after a change on one
side, the other is brought in line. Characters only; the cat's rows come
with guide step 12.

| When you | Who | While | Only if | It does (weights) |
| --- | --- | --- | --- | --- |
| click | everyone | `sleep` | — | wakes up: `idle` + `surprised` 1 |
| click | everyone | any | from the 4th quick click | `surprised` 1 |
| click | 桂 | any | — | line 1 · line + hop 1 · `happy` 0.7 · `surprised` 0.2 · `smug` 0.3 · motion 0.2 |
| click | 高杉 | any | from the 4th quick click | `serious` 0.7 · `angry` 0.1 · `surprised` 0.3 |
| click | 高杉 | any | — | line 1 · line + hop 0.8 · `happy` 0.1 · `serious` 0.1 · motion 0.2 |
| click | everyone | any | — | line + hop 1 · `happy` 0.3 · `surprised` 0.2 · motion 0.2 |
| grab | everyone | any | — | `surprised` 1 |
| grab | 桂 | any | — | `surprised` 0.5 · `smug` 0.5 |
| grab | 高杉 | any | — | `surprised` 0.3 · `speechless` 0.7 |
| put | everyone | any | put down at the table | `table` 1: it sits there |
| put | 桂 | any | — | `neutral` 0.2 · `touched` 0.5 · `smug` 0.5 |

No hover rows: hovering only pauses the figure, as before.

- **The most specific row wins** (2026-12-26). Of the rows that fit what
  the user did, compared in this order, the first difference decides:
  more quick clicks; at a place; named activities over "any"; a
  character's own row over everyone's. The order of the rows does not
  matter, and two rows that could both fit the same moment with the same
  rank fail a test (they would tie). So asleep, a click wakes 桂 (a named
  activity beats his own "any"), and from the 4th quick click everyone is
  surprised, except 高杉, whose own row for the same count wins.
- **A fixed rule, not a row:** leaving, gone or carried, a click or a
  hover gets no reaction (a drag never counts as a click). A put-down
  still reacts.
- **Who:** a character's own rows name it by ID (`gintama:katsura`); a
  row without names is for everyone.
- **One reaction per row, by weight,** among those the figure's model can
  do. The number after a reaction is its weight; weights are relative. A
  reaction can join several parts with "+", for example `angry` + line 2.
- **Parts of a reaction:**
  - a face word (§2.8 "Faces") for its time, with its symbol and
    background (§2.9), on every model: the chibi and pictures show the
    face, and every model gets its symbol beside the head and its
    background behind. While the activity has its own face (asleep:
    `sleepy`), that face wins;
  - an activity, started at once: a sitting or sleeping figure gets up
    first. A free activity; one that needs a place only
    when put down at a place of its kind, where it starts right there,
    holding the place. Not while pinned beside the card, nor while
    carried (a grab's activity is left out);
  - `hop`, the flourish: only where the activity allows hops (standing,
    walking), and not with reduced motion; elsewhere it is left out;
  - `line`: draw from the speaker’s personal sources (CHARACTER_PAGE_V2,
    “Speaking backstage”). During a meeting, first try the group lines
    assigned to that member (§2.11). A combined figure uses the whole
    group list. An empty draw shows 「……」.
  - `expression`: one of its model's own expressions, for a while. A
    list, for example `expression [happy, serious]`, keeps a picture to
    those states, of those its set has; other models show any of theirs;
    the chibi has none. On the backstage a picture's expression shows
    its movement and its symbol inside the picture, not its background;
  - `motion`: one of its model's own motions (Live2D's; the chibi,
    pictures and PNGTuber have none);
  - `switch`: its next model, as the tag's switch button (⇄) gives it. A
    click never switches: the switch button does (CHARACTER_PAGE_V2 §3),
    so this part is always left out of a click.

  A part the model cannot do is left out, a reaction left with nothing is
  not picked, and a row with nothing left gets no reaction.
- **When you:** `click` (or Enter on the focused figure); `grab` (a drag
  picks it up; "While" is what it was doing, and its face shows while it
  is carried); `put` (the drag puts it down, not on the lantern); `hover`
  (the pointer or keyboard focus comes onto it).
- **Only if:** "from the 4th quick click": the fourth click in a row and
  on, each within 1 s of the last (`REPEAT.within`); "put down at the
  table": its feet within 60 px of a free place there (`PUT_REACH`).
- **Outside the table:** the pause while hovered or speaking; how a
  carried figure looks (§2.8a `carried`: no face of its own); a drop on
  the lantern (it floats) and Escape (it goes back where it was picked
  up); after a put-down it stands for 1.2 s, unless a row starts
  something.
- **Decided (2026-12-26):** a click wakes a sleeper, surprised, and a
  dozer keeps dozing; quick clicks as in the table; put down at the
  table, a figure sits there (§6, item 11); no hover reaction for now. A
  sleeper never meets anyone, not even one put down beside it (§2.11).
- **To fill in:** a landing when put down (a squash), if wanted; hover
  rows, if wanted.

### 2.9 Marks beside the head

A figure shows the symbol of the state its face borrows beside its head
(§2.8 "Faces"); asleep, a small Zzz: a few "z" shapes that float up and
fade, in a loop. It is a mark, not a face or a pose: it sits outside the
model, so every model gets it, Live2D and pictures included. The face's
background goes behind the figure as a soft patch, never across the room.
Marks and backgrounds use the same drawing as the states' symbols and
backgrounds on the stage (the states prototype's `markers.ts` and
`background.ts`); only where they sit differs. With reduced motion a mark
is still (a single "z"). The look (shape, colour, speed) is approved by
eye with screenshots.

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
label (for example 「青禾，睡着了」), not into the drawing.

### 2.11 Meetings

When two figures bump into each other, they may meet: for a while they
stand together, side by side, each showing a face, and then one of them
walks away. The scene notices the bump and keeps the meeting, since it
sees both figures; a small table, `app/src/figures/meeting.ts`
(`MEETING`), holds the numbers. Each figure is told its own part (the
activity `greet`, or `together` for a group), so a figure's rules still
see only itself. A bump
is not a place: nobody walks anywhere to meet. Redesigned 2026-12-26
(guide step 10d): before, every bump led to a passing face or activity at
once.

- **A bump:** the two figures' feet come close, across and in depth
  (`MEETING.reach`). It counts once, when they start touching, not for as
  long as they stand together.
- **By hand or by chance:** a figure the user puts down next to another
  bumps into it at once, by hand, even with the pointer still on either of
  them: the two always meet, also within the cooldown. A bump while
  wandering leads to a meeting only at `MEETING.chance` (30%); otherwise
  the two pass by. While carried, a figure touches nobody.
- **Who can bump:** awake figures going about their own life. Not asleep
  or dozing, carried, pinned beside the card, making room, arriving or
  leaving, at a place or on its way to one, speaking, or in a meeting. A
  figure that has just appeared (the page opened, or it arrived) bumps
  into nobody it already touches. Put down beside a sleeper or a busy
  figure, a figure meets nobody, then or once that one is free.
- **Under the pointer** (or keyboard focus), a figure starts no new touch
  but keeps one it had: walked into while hovered, it bumps once the
  pointer leaves; hovering over a figure that already stands next to
  another starts nothing. A figure just put down is the exception (by
  hand, above).
- **Cooldown:** after a bump, met or passed by, the same two bump by
  chance again only after a while (`MEETING.cooldown`); by hand, at any
  time. A figure bumps into one other at a time.
- **A meeting** lasts `MEETING.lasts`: 5 s for two who form no group,
  15 s for a group. Both stand side by side: two who form no group
  `greet`, a group's members `together` (decided 2026-12-27). Each
  activity has its own face in the motion table (§2.8a), so the two kinds
  of meeting can look different. At the start each figure shows a passing
  face, drawn from `MEETING.faces`, unless its activity's own face is not
  `neutral` (the body's face wins). Above the two:

| The two | Above them |
| --- | --- |
| form no group | the heart (♡), for the whole meeting: clicking it makes them a group, and the meeting goes on in group mode for a fresh 15 s |
| form a group, at the group's chance (`MEETING.group`, 50%) | group mode: one figure of the group stands in for the two (guide step 10e, a placeholder picture for now); until it is built, the pink ♡ bubble, hidden while either speaks |
| form a group, otherwise | nothing: only their faces; deleting the group then changes nothing |

- **The end:** after its time, one of the two, at random, walks away,
  keeping clear of the other's spot, and the other stands. It ends earlier
  for both when either is dragged away, pinned beside its card, sent on
  stage or given an activity by a click, and when the two stop being a
  group (deleted on its card) during group mode: the other stands. With
  reduced motion it ends on time, and nobody walks. In group mode with the
  group figure, the group figure disappears first and the two reappear
  side by side at its spot (guide step 10e).
- **Meanwhile:** neither bumps anyone else; a third figure passes by. A
  click on a member reacts as usual. When the two form a group, a line
  comes from the group's lines that member says (each group line has one
  speaker, CHARACTER_PAGE_V2 "Group lines"), or from its own when it has
  none there; a line hides the pink bubble while it shows. Rows of the
  reaction table can tell the two kinds of meeting apart by their
  activity (`while` `greet` or `together`, §2.8c). Switching a member's
  model (⇄) leaves the meeting running.
- **A meeting's face** shows on every model that shows faces (a picture
  the state's movement, the chibi its emoticon), with its symbol beside
  the head and its background behind (§2.9).
- **No turning:** neither turns toward the other (decided 2026-12-26).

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
  offers `setPose`, moves its parts (legs, face, sit, lie). The current
  drawing's dimensions and head offset guide the shadow, hit area,
  nameplate, speech bubble and sleep mark.
- **Places and world.** Pieces and figures offer activities at places; a
  room state holds things like the bowl's food; the scene passes both to
  `update` and forwards interactions between figures.
- **Nothing in the engine package changes.**

## 5. Steps

See [BACKSTAGE_IMPLEMENTATION.md](BACKSTAGE_IMPLEMENTATION.md#order): the
steps ordered by dependency, each about the size of v2 step 1a (step 13,
the stove and the room layout, was dropped).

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
8. **First places, capacity.** Decided 2026-12-26: the first places are
   the table's long side, split into two places, one figure each; a
   figure there stands behind the table (which hides its legs) and faces
   the viewer. A figure goes there for its own activity, `table` (§2.8b),
   not as a kind of `sit`. Places need no half- or full-body rule: every
   figure is assumed to stand on the floor (item 15).
9. **Where the bowl stands.** In both compositions (guide step 11).
10. **The cat.** Draggable or not; can it be turned off; does 「属性关闭」
    hide it; a name.
11. **Dropping onto furniture.** Decided 2026-12-26: a figure put down
    at a free place at the table starts `table` there (a `put` row "put
    down at the table" in the reaction table, §2.8c).
12. **Image inner layer.** A full one (lean with the walk, squash on each
    footfall) would change the engine package (the image model's 25×25
    mesh); approve before it is planned. Part of it needs no engine
    change: the engine's `setEffect` already moves a picture (`droop`
    could show a nap).
13. **Picture states on the backstage.** Decided 2026-12-25: a face
    borrows a state (§2.8 "Faces"); every model gets its symbol beside the
    head (the mark) and its background as a soft patch behind the figure;
    marks and the states' symbols are one drawing. Still open: which
    situations allow which expressions beyond a click (开心 and 认真,
    built with guide step 14).
14. **Which models walk and which poof.** A walk has two ways (§2.8a):
    `step` (walking) and `poof` (disappearing at the start, reappearing at
    the end). Which models use which is open: all models without legs
    poof, or some still hop-walk with the outer layer's steps.
15. **A spring under pictures.** Decided 2026-12-25: every picture stands
    on a base (a spring) on the floor, like a whole body. From guide step
    10 on, the steps assume every figure stands on the floor, with no
    half- or full-body rules, and that the screen and the table stay as
    today (§2.1). The base itself is designed later: which other models
    get one (Live2D, PNGTuber), how big a figure on a base is, how it
    moves (a spring makes a natural hop-walk), what becomes of the screen
    and the table, and the look in the prototype. Building it removes the
    classification into half and full bodies (`avatar/framing.ts`) and the
    half-body slots behind the furniture (`halfSlots`, `cutAt`, the depth
    rule).
16. **Meetings (§2.11).** Decided 2026-12-25: a bump leads to the
    group's encounter at its chance, otherwise to a face or an activity;
    no line and no greeting activity of its own; the faces set by hand in
    `meeting.ts`. Redesigned 2026-12-26 (guide step 10d): a meeting lasts
    5 s, a group's 15 s, both side by side with a face each at the start
    and no activity outcome; in a meeting of a group, a member says the
    group's lines it says; a figure put down beside another always meets
    it, at once; a wandering bump meets at 30%; the heart shows for the
    whole meeting, and its click starts group mode for a fresh 15 s; group
    mode at 50%; at the end one walks away and the other stands; a sleeper
    never meets, not even one put down beside it. Decided 2026-12-27: two
    who form no group `greet`, a group's members stand `together`, each
    activity with its own face. Still open: only one meeting at a time in
    the room; a trio's meeting; the numbers (reach, cooldown, chances).

The starting values are decided: the behaviour table and its simulated
shares (§2.8b).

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
- ART_DIRECTION_V2 "Composition" and the prototype, when the bowl is
  placed.
