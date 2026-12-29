// The visitor's own clock (doc/FEAT_CALENDAR.md): the local date and time,
// read again at every whole minute. It knows nothing of the page that shows
// it. The backstage figures keep their own time (home/scene.ts `tick`), which
// stops with the scene; this one follows the real world.

/** A local date and time, to the minute. */
export interface Moment {
  year: number;
  /** 1 to 12. */
  month: number;
  day: number;
  /** 0 is Sunday. */
  weekday: number;
  hour: number;
  minute: number;
}

const MINUTE = 60_000;

export function momentOf(date: Date): Moment {
  return {
    year: date.getFullYear(),
    month: date.getMonth() + 1,
    day: date.getDate(),
    weekday: date.getDay(),
    hour: date.getHours(),
    minute: date.getMinutes(),
  };
}

const EDO_HOURS = "子丑寅卯辰巳午未申酉戌亥";

/**
 * The old double hour an hour falls in, by its branch: 子 is centred on
 * midnight (23:00–0:59), 午 on noon.
 */
export function edoHour(hour: number): string {
  return EDO_HOURS[Math.floor((hour + 1) / 2) % 12]!;
}

/** Milliseconds until the next whole minute; a full minute when exactly on one. */
export function untilNextMinute(date: Date): number {
  return MINUTE - (date.getSeconds() * 1000 + date.getMilliseconds());
}

/**
 * Tell `listener` the time now, then at every whole minute. Each wait is
 * measured afresh, so delays never add up. Browsers slow the timers of a
 * hidden tab, so the time is also read when the tab is shown again.
 * Returns a function that stops it.
 */
export function watchClock(listener: (now: Moment) => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tick = () => {
    clearTimeout(timer);
    const now = new Date();
    timer = setTimeout(tick, untilNextMinute(now));
    listener(momentOf(now));
  };
  const shown = () => {
    if (!document.hidden) tick();
  };
  document.addEventListener("visibilitychange", shown);
  tick();
  return () => {
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", shown);
  };
}
