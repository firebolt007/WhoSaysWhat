import { expect, test, type Page } from "./fixtures";

// The calendar on the home page and the month it opens (src/home/calendar.ts,
// month-sheet.ts; doc/FEAT_CALENDAR.md). The page's clock is set, in the
// local time zone that the browser shares with these tests.

const pad = (page: Page) => page.locator(".calendar-pad");
const sheet = (page: Page) => page.getByRole("dialog", { name: "月历" });
const title = (page: Page) => sheet(page).locator(".month-names");
const time = (page: Page) => page.locator(".calendar-time");

/** 29 December 2026, a Tuesday, at 21:19:10 unless told otherwise. */
async function visit(page: Page, at = new Date(2026, 11, 29, 21, 19, 10)) {
  await page.clock.install({ time: at });
  await page.goto("/");
  await expect(pad(page)).toBeVisible();
}

test("the pad shows today, the tag the time, which moves on each minute", async ({ page }) => {
  await visit(page);
  await expect(pad(page)).toHaveAccessibleName("12月29日 周二，打开月历");
  await expect(page.locator(".calendar-page > span")).toHaveText(["十二月", "29", "周二"]);
  await expect(page.locator(".calendar-hour")).toHaveText("亥の刻");
  await expect(time(page)).toHaveText("21:19");
  await page.clock.runFor(60_000);
  await expect(time(page)).toHaveText("21:20");
});

/** Notes the day on every page that tears off from now on: a fall is too short to wait for. */
const watchTorn = (page: Page) =>
  page.evaluate(() => {
    const days: string[] = [];
    (window as unknown as { torn: string[] }).torn = days;
    new MutationObserver((changes) => {
      for (const { addedNodes } of changes)
        for (const node of addedNodes)
          if (node instanceof Element && node.matches(".torn"))
            days.push(node.querySelector(".calendar-day")!.textContent!);
    }).observe(document.querySelector(".calendar-pad")!, { childList: true });
  });
const torn = (page: Page) =>
  page.evaluate(() => (window as unknown as { torn: string[] }).torn);

test("at midnight the page tears off; with reduced motion it just changes", async ({ page }) => {
  const late = new Date(2026, 11, 31, 23, 59, 10);
  await visit(page, late);
  await watchTorn(page);
  await page.clock.runFor(60_000);
  await expect(pad(page)).toHaveAccessibleName("1月1日 周五，打开月历");
  await expect(time(page)).toHaveText("00:00");
  expect(await torn(page)).toEqual(["31"]);
  await expect(page.locator(".calendar-page")).toHaveCount(1);
  await expect(page.locator(".calendar-day")).toHaveText("1");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.setSystemTime(late);
  await page.reload();
  await expect(page.locator(".calendar-day")).toHaveText("31");
  await watchTorn(page);
  await page.clock.runFor(60_000);
  await expect(page.locator(".calendar-day")).toHaveText("1");
  expect(await torn(page)).toEqual([]);
});

test("home redraws and a trip to another page keep the one calendar, still running", async ({ page }) => {
  await visit(page);
  await pad(page).evaluate((node) => (node.dataset.kept = "yes"));
  const gintama = page.locator(".home-gintama");
  await gintama.click();
  await expect(gintama).toHaveAttribute("aria-checked", "false");
  await gintama.click();
  await expect(gintama).toHaveAttribute("aria-checked", "true");
  await expect(pad(page)).toHaveCount(1);
  await expect(pad(page)).toHaveAttribute("data-kept", "yes");
  await page.clock.runFor(60_000);
  await expect(time(page)).toHaveText("21:20");
});

test("a tab shown again reads the time at once, without waiting for its timer", async ({ page }) => {
  await visit(page);
  // The system clock moves on while the timers of a hidden tab do not run.
  await page.clock.setSystemTime(new Date(2026, 11, 30, 8, 5, 0));
  await expect(time(page)).toHaveText("21:19");
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(time(page)).toHaveText("08:05");
  await expect(page.locator(".calendar-hour")).toHaveText("辰の刻");
  await expect(pad(page)).toHaveAccessibleName("12月30日 周三，打开月历");
});

test("only the pad opens the month; Escape, a click outside and the pad close it", async ({ page }) => {
  await visit(page);
  await page.locator(".calendar-tag").click();
  await expect(sheet(page)).toHaveCount(0);

  await pad(page).click();
  await expect(sheet(page)).toBeVisible();
  await expect(pad(page)).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await expect(sheet(page)).toHaveCount(0);
  await expect(pad(page)).toBeFocused();
  await expect(pad(page)).toHaveAttribute("aria-expanded", "false");

  await page.keyboard.press("Enter");
  await expect(sheet(page).getByRole("button", { name: "下个月" })).toBeFocused();
  await page.mouse.click(700, 420);
  await expect(sheet(page)).toHaveCount(0);

  await pad(page).click();
  await expect(sheet(page)).toBeVisible();
  await pad(page).click();
  await expect(sheet(page)).toHaveCount(0);
});

