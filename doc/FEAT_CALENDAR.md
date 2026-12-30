# Calendar and clock in the backstage

A calendar on the backstage wall shows the visitor's local date and time.
This file holds the implementation steps and their progress. It is updated
with every code change for this feature.

## Progress

| Step | What | Status |
| --- | --- | --- |
| 1 | Clock module and its tests | Done 2026-12-29, committed in `59d350b` |
| UI | Prototype of the calendar, the time and the month view | Design chosen 2026-12-29: pad and wooden tag |
| 2 | The calendar on the wall: today's date and the time | Done 2026-12-29, committed in `a462b76` |
| 3 | Month view, opened by clicking the calendar | Done 2026-12-29, committed in `a462b76` |

**On hold** (2026-12-29): figures that sleep more at night, a sky that
follows the time of day, birthdays and personal notes, and seasonal
curtains. The clock therefore has no part of day or season yet.

## How it works

| File | Role |
| --- | --- |
| [`app/src/clock.ts`](../app/src/clock.ts) | Reads the local time and reports it (`watchClock`). Knows nothing of the page |
| [`app/src/home/calendar.ts`](../app/src/home/calendar.ts), `calendar.css` | The pad and the tag on the left paper screen |
| [`app/src/home/month-sheet.ts`](../app/src/home/month-sheet.ts), `month-sheet.css` | The month the pad opens |
| `app/src/home/scenery/month-landscape.svg` | The lake at the foot of the month |
| [`app/src/home/index.ts`](../app/src/home/index.ts) | Hangs the calendar in the scene |
| [`app/src/ui/overlay.ts`](../app/src/ui/overlay.ts) | Lets the month place itself, as the picker ring does |

- The time is read once at the start, at every whole minute, and when a
  hidden tab is shown again. Each wait is measured afresh, so delays never
  add up. Midnight needs no special case, since the whole date is read each
  time.
- The calendar is drawn once and moved between home redraws, like the
  curtain. It follows the clock once and changes only its own text.
- The month is one of the app's popovers, so Escape, a click outside, a home
  redraw or a window resize closes it. While open it follows the clock too,
  and moves the mark when midnight passes.
- The backstage figures keep their own time, which advances at most 100 ms
  per frame and stops with the scene. The two clocks stay separate.
- Nothing is saved. The time zone is the browser's.

## UI prototype

`prototype/calendar/` (ignored by Git) hangs the calendar in the real home
page without changing the site's files. Run
`node prototype/calendar/serve.mjs` and open
[127.0.0.1:4198](http://127.0.0.1:4198/). `?at=2026-12-29T21:19` sets the
time and `?clean` hides the review bar.

- **Date.** A tear-off pad under an indigo binding, like the Book of
  Answers, on the left paper screen. It is `clamp(52px, min(4.9cqw, 9.4cqh),
  88px)` wide and starts 10.5% from the top (7% in portrait).
- **Time.** A wooden tag hangs from the pad on two cords: `亥の刻` over
  `21:19`. It only shows the time and cannot be clicked.
- **Portrait.** The pad becomes a narrow slip with vertical text, and the
  tag shows the hours over the minutes. The pad's touch area is at least
  44 px wide.
- **Midnight.** The top page tears off and falls. Pointed at, it lifts a
  little. With reduced motion it does neither.
- **Month.** Only a click on the pad opens it, beside the calendar or below
  it on a phone. The sheet is 336 × 361 px, narrower on small phones: Monday
  first, today under the red seal, buttons for the previous and next month,
  and 「回到今天」 in any other month. The title carries the old month name
  (師走) and the year. Escape or a click outside closes it. Escape returns
  focus to the pad.

Dropped: a pillar clock (尺時計) for the time, and a larger pad and month
sheet.

Checked 2026-12-29 in Chrome at 1440 × 840, 1280 × 720, 844 × 390,
768 × 1024, 390 × 844 and 320 × 640: the page tearing at a year's end, a
month of six rows, and keyboard use.

## Steps

### Step 1: Clock module

- [x] `momentOf(date)`: the local year, month (1–12), day, weekday (0 is
  Sunday), hour, minute and second.
- [x] `untilNextMinute(date)`: the milliseconds left in this minute.
- [x] `watchClock(listener)`: reports the time as described above and
  returns a function that stops it.
- [x] Tests for the first two in
  [`app/tests/clock.spec.ts`](../app/tests/clock.spec.ts): an ordinary time,
  the end of a year, and the wait at and between whole minutes.

`watchClock` needs a page and is tested with the calendar in step 2.

The [Pomodoro](FEAT_POMODORO.md#clock-and-session-for-steps-1314) shares the
scheduler. `epochSeconds()` supplies the current whole Unix second and
`watchSeconds(listener)` reports the next whole second and subsequent ones
while the countdown runs. Both watchers resynchronise when the tab becomes
visible. Only the scheduler uses milliseconds for browser delays. The
calendar still updates by the minute. `clock.spec.ts` runs both watchers on a
page.

### Step 2: The calendar on the wall

- [x] `calendar()` creates the element once and returns the same one on
  every home redraw.
- [x] `edoHour(hour)` in `clock.ts`: the old double hour, 子 centred on
  midnight.
- [x] The pad and the tag as in the prototype, with the narrow slip in
  portrait.
- [x] At midnight the old page tears off, unless motion is reduced or the
  home page is not showing.

### Step 3: Month view

- [x] The pad (not the tag) opens the month, with today marked.
- [x] Previous and next month, and 「回到今天」 in any other month.
- [x] Keyboard: focus starts on 「下个月」, and Escape returns it to the pad.
- [x] On screens up to 350 px wide the title has a smaller margin, so the
  longest month name clears 「回到今天」.

## Tests

[`app/tests/calendar.spec.ts`](../app/tests/calendar.spec.ts) sets the
page's clock and covers the minute and the date changing, reduced motion,
redraws, a hidden tab shown again, opening and closing the month, its
layout, midnight with the month open, and five screen sizes.
[`app/tests/clock.spec.ts`](../app/tests/clock.spec.ts) covers the pure
functions, and the minute and second watchers side by side.

Checked 2026-12-29: `npm run typecheck` passes, and so do all 16 tests in
the two files. They also pass three times over
on four workers at once.

The rest of the frontend suite, 2026-12-29 on four workers: 385 passed, 23
failed, 1 skipped.

- 21 of the failures come out the same on commit `59d350b`, before steps 2
  and 3 (`edit`, `figures`, `floating`, `framing`, `groups`, `home`,
  `marshmallow` and `reader` specs).
- `home.spec.ts:753` passed when run again.
- The midnight test here missed the falling page on a busy computer. It now
  records the page as it tears off, and passes.

`chibi-faces.spec.ts` was left out: it imports `animate`, which
`app/src/chibi/adapter.ts` does not export, so it cannot load.
