# Calendar and clock in the backstage

A calendar on the backstage wall shows the visitor's local date and time.
This file holds the implementation steps and their progress. It is updated
with every code change for this feature.

## Progress

| Step | What | Status |
| --- | --- | --- |
| 1 | Clock module and its tests | Done 2026-12-29, not committed |
| 2 | The calendar on the wall: today's date and the time | Not started |
| 3 | Month view, opened by clicking the calendar | Not started; may wait for birthdays and notes |

**On hold** (2026-12-29): figures that sleep more at night, a sky that
follows the time of day, birthdays and personal notes, and seasonal
curtains. The clock therefore has no part of day or season yet.

## How it works

- [`app/src/clock.ts`](../app/src/clock.ts) reads the time and knows nothing
  of the page. The calendar will pass it a function that writes the text.
- The calendar reads the time once at the start, at every whole minute, and when a
  hidden tab is shown again. Each wait is measured afresh, so delays never
  add up. Midnight needs no special case, since the whole date is read each
  time.
- The backstage figures keep their own time, which advances at most 100 ms
  per frame and stops with the scene. The two clocks stay separate.
- Nothing is saved. The time zone is the browser's.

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

The [Pomodoro](FEAT_POMODORO.md#clock-and-session-for-steps-1314) shares the
scheduler. `epochSeconds()` supplies the current whole Unix second and
`watchSeconds(listener)` reports the next whole second and subsequent
ones while the countdown runs. Both watchers resynchronise when the tab
becomes visible. Only the scheduler uses milliseconds for browser delays.
The calendar still updates by the minute. Browser tests in
[clock.spec.ts](../app/tests/clock.spec.ts) cover both watchers.

Checked 2026-12-29: `npm run typecheck` passes, and so do `clock.spec.ts`
(3 tests), `behaviour.spec.ts` and `text.spec.ts`. The full frontend suite
was not run.

### Step 2: The calendar on the wall

- [ ] `app/src/home/calendar.ts`: `calendar()` creates the element once and
  returns the same one on every home redraw, as `home/curtain.ts` does. It
  calls `watchClock` once and changes only its own text.
- [ ] Add it to the scene in `renderHome` (`app/src/home/index.ts`).
- [ ] Place it on the left paper screen. That screen is only about 35 px
  wide on a phone, which needs a narrow date slip.
- [ ] Browser tests with Playwright's clock: the minute changes, the date
  changes at midnight, a home redraw keeps a single calendar, and a tab
  shown again has the right time.
- [ ] Compare screenshots at desktop and phone sizes.

### Step 3: Month view

- [ ] Make the calendar a button that opens the month, with today marked.
- [ ] Buttons for the previous and next month.
- [ ] Keyboard use, Escape to close, and focus back on the calendar.

## Open questions

1. Time format: `21:19` alone, or with the old Edo hour (`亥の刻 21:19`).
   Suggested: both. Needed for step 2.
2. Whether step 3 waits until birthdays and notes are wanted. Suggested:
   yes, since dates alone give it little use.
