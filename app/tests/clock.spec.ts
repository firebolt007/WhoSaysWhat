import { expect, test } from "./fixtures";
import { edoHour, epochSeconds, momentOf, untilNextMinute, untilNextSecond } from "../src/clock";

// The visitor's clock (src/clock.ts; doc/FEAT_CALENDAR.md). Dates are built
// from local parts, so the results are the same in every time zone.
// calendar.spec.ts tests `watchClock` with the calendar.

test("a moment is the local date and time, with months from 1 and Sunday as 0", () => {
  expect(momentOf(new Date(2026, 11, 29, 21, 19, 40))).toEqual({
    year: 2026,
    month: 12,
    day: 29,
    weekday: 2,
    hour: 21,
    minute: 19,
    second: 40,
  });
  expect(momentOf(new Date(2027, 0, 3)).weekday).toBe(0);
});

test("a minute later, the last moment of the year is the first of the next", () => {
  const last = new Date(2026, 11, 31, 23, 59, 30);
  expect(momentOf(last)).toMatchObject({ year: 2026, month: 12, day: 31, hour: 23, minute: 59 });
  const next = new Date(last.getTime() + untilNextMinute(last));
  expect(momentOf(next)).toEqual({ year: 2027, month: 1, day: 1, weekday: 5, hour: 0, minute: 0, second: 0 });
});

test("the wait ends on the whole minute; exactly on one, it is a full minute", () => {
  expect(untilNextMinute(new Date(2026, 11, 29, 21, 19, 40))).toBe(20_000);
  expect(untilNextMinute(new Date(2026, 11, 29, 21, 19, 59, 999))).toBe(1);
  expect(untilNextMinute(new Date(2026, 11, 29, 21, 19))).toBe(60_000);
});

test("an old double hour is centred on its even hour, 子 on midnight", () => {
  expect([23, 0, 1, 2, 11, 12, 13, 21, 22].map(edoHour).join("")).toBe("子子丑丑午午未亥亥");
});

test("the second hand uses whole seconds and aligns its next wake-up", () => {
  expect(epochSeconds(new Date(12_999))).toBe(12);
  expect(untilNextSecond(new Date(12_999))).toBe(1);
  expect(untilNextSecond(new Date(13_000))).toBe(1000);
});

test("second ticks leave the minute clock alone and both watchers can stop", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-31T23:59:00Z") });
  await page.goto("/data/manifest.json");
  await page.clock.pauseAt(new Date("2026-12-31T23:59:58.750Z"));
  const watch = await page.evaluateHandle(async () => {
    const source = "/src/clock.ts";
    const { watchClock, watchSeconds } = await import(source);
    const events: string[] = [];
    const minute = watchClock(({ second }: { second: number }) => events.push("m" + second));
    const second = watchSeconds((now: number) => events.push("s" + now % 60));
    return { events, minute, second };
  });
  const events = () => watch.evaluate(w => w.events);
  await page.clock.runFor(249);
  expect(await events()).toEqual(["m58"]);
  await page.clock.runFor(1);
  expect(await events()).toEqual(["m58", "s59"]);
  await page.clock.runFor(1000);
  expect((await events()).slice(2).sort()).toEqual(["m0", "s0"]);
  await watch.evaluate(w => { w.minute(); w.second(); });
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.clock.fastForward(60_000);
  expect(await events()).toHaveLength(4);
});
