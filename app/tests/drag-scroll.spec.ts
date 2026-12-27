import { expect, test } from "./fixtures";

// A cast too long for the left curtain (doc/UI_IMPLEMENTATION_V2.md,
// "Scrolling within controls").
test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 800 });
  await page.goto("/");
  await page.waitForFunction(
    () => localStorage.getItem("whosayswhat.reader.v2") !== null,
  );
  await page.goto("/data/manifest.json");
  await page.evaluate(() => {
    const key = "whosayswhat.reader.v2";
    const data = JSON.parse(localStorage.getItem(key)!);
    const now = "2026-12-22T00:00:00Z";
    for (let i = 1; i <= 8; i++)
      data.userCharacters.push({
        id: `ch_${i}`,
        origin: "user",
        name: `很长名字的角色${i}`,
        aliases: [],
        color: "#5d9b4a",
        defaultModelId: "chibi",
        createdAt: now,
        updatedAt: now,
      });
    data.settings.main = "ch_1";
    data.settings.cast = Array.from({ length: 8 }, (_, i) => `ch_${i + 1}`);
    localStorage.setItem(key, JSON.stringify(data));
  });
  await page.goto("/");
});

test("dragging a list scrolls it and never presses the item under the pointer", async ({
  page,
}) => {
  const strip = page.locator(".cast-members");
  await expect(strip).toHaveAttribute("data-drag-scroll", "x");
  expect(
    await strip.evaluate((s) => s.scrollWidth > s.clientWidth),
  ).toBe(true);
  // Start on a slip (a click sends it off stage) and drag left.
  const box = (await strip.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 3, y);
  await page.mouse.move(x - 120, y, { steps: 6 });
  await page.mouse.up();
  // As far as the drag went, or to the end of a shorter overflow.
  const [scrolled, max] = await strip.evaluate((s) => [s.scrollLeft, s.scrollWidth - s.clientWidth]);
  expect(scrolled).toBeGreaterThanOrEqual(Math.min(100, max - 1));
  await expect(strip.locator(".cast-chip")).toHaveCount(8);

  const chip = strip.locator(".cast-chip").nth(2);
  await chip.scrollIntoViewIfNeeded();
  const target = (await chip.boundingBox())!;
  const [cx, cy] = [target.x + target.width / 2, target.y + target.height / 2];
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 3, cy);
  await page.mouse.up();
  await expect(page.locator(".cast-chip")).toHaveCount(7);
});

test("the wheel scrolls the cast's slips sideways", async ({
  page,
}) => {
  const strip = page.locator(".cast-members");
  const box = (await strip.boundingBox())!;
  await page.mouse.move(box.x + 40, box.y + box.height / 2);
  const max = await strip.evaluate((s) => s.scrollWidth - s.clientWidth);
  expect(max).toBeGreaterThan(0);
  await page.mouse.wheel(0, 200);
  await expect
    .poll(() => strip.evaluate((s) => s.scrollLeft))
    .toBeGreaterThanOrEqual(Math.min(100, max - 1));
});
