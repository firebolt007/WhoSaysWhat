import { expect, test } from "./fixtures";
import { byCharacter, chooseFocus, DURATIONS, focusDrawings } from "../src/figures/focus";
import { focusOpenings } from "../src/figures/focus-notes";
import { pickWeighted } from "../src/figures/weighted";
import { castKatsuraTakasugi } from "./cast";

test("the duration weights apply to available activities only", () => {
  const all = ["bookreading", "letterwriting", "musicplaying", "swordtraining"] as const;
  expect(chooseFocus(25, all, () => 0.799)).toBe("bookreading");
  expect(chooseFocus(25, all, () => 0.8)).toBe("letterwriting");
  expect(chooseFocus(100, all, () => 0.8)).toBe("swordtraining");
  expect(chooseFocus(50, ["bookreading"], () => 0.99)).toBe("bookreading");
  // A character's own row replaces the default, whatever its numbers are.
  for (const [id, rows] of Object.entries(byCharacter))
    for (const minutes of DURATIONS)
      for (const roll of [0, 0.4, 0.8])
        expect(chooseFocus(minutes, all, () => roll, id))
          .toBe(rows[minutes] ? pickWeighted(rows[minutes], () => roll) : chooseFocus(minutes, all, () => roll));
  expect(chooseFocus(75, [], Math.random)).toBeUndefined();
  expect(focusDrawings("gintama:takasugi")).toEqual(["bookreading", "letterwriting", "musicplaying", "swordtraining"]);
  expect(focusDrawings("gintama:katsura")).toEqual(["bookreading", "letterwriting", "swordtraining"]);
  expect(focusDrawings("someone else")).toEqual(["bookreading"]);
});

test("dial snaps, locks navigation, keeps one reader and releases on early stop", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.setFixedTime(new Date(2026, 0, 1));
  await page.goto("/");
  await expect(page.locator('.backstage-figure[data-render-state="ready"]')).toHaveCount(2);
  const clock = page.getByRole("button", { name: "番茄钟" });
  await clock.click();
  const dial = page.getByRole("slider", { name: "专注时长" });
  await expect(dial).toHaveAttribute("aria-valuenow", "25");
  const box = (await dial.boundingBox())!;
  const point = (x: number, y: number) => page.mouse.move(box.x + x * box.width, box.y + y * box.height);
  await point(0.98, 0.5);
  await page.mouse.down();
  await point(0.5, 0.98);
  await expect(dial).toHaveAttribute("aria-valuenow", "50");
  await point(0.02, 0.5);
  await page.mouse.up();
  await expect(dial).toHaveAttribute("aria-valuenow", "75");
  await dial.press("ArrowRight");
  await page.getByRole("button", { name: "开始专注" }).click();
  const time = page.getByRole("timer");
  await expect(time).toHaveText("100:00");
  const bubble = page.locator(".backstage-bubble");
  await expect(bubble).toBeVisible();
  const opening = await bubble.textContent();
  const reader = page.locator('[data-activity="bookreading"], [data-activity="letterwriting"], [data-activity="musicplaying"], [data-activity="swordtraining"]');
  await expect(reader).toHaveCount(1);
  expect(opening).toBe(focusOpenings[await reader.getAttribute("data-activity") as keyof typeof focusOpenings]);
  await expect(bubble).toHaveCount(0);
  const id = await reader.getAttribute("data-id");
  await page.keyboard.press("Escape");
  await page.mouse.click(100, 700);
  await page.evaluate(() => {
    location.hash = "/read";
  });
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator(".backstage-actors")).toHaveJSProperty("inert", true);
  await page.clock.setFixedTime(new Date(2026, 0, 1, 1, 15));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(time).toHaveText("25:00");
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(reader).toHaveAttribute("data-id", id!);
  await page.getByRole("button", { name: "提前结束" }).click();
  await expect(time).toHaveCount(0);
  await expect(clock).toBeFocused();
  await expect(page.locator(".backstage-actors")).toHaveJSProperty("inert", false);
  await expect(reader).toHaveCount(0);
  await clock.click();
  await page.locator(".focus-start").click();
  await page.clock.setFixedTime(new Date(2026, 0, 1, 1, 40));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.locator(".note-words")).toHaveText(/.+/);
  await expect(page.locator(".note-author")).toHaveText(/.+/);
  await expect(time).toHaveCount(0);
  await page.locator(".focus-stop").click();
  await expect(clock).toBeFocused();
});

test("no companion leaves the picker open and Escape returns to the clock", async ({ page }) => {
  await castKatsuraTakasugi(page);
  await page.goto("/");
  await page.locator(".tomato-clock").click();
  await page.locator(".focus-start").click();
  await expect(page.locator(".focus-error")).toBeVisible();
  await expect(page.locator(".focus-lock")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.locator(".tomato-clock")).toBeFocused();
});