test("the month starts on Monday and marks today; other months offer the way back", async ({ page }) => {
  await visit(page);
  await pad(page).click();
  const days = sheet(page).locator(".month-day");
  const today = sheet(page).locator('[aria-current="date"]');
  const back = sheet(page).getByRole("button", { name: "回到今天" });
  const column = (index: number) =>
    days.nth(index).evaluate((day) => {
      const heads = [...day.parentElement!.querySelectorAll(".month-weekday")];
      const centre = (node: Element) => {
        const box = node.getBoundingClientRect();
        return box.left + box.width / 2;
      };
      return heads.find((head) => Math.abs(centre(head) - centre(day)) < 2)?.textContent;
    });
  await expect(title(page)).toHaveText("十二月師走2026");
  await expect(sheet(page).locator(".month-weekday")).toHaveText([..."一二三四五六日"]);
  await expect(days).toHaveCount(31);
  await expect(today).toHaveText("29");
  expect(await column(0)).toBe("二"); // 1 December 2026
  await expect(back).toBeHidden();

  const next = sheet(page).getByRole("button", { name: "下个月" });
  await next.click();
  await expect(title(page)).toHaveText("一月睦月2027");
  expect(await column(0)).toBe("五");
  await expect(today).toHaveCount(0);
  await next.click();
  // February 2027: 28 days from a Monday.
  await expect(days).toHaveCount(28);
  expect(await column(0)).toBe("一");
  await back.click();
  await expect(title(page)).toHaveText("十二月師走2026");
  await expect(today).toHaveText("29");
  await expect(next).toBeFocused();
  await sheet(page).getByRole("button", { name: "上个月" }).click();
  await expect(title(page)).toHaveText("十一月霜月2026");
  await expect(days).toHaveCount(30);
});

test("the mark moves to the new day when midnight passes with the month open", async ({ page }) => {
  await visit(page, new Date(2026, 11, 30, 23, 59, 10));
  await pad(page).click();
  const today = sheet(page).locator('[aria-current="date"]');
  await expect(today).toHaveText("30");
  await page.clock.runFor(60_000);
  await expect(today).toHaveText("31");
  // Into January: December stays on show, without a mark.
  await page.clock.setSystemTime(new Date(2026, 11, 31, 23, 59, 10));
  await page.clock.runFor(60_000);
  await expect(today).toHaveCount(0);
  await expect(title(page)).toHaveText("十二月師走2026");
  await sheet(page).getByRole("button", { name: "回到今天" }).click();
  await expect(title(page)).toHaveText("一月睦月2027");
  await expect(today).toHaveText("1");
});

for (const [width, height] of [
  [1440, 840],
  [844, 390],
  [768, 1024],
  [390, 844],
  [320, 640],
] as const)
  test(`the calendar and the month fit ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await visit(page, new Date(2026, 9, 10, 21, 19, 10));
    // The buttons in the corner of the sky keep their clicks.
    const free = await page.getByRole("button", { name: "导入", exact: true }).evaluate((node) => {
      const box = node.getBoundingClientRect();
      return node.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
    });
    expect(free).toBe(true);
    const reach = await pad(page).evaluate((node) => {
      const { top, height } = node.getBoundingClientRect();
      let across = 0;
      for (let x = 0; x < innerWidth / 4; x++)
        if (node.contains(document.elementFromPoint(x, top + height * 0.6))) across++;
      return across;
    });
    expect(reach).toBeGreaterThanOrEqual(44);
    await pad(page).click();
    // The longest title, 神無月, beside 「回到今天」.
    await sheet(page).getByRole("button", { name: "下个月" }).click();
    await sheet(page).getByRole("button", { name: "上个月" }).click();
    const box = (await sheet(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.y + box.height).toBeLessThanOrEqual(height);
    for (let i = 0; i < 12; i++) {
      await sheet(page).getByRole("button", { name: "下个月" }).click();
      const over = await sheet(page).evaluate((node) => {
        const head = node.querySelector(".month-head")!;
        const back = node.querySelector(".month-back")!;
        const names = node.querySelector(".month-names")!.getBoundingClientRect();
        return Math.max(
          node.scrollWidth - node.clientWidth,
          node.scrollHeight - node.clientHeight,
          head.scrollWidth - head.clientWidth,
          names.right - back.getBoundingClientRect().left,
        );
      });
      expect(over).toBeLessThanOrEqual(0);
    }
  });
