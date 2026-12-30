# Backstage Pomodoro

Place the clock beside the Book of Answers. During a session the player watches
one companion perform a chosen activity. Lock backstage controls, including
hover, drag, keyboard actions and navigation. Keep the countdown and early
stop available. Other figures continue their usual activities and meetings.
Only the companion withdraws from meetings and autonomous choices.

Use real time for the deadline and scene time for animation. Completion shows
a temporary paper note once. Interruption releases the companion without a
note. Defer note storage, resource rewards and lifetime totals.

## Implementation and progress

Start with the shared motion system. After step 6, take reading through
steps 10–17 for a working session, then finish the other drawings and
integration checks. Update this page as each step lands.

| Step | Work | Status |
| --- | --- | --- |
| 1 | Extend motion rows, poses and body and character styles with drawing selection. | Done |
| 2 | Drive loops through phase progress and share styled exit timing with the state machine. | Done |
| 3 | Register and cache chibi drawings with optional per-frame animation. | Done |
| 4 | Verify character overrides with test builders and existing artwork. | Done |
| 5 | Add the four directed activities and motion rows. Add a side pose with standing fallback. | Done |
| 6 | Draw bookreading for both bodies. Sit by the screen with an open book and turn pages. | Prototype |
| 7 | Draw letterwriting. Draw the paper, brush and hands above the tabletop, aligned at both seats. | Done for Katsura and Takasugi. Stick figure planned |
| 8 | Draw musicplaying. Seat the character with a shamisen in their lap and animate both hands. | Done for Takasugi. Others planned |
| 9 | Draw swordtraining. Add the side pose to the chibi adapter. Animate a side stance, lift, swing and recovery with stable feet and blade clearance. | Done for Katsura and Takasugi |
| 10 | Reserve the reading corner, table seats, indoor music spot and outdoor sword practice spot. Refit on resize. | Done |
| 11 | Handle focusStart, focusEnd and focusInterrupt by session ID. Walk to the destination, loop until released and return to idle. | Done |
| 12 | Coordinate the scene, release existing meetings and props, and exclude the companion from new meetings, including en route. | Done |
| 13 | Share clock scheduling with the calendar. Recompute whole seconds remaining at each second boundary and when the tab becomes visible. | Done |
| 14 | Manage one in-memory session with idle, running and completed states. Finish once and clean up timers. | Done |
| 15 | Add the clock and duration dial. Randomly select an eligible companion and activity once per session. | Done |
| 16 | Lock the page with a 10% tint. Clear held figures, contain focus, handle Escape and route early stops through focusInterrupt. | Done |
| 17 | Show a handwritten message signed by the companion. Dismiss to unlock the room. | Done |
| 18 | Test occupied seats, interruptions during travel, hidden tabs, repeated sessions, rotation, reduced motion and long runs. | Planned |
| 19 | Record final checks and remaining design decisions here. | Planned |

## References

