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
  await expect(strip).toHaveAttribute("data-drag-scroll", "y");
  expect(
    await strip.evaluate((s) => s.scrollHeight > s.clientHeight),
  ).toBe(true);
  // Start on a name (a click removes the member) and drag up.
  const box = (await strip.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 3);
  await page.mouse.move(x, y - 120, { steps: 6 });
  await page.mouse.up();
  const scrolled = await strip.evaluate((s) => s.scrollTop);
  expect(scrolled).toBeGreaterThan(100);
  await expect(strip.locator(".cast-chip")).toHaveCount(8);

  const chip = strip.locator(".cast-chip").nth(2);
  await chip.scrollIntoViewIfNeeded();
  const target = (await chip.boundingBox())!;
  await page.mouse.move(target.x + 10, target.y + 10);
  await page.mouse.down();
  await page.mouse.move(target.x + 10, target.y + 13);
  await page.mouse.up();
  await expect(page.locator(".cast-chip")).toHaveCount(7);
});

test("the wheel scrolls the vertical cast list", async ({
  page,
}) => {
  const strip = page.locator(".cast-members");
  const box = (await strip.boundingBox())!;
  await page.mouse.move(box.x + 40, box.y + box.height / 2);
  await page.mouse.wheel(0, 200);
  await expect
    .poll(() => strip.evaluate((s) => s.scrollTop))
    .toBeGreaterThan(100);
});
