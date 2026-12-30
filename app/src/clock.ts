// The visitor's wall clock runs independently of the backstage scene.
export interface Moment {
  year: number;
  /** 1 to 12. */
  month: number;
  day: number;
  /** 0 is Sunday. */
  weekday: number;
  hour: number;
  minute: number;
  second: number;
}

export function momentOf(date: Date): Moment {
  return {
    year: date.getFullYear(),
    month: date.getMonth() + 1,
    day: date.getDate(),
    weekday: date.getDay(),
    hour: date.getHours(),
    minute: date.getMinutes(),
    second: date.getSeconds(),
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

/** Milliseconds until the next boundary, including a full interval on it. */
export function untilNextMinute(date: Date): number {
  return 60_000 - (date.getSeconds() * 1000 + date.getMilliseconds());
}

export function untilNextSecond(date: Date): number {
  return 1000 - date.getMilliseconds();
}

/** Whole seconds since the Unix epoch, independent of local calendar changes. */
export function epochSeconds(date = new Date()): number {
  return Math.floor(date.getTime() / 1000);
}

// Measure each wait afresh. A tab returning from the background may have
// missed many ticks. Read the time once and replace the pending wake-up.
function schedule(wait: (now: Date) => number, listener: (now: Date) => void): () => void {
  let timer = setTimeout(tick, wait(new Date()));
  function tick() {
    clearTimeout(timer);
    const now = new Date();
    timer = setTimeout(tick, wait(now));
    listener(now);
  }
  function shown() {
    if (!document.hidden) tick();
  }
  document.addEventListener("visibilitychange", shown);
  return () => {
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", shown);
  };
}

/** Report the local time now, at whole minutes and on return to the tab. */
export function watchClock(listener: (now: Moment) => void): () => void {
  const stop = schedule(untilNextMinute, now => listener(momentOf(now)));
  listener(momentOf(new Date()));
  return stop;
}

/** Report epoch seconds at the next whole second and on return to the tab. */
export function watchSeconds(listener: (now: number) => void): () => void {
  return schedule(untilNextSecond, now => listener(epochSeconds(now)));
}