See [backstage behaviour](BACKSTAGE_BEHAVIOUR.md), [chibi artwork](ART_DIRECTION_V2.md#chibi-poses),
[room layout](ANSWER_BOOK.md) and [calendar timing](FEAT_CALENDAR.md).
## Motion and drawing guide for steps 1–4

An activity names the task. Its pose selects a posture the model supports.
Its optional drawing selects the artwork and its local animation. Keep
bookreading, letterwriting and musicplaying seated by default. Use side for
swordtraining on supported models.

1. Add a drawing name to [Pose](../app/src/avatar/pose.ts) and its builder to
   [DRAWINGS](../app/src/chibi/drawings.ts). Return the parts and an optional
   animation closure. Keep props in the closure. The adapter measures the
   drawing on first use and reuses it at the standing foot anchor. Return
   `bounds` without the prop when a long one would pull the body off centre. Reset
   animated joints when the pose argument is absent. Breathing, blinking,
   speaking and facial expressions belong to the adapter.
2. Set a default drawing on a [motion row](../app/src/figures/motion.ts) or
   select one in [styles](../app/src/figures/styles.ts). Activity overrides
   apply field by field from body to character. An explicit activity drawing
   wins over posture defaults. Otherwise look up the resulting posture in
   character style, then body style. The adapter supplies the default.
   Walking shares the standing drawing. A fallback or transition to standing
   clears the original drawing override. Set `facing` on a row when a held
   prop must not mirror.
3. Set a positive period in milliseconds to repeat after entry. Read phase
   and progress together. Loop progress wraps to zero each cycle and stays
   at zero without a period. Use Infinity for an externally held length.
   Interruptions respect the styled exit and the existing interruption cap.
   Keep the real deadline in the session.

## Seated prototype and directed activities

![Seated characters, reading, lifting a page and settling it](pomodoro-seated.png)

Rows show Katsura, Takasugi and a user chibi. Read left to right from the
resting drawing through the open book and two stages of the turn. The
Takasugi variant keeps Elizabeth's white silhouette and yellow webbed feet.
One flipper supports the body while the other rests on a raised knee.
The posture override applies to ordinary seated activities.
Reading takes both wings, so its activity drawing has priority.

Run `npm run dev` and open `/takasugi-sit.html` on the local server to edit
the [body artwork](../app/src/chibi/takasugi-sit.ts). Select a shape and
drag its anchors or curve handles, or draw a closed shape freehand. The
head is a separate preview layer. Browser drafts stay local. Save the code
over the source file to apply the drawing in backstage. Links at the top
switch between the drawings:

| Address | Source file | Drawing |
| --- | --- | --- |
| `/takasugi-sit.html` | [takasugi-sit.ts](../app/src/chibi/takasugi-sit.ts) | Takasugi's seated body |
| `?art=book` | [reading-book.ts](../app/src/chibi/reading-book.ts) | The shared book |
| `?art=shamisen` | [shamisen.ts](../app/src/chibi/shamisen.ts) | The instrument, with its neck level |
| `?art=wings` | [shamisen-wings.ts](../app/src/chibi/shamisen-wings.ts) | Both playing wings and the pick |
| `?art=letter` | [letter.ts](../app/src/chibi/letter.ts) | Paper, ink, brush and both writing wings |

Each file lists named [layers](../app/src/chibi/artwork.ts) from back to
front. Keep artwork in this form, with no separate SVG files. For manual
edits, keep the view box and the layer names, and use solid fills and
explicit absolute M, L, Q, C and Z commands.

Open `/takasugi-sit.html?art=book` to edit the shared
[reading book](../app/src/chibi/reading-book.ts). The book and body have
separate browser drafts. Switch readers and scrub the last 2.52 seconds
of the loop to check the grips and page turn. The editor brings the
selected turning page to the front while the preview uses the actual layer
order. Keep the book view box at `-50 -45 100 90` with the spine at x = 0.
Draw the `turning-page` path on the right, using the same absolute commands.
The animation bends its anchors and control points across the spine.

The [seated drawings](../app/src/chibi/seated.ts) use the existing sit
transition, head, outfit and feet. The reading drawing adds a stitched
blue cover, cream paper, a moving leaf, a ribbon and two grips.
The 400 ms entry and exit share the usual seated dip. A 12 second loop
starts after entry.

| Loop time | Visible movement |
| --- | --- |
| 0–9.48 s | Look down at the book, breathe and blink. |
| 9.48–10.08 s | Raise the right hand or wing toward the paper. |
| 10.08–11.64 s | Lift one leaf from right to left, tip the book and lower the gaze. |
| 11.64–12 s | Return the grip to its starting point. |

Reduced motion uses a still open book.

## Shamisen (step 8)

[musicplaying.ts](../app/src/chibi/musicplaying.ts) keeps Takasugi's seated
body and replaces its two resting wings with playing ones. The instrument
lies on the folded leg with its neck past the raised knee. He always faces
right, so he never plays left-handed. The 4 second loop has four beats of
different strength. On each beat he lifts the pick, strikes and slides the
other wing along the neck. `HOLD`, `STROKES` and `PRESSES` set the position,
strength and slides. Reduced motion holds the resting pose. The wings fit
only this body. Other characters need their own hands before music is
enabled for them.

## Letterwriting (step 7)

[letterwriting.ts](../app/src/chibi/letterwriting.ts) seats Katsura or
Takasugi upright and returns a separate `desk` with the paper, ink, brush
and wings. The low table hides everything below the chest, so the
[scene](../app/src/home/scene.ts) draws `desk` on a layer over the tabletop
and under anyone standing in front of it. The table's far edge crosses the
figure at y = 133 in the seated frame. The scene moves the drawing to meet
the tabletop at every room size and leaves the reserved seat in place.
The writer always faces right with a neutral face.

| Loop time | Visible movement |
| --- | --- |
| 0.2–3.1 s | Write one column in three strokes, looking down. |
| 3.2–3.8 s | Lift the brush and look up to think. |
| 3.8–4.7 s | Draw the paper along, so finished columns move into the roll. |
| 4.8–5.9 s | Return to the paper for the next column. |

Draw `column` once. The code repeats it and hides whatever passes the edge
of `paper`. The loop ends where it starts. The wings fit both wigs. Draw
hands and sleeves before enabling writing for the stick figure.

## Sword practice (step 9)

[swordtraining.ts](../app/src/chibi/swordtraining.ts) draws both Elizabeth
outfits facing right. Katsura carries a pale wooden sword with a small guard.
Takasugi carries a darker guardless sword. Each wing tracks a point on the
hilt as the blade rotates. The feet stay planted. The three rows in `locks`
set Katsura’s rear hair at rest, at the top of the lift and at the cut.
The last row comes from the edited `cut-hair` path in the SVG prototype.

The 3.2-second loop raises the sword, pauses overhead, cuts in about 350 ms,
then holds and returns to guard. Reduced motion keeps the guard stance.
The active character must support the side pose. The current character
weights enable training for 50, 75 and 100 minutes.

Type checking and 62 Playwright tests passed across places, focus,
Pomodoro controls, motion and chibi drawings. The new cases cover the
outdoor position across rotation, release at the rail, fixed feet, blade
angles, reduced motion and return to guard.

## Scene integration for steps 10–12

Call `startFocus(characterId, activity, sessionId)` on BackstageScene with
a unique session ID. Check its boolean result before starting the timer.
The prototype accepts one loaded solo chibi. It clears that member's meeting,
reserves a place before departure and disables actor input. The others
continue to move and meet. Reading uses the screen edge beyond the book's
reserved area. Writing shares the two existing table seats. Music uses
the open central floor. Sword practice uses the outdoor wooden veranda,
centered between the open doors at 59% of the scene height. Only the
companion heading to practice can cross the rail. Releasing the reservation
returns the figure to the indoor floor. A resize recalculates the spot.

The [state machine](../app/src/figures/machine.ts) holds the destination
while the companion says one line at its starting position. Edit the four
fixed lines in `focusOpenings` in [focus-notes.ts](../app/src/figures/focus-notes.ts).
All companions share the same line for each activity. The countdown and
input lock are already active. When the bubble closes, the companion walks
to the reserved spot or moves there immediately with reduced motion.
The reservation lasts through travel and the loop. Call `endFocus(sessionId)`
to play the exit or `interruptFocus(sessionId)` to release immediately,
including during the opening line or in transit.
Stale events are ignored. The browser test drives this API directly in
[focus.spec.ts](../app/tests/focus.spec.ts).

## Clock and session for steps 13–14

The [wall clock](../app/src/clock.ts) schedules calendar updates at whole
minutes and countdown updates at whole seconds. A running session stores
its deadline in Unix seconds. Each wake-up and each return to a visible
tab recomputes the difference from the current time. Delayed callbacks
skip missed seconds. The first update falls on the next whole second,
so starting partway through a second can shorten the first tick.
Pausing the scene ticker has no effect on the deadline.

Each backstage scene owns one [Pomodoro](../app/src/home/pomodoro.ts)
across home redraws. The controls in steps 15–17 can use `scene.pomodoro`.

- `start(characterId, activity, durationSeconds)` accepts positive whole
  seconds. A successful reservation starts the countdown, including travel.
  A rejected reservation or a second start leaves the current state intact.
- `state` gives the latest snapshot. `subscribe(listener)` sends it immediately,
  then reports changes until unsubscribed or the visit ends.
- At zero the session stops watching the clock, enters `completed` and sends
  `focusEnd` once. The result retains the session ID, character, activity and
  duration for the note. `dismiss(sessionId)` returns to `idle`.
- `interrupt(sessionId)` before the deadline sends `focusInterrupt` and returns
  to `idle` without a note. If the deadline already passed, completion wins.
  Losing the companion cancels a running session. Leaving backstage clears
  the session, listeners and clock. No session or result is persisted.

All 21 checks in `clock.spec.ts`, `pomodoro.spec.ts`, `focus.spec.ts` and
`places.spec.ts` passed. They include a paused scene, a home redraw,
delayed wake-ups across midnight, early stops and repeated visibility events.

## Duration and page lock (steps 15–16)

The tomato clock sits beside the smaller Book of Answers. The dial defaults
to 25 minutes. Tap or drag to a quarter turn, use the arrow keys to step,
or press Home or End to select the shortest or longest duration. Escape
closes the picker.

On Start, the scene gives each eligible solo chibi an equal chance, then
draws one activity for that companion from the available drawings and places.
The selection stays fixed through redraws, rotation and delayed ticks.
If nobody qualifies, the picker stays open and the clock stays idle.

The [duration weights](../app/src/figures/focus.ts) are provisional.
Focus, behaviour and meetings share the [weighted draw](../app/src/figures/weighted.ts).
`focusDrawings(characterId)` lists what is enabled: reading for everyone,
writing and sword practice for Katsura and Takasugi, and music for Takasugi. The draw ignores
the weights of the rest. A weight of 0 turns an activity off for that row.
Katsura and Takasugi have their own rows in `byCharacter` at every
duration. Everyone else uses these defaults.

| Minutes | Reading | Writing | Music | Sword training |
| --- | --- | --- | --- | --- |
| 25 | 80 | 10 | 5 | 5 |
| 50 | 50 | 25 | 15 | 10 |
| 75 | 35 | 25 | 25 | 15 |
| 100 | 25 | 25 | 25 | 25 |

The [modal](../app/src/home/pomodoro-ui.ts) keeps keyboard and pointer input
inside the countdown. A 10% teal overlay leaves the room visible beneath
the curtain. Other figures keep moving and meeting. Escape and in-app
navigation cannot interrupt a running session. Early stop releases the
companion and returns focus to the clock. At zero, the signed note stays open until dismissed.

All 56 Playwright checks passed across the picker, timer, focus, clock,
meetings, behaviour, places and Book of Answers suites. The UI tests cover
dragging, keyboard selection, unavailable companions, navigation, rotation,
early stop and completion on a second run.

## Completion note (step 17)

Edit activity weights in [focus.ts](../app/src/figures/focus.ts). Character
rows replace the default row for that duration. Enable a finished drawing
for everyone in `drawn` or for one character in `drawnFor`.

Edit messages and their relative weights in [focus-notes.ts](../app/src/figures/focus-notes.ts).
Each character can replace the default pool for a specific activity.
A newline starts the next vertical column. Keep IDs stable when editing copy.
Natural completion draws once and holds the result in memory until dismissal.
The [note paper](../app/src/home/scenery/focus-note.svg) has its own wider
silhouette. The signature and seal have a dedicated strip on the left.
Each paragraph starts a vertical column. Long paragraphs wrap within the
paper and trailing line breaks are trimmed for display. Adjust opacity,
short and long text sizes, signature size and spacing in
[pomodoro-note.css](../app/src/home/pomodoro-note.css).

## Strict mode

While a session runs, a hidden document interrupts it immediately. This
includes switching tabs, switching apps and locking the screen when the
browser reports the page as hidden. A deadline reached before the event
wins and the completed note remains available. All stop paths remove the
visibility listener. The picker explains this rule before starting.

## Checks for the music and letter drawings

Type checking passed. The focus tests cover the playing direction and body
position from both sides, both music editors, the letter loop and editor,
and the letter's place on the table at both seats on wide and phone screens. Reading and seated drawings match the earlier SVG versions pixel
for pixel. Restart a long-running dev server before testing. After edits
it can serve two copies of a module, which fails the drawing override test
in chibi.spec.ts. Check that port 4175 serves this checkout, because
Playwright reuses whatever runs there.

## Prototype checks

Type checking passed. In the 114-test browser run, 113 passed. The one
failure, a portrait drag producing another reaction after release in
marshmallow.spec.ts, also reproduced twice in a separate checkout of HEAD.
The focus tests cover the two bodies, page motion and reset, character
style selection, travelling, reading through a long tick, stale session IDs,
actor locking, seat contention, resize, reduced motion and both release paths.

## Previous verification for steps 1–4

Type checking and 110 Playwright checks passed across motion, pose, chibi,
faces, figures, places, meetings and reactions. The new tests cover drawing
priority, fallback, loop boundaries, reduced motion, styled interruption
and per-character cache reuse with a test builder wrapping the seated drawing.

Two existing test issues affect broader runs. The voice countdown assertion in
figures.spec.ts expects the line to outlast the expression. The base revision
ends the 1,400 ms line and 3,000 ms expression together on that tick.
The separate chibi-faces.spec.ts imports a private animate function.
