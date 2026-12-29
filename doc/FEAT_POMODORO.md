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
| 5 | Add the four directed activities and motion rows. Add a side pose with standing fallback. | Planned |
| 6 | Draw bookreading for both bodies. Sit by the screen with an open book and turn pages. | Planned |
| 7 | Draw letterwriting. Align paper, pen and hand above the low table at both seats. | Planned |
| 8 | Draw musicplaying. Seat the character with an instrument in their lap and animate both hands. | Planned |
| 9 | Draw swordtraining. Animate a side stance, lift, swing and recovery with stable feet and blade clearance. | Planned |
| 10 | Reserve the reading corner and table seat. Find open floor for playing and training. Refit on resize. | Planned |
| 11 | Handle focusStart, focusEnd and focusInterrupt by session ID. Walk to the destination, loop until released and return to idle. | Planned |
| 12 | Coordinate the scene, release existing meetings and props, and exclude the companion from new meetings, including en route. | Planned |
| 13 | Share clock scheduling with the calendar. Recompute remaining milliseconds from the deadline each second and on visibility changes. | Planned |
| 14 | Manage one in-memory session with idle, running and completed states. Finish once and clean up timers. | Planned |
| 15 | Add the clock button, character, duration and activity selection. Check model and place availability before starting. | Planned |
| 16 | Lock the page with a transparent modal. Clear held figures, contain focus, handle Escape and route early stops through focusInterrupt. | Planned |
| 17 | Show the completion note with companion, activity and duration. Dismiss to unlock the room. | Planned |
| 18 | Test occupied seats, interruptions during travel, hidden tabs, repeated sessions, rotation, reduced motion and long runs. | Planned |
| 19 | Record final checks and remaining design decisions here. | Planned |

## References

See [backstage behaviour](BACKSTAGE_BEHAVIOUR.md), [chibi artwork](ART_DIRECTION_V2.md#chibi-poses),
[room layout](ANSWER_BOOK.md) and [calendar timing](FEAT_CALENDAR.md).
## Motion and drawing guide for steps 1–4

An activity names the task. Its pose selects a posture the model supports.
Its optional drawing selects the artwork and its local animation. Keep
bookreading, letterwriting and musicplaying seated by default. Use side for
swordtraining when its drawing is ready.

1. Add a drawing name to [Pose](../app/src/avatar/pose.ts) and its builder to
   [DRAWINGS](../app/src/chibi/drawings.ts). Return the parts and an optional
   animation closure. Keep props in the closure. The adapter measures the
   drawing on first use and reuses it at the standing foot anchor. Reset
   animated joints when the pose argument is absent. Breathing, blinking,
   speaking and facial expressions belong to the adapter.
2. Set a default drawing on a [motion row](../app/src/figures/motion.ts) or
   select one in [styles](../app/src/figures/styles.ts). Activity overrides
   apply field by field from body to character. An explicit activity drawing
   wins over posture defaults. Otherwise look up the resulting posture in
   character style, then body style. The adapter supplies the default.
   Walking shares the standing drawing. A fallback or transition to standing
   clears the original drawing override.
3. Set a positive period in milliseconds to repeat after entry. Read phase
   and progress together. Loop progress wraps to zero each cycle and stays
   at zero without a period. Use Infinity for an externally held length.
   Interruptions respect the styled exit and the existing interruption cap.
   Keep the real deadline in the session.

## Verification

Type checking and 110 Playwright checks passed across motion, pose, chibi,
faces, figures, places, meetings and reactions. The new tests cover drawing
priority, fallback, loop boundaries, reduced motion, styled interruption
and per-character cache reuse with a test builder wrapping the seated drawing.

Two existing test issues affect broader runs. The voice countdown assertion in
figures.spec.ts expects the line to outlast the expression. The base revision
ends the 1,400 ms line and 3,000 ms expression together on that tick.
The separate chibi-faces.spec.ts imports a private animate function.
