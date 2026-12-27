import { expect, test, type Page } from "./fixtures";
import { castKatsuraTakasugi } from "./cast";

// The curtain lift between home and the reader (home/lift.ts,
// doc/UI_IMPLEMENTATION_V2.md "Curtain lift").

/** The left panel's cloth outline, which the lift redraws. */
const slit = (page: Page) =>
  page.locator("#noren-cloth-left path").evaluate((path) => path.getAttribute("d"));

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 840 });
  await castKatsuraTakasugi(page);
  await page.goto("/");
});

test("「开始」 lifts the curtain over the reader; 「角色后台」 brings it down again", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const html = page.locator("html");
  const rest = await slit(page);
  await page.getByRole("button", { name: "开始", exact: true }).click();
  await expect(html).toHaveAttribute("data-lift", "open");
  // The cloth moves, then home waits in the cover while the reader renders.
  await expect.poll(() => slit(page)).not.toBe(rest);
  await expect(page.locator(".page-lift .home")).toHaveCount(1);
  await expect(page.locator(".page-lift")).toHaveCount(1);
  // A second 「开始」 while it moves starts nothing.
  await page.locator(".page-lift .start").evaluate((start: HTMLElement) => start.click());
  await expect(html).not.toHaveAttribute("data-lift");
  await expect(page.locator(".page-lift")).toHaveCount(0);
  await expect(page).toHaveURL(/#\/read$/);
  await expect(page.locator(".reading-line").first()).toBeVisible();
  await expect(page.locator("#app")).not.toHaveAttribute("style", /opacity/);

  await page.getByRole("button", { name: "← 角色后台", exact: true }).click();
  await expect(html).toHaveAttribute("data-lift", "close");
  // The reader, with its header, fades over home.
  await expect(page.locator(".page-lift .page-lift-nav .brand")).toHaveCount(1);
  await expect(page.locator(".home")).toBeVisible();
  await expect(html).not.toHaveAttribute("data-lift");
  await expect(page.locator(".page-lift")).toHaveCount(0);
  // All at rest: the cloth, the controls, the figures' layers.
  expect(await slit(page)).toBe(rest);
  for (const control of await page.locator(".cast-chip, .home-title, .start").all())
    await expect(control).not.toHaveAttribute("style", /translate|opacity/);
  await expect(page.locator(".backstage-layer")).not.toHaveAttribute("style", /opacity/);
  await expect(page.locator(".home-action .start")).toBeFocused();
  // And it lifts again.
  await page.getByRole("button", { name: "开始", exact: true }).click();
  await expect(page.locator(".reading-line").first()).toBeVisible();
  await expect(html).not.toHaveAttribute("data-lift");
  expect(errors).toEqual([]);
});

test("with reduced motion the pages cross-fade and the curtain stays still", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const rest = await slit(page);
  await page.getByRole("button", { name: "开始", exact: true }).click();
  // Sample the cloth until the pages have swapped.
  const seen = new Set<string>();
  for (let i = 0; i < 30; i++) {
    const [lift, d] = await page.evaluate(() => [
      document.documentElement.dataset.lift,
      document.querySelector("#noren-cloth-left path")?.getAttribute("d"),
    ]);
    if (d) seen.add(d);
    if (!lift) break;
  }
  expect([...seen]).toEqual([rest]);
  await expect(page.locator(".reading-line").first()).toBeVisible();
  await expect(page.locator("html")).not.toHaveAttribute("data-lift");
});

test("a reader whose lines fail to load still opens, with 「重试」", async ({ page }) => {
  await page.route("**/episodes/**/lines.jsonl", (route) => route.abort());
  await page.getByRole("button", { name: "开始", exact: true }).click();
  await expect(page.getByRole("button", { name: "重试", exact: true })).toBeVisible();
  await expect(page.locator(".page-lift")).toHaveCount(0);
  await expect(page.locator("html")).not.toHaveAttribute("data-lift");
});
