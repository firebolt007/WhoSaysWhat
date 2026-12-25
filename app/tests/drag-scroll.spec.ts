import { expect, test } from "./fixtures";

// A cast too long for a narrow strip (doc/UI_IMPLEMENTATION_V2.md,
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
    data.settings.others = Array.from({ length: 7 }, (_, i) => `ch_${i + 2}`);
    localStorage.setItem(key, JSON.stringify(data));
  });
  await page.goto("/");
});

const main = (page: import("@playwright/test").Page) =>
  page.evaluate(
    () =>
      JSON.parse(localStorage.getItem("whosayswhat.reader.v2")!).settings.main,
  );

test("dragging a list scrolls it and never presses the item under the pointer", async ({
  page,
}) => {
  const strip = page.locator(".cast-members");
  await expect(strip).toHaveAttribute("data-drag-scroll", "x");
  expect(
    await strip.evaluate((s) => s.scrollWidth > s.clientWidth),
  ).toBe(true);
  // Start on a name (a click opens the cast menu) and drag left.
  const box = (await strip.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 3, y);
  await page.mouse.move(x - 120, y, { steps: 6 });
  await page.mouse.up();
  const scrolled = await strip.evaluate((s) => s.scrollLeft);
  expect(scrolled).toBeGreaterThan(100);
  await expect(page.locator(".cast-menu")).toHaveCount(0);

  // A movement under 5px is still a click: the menu opens.
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 3, y);
  await page.mouse.up();
  await expect(page.locator(".cast-menu")).toBeVisible();
  await page
    .locator(".cast-menu")
    .getByRole("button", { name: "让很长名字的角色2当主视角" })
    .click();
  await expect.poll(() => main(page)).toBe("ch_2");
});

test("a plain vertical wheel moves a horizontal strip sideways", async ({
  page,
}) => {
  const strip = page.locator(".cast-members");
  const box = (await strip.boundingBox())!;
  await page.mouse.move(box.x + 40, box.y + box.height / 2);
  await page.mouse.wheel(0, 200);
  await expect
    .poll(() => strip.evaluate((s) => s.scrollLeft))
    .toBeGreaterThan(100);
});
