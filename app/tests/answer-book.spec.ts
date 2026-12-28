import { expect, test, type Page } from "./fixtures";
import { castKatsuraTakasugi } from "./cast";
import { createCharacter } from "../src/characters";
import { insertCustom } from "../src/lines";
import { initialData, newCollection } from "../src/store";
import type { CharacterId, ReaderData } from "../src/types";

const cover = (page: Page) => page.getByRole("button", { name: "答案之书", exact: true });
const book = (page: Page) => page.getByRole("dialog", { name: "答案之书" });

async function visit(page: Page, data: ReaderData) {
  await page.goto("/data/manifest.json");
  await page.evaluate((data) => localStorage.setItem("whosayswhat.reader.v2", JSON.stringify(data)), data);
  await page.goto("/");
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test("on-stage speakers have slips even on an empty veranda, without loading episodes", async ({ page }) => {
  await castKatsuraTakasugi(page);
  const episodes: string[] = [];
  page.on("request", (req) => {
    if (req.url().endsWith("/lines.jsonl")) episodes.push(req.url());
  });
  await page.goto("/");
  await expect(page.locator(".backstage-figure")).toHaveCount(0);
  await cover(page).press("Enter");
  const dialog = book(page);
  await expect(dialog).toBeVisible();
  const slips = dialog.getByRole("group").getByRole("button");
  const turn = dialog.getByRole("button", { name: "翻阅" });
  await expect(slips).toHaveText(["桂小太郎", "高杉晋助"]);
  await expect(slips.first()).toBeFocused();
  await expect(turn).toBeDisabled();
  await page.keyboard.press("Space");
  await expect(slips.first()).toHaveAttribute("aria-pressed", "true");
  await expect(turn).toBeEnabled();
  await page.keyboard.press("ArrowRight");
  await expect(slips.last()).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog.locator(".book-caption")).toHaveText("桂小太郎 · 高杉晋助");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Space");
  await expect(dialog.locator(".book-caption")).toHaveText("高杉晋助");
  await expect(slips.last()).toHaveAttribute("aria-pressed", "true");
  await slips.last().click();
  await expect(dialog.locator(".book-caption")).toHaveText("选签 · 可多选");
  await expect(turn).toBeDisabled();
  await slips.first().click();
  await page.keyboard.press("Escape");
  await expect(cover(page)).toBeFocused();
  await cover(page).click();
  await expect(turn).toBeDisabled();
  await expect(dialog.getByRole("button", { pressed: true })).toHaveCount(0);
  await page.mouse.click(5, 5);
  await expect(dialog).toHaveCount(0);
  await expect(cover(page)).toBeFocused();
  expect(episodes).toEqual([]);
});

test("a blank book has a close button and no inactive picker", async ({ page }) => {
  const data = initialData([]);
  data.settings.showGintama = false;
  createCharacter(data, "没有台词", "#2f556b");
  await visit(page, data);
  await cover(page).click();
  const dialog = book(page);
  await expect(dialog.getByText("此页留白")).toBeVisible();
  await expect(dialog.getByText("还没有可回答的角色。")).toBeVisible();
  await expect(dialog.getByRole("button")).toHaveCount(1);
  const close = dialog.getByRole("button", { name: "关闭答案之书" });
  await expect(close).toBeFocused();
  await close.click();
  await expect(cover(page)).toBeFocused();
});

test("only eligible slips appear in roster order, including a user with a personal collection", async ({ page }) => {
  const data = initialData([]);
  data.settings.backstageLanguages = { ja: false, zh: true };
  data.hiddenBuiltins.push("gintama:katsura" as CharacterId);
  const user = createCharacter(data, "小樱", "#bc637a")!;
  const other = createCharacter(data, "小雨", "#2f556b")!;
  const spring = newCollection("春天");
  data.collections.push(spring);
  const line = insertCustom(data, spring, undefined, [user.id]);
  line.zh = "春日的问候";
  line.ja = "こんにちは";
  insertCustom(data, spring, undefined, [user.id, other.id]).zh = "合说";
  data.settings.main = "gintama:takasugi" as CharacterId;
  data.settings.cast = [data.settings.main];
  await visit(page, data);
  await cover(page).click();
  const dialog = book(page);
  const slips = dialog.getByRole("group").getByRole("button");
  await expect(slips).toHaveText(["高杉晋助", "小樱"]);
  await slips.last().click();
  await dialog.getByRole("button", { name: "翻阅" }).click();
  await expect(dialog.getByText("在心里了吗？")).toBeVisible();
  await expect(dialog.getByRole("status")).toHaveText("春日的问候", { timeout: 8000 });
  await expect(dialog.locator(".book-leaf")).toHaveCount(0);
  await expect(dialog.getByText("小樱")).toBeVisible();
  await expect(dialog.getByRole("group")).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "翻阅" })).toHaveCount(0);
  await dialog.getByRole("button", { name: spring.name }).click();
  await expect(page.locator(`.reading-line.search-hit[data-id="${line.id}"]`)).toBeInViewport();
  await expect(page.locator(".reading-line.search-hit")).toBeFocused();
  await page.goBack();
  await expect(page.locator(".cast-chip .name-slip-name").first()).toHaveText("高杉晋助");
  await expect(dialog).toHaveCount(0);
});

test("on a narrow phone the slips scroll while the action stays in place", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const data = initialData([]);
  data.settings.showGintama = false;
  // Each answers from a personal collection (台下台词 never answers).
  const answers = newCollection("回答");
  data.collections.push(answers);
  for (const name of ["一", "二", "三", "四", "五", "六", "七", "八"]) {
    const user = createCharacter(data, name, "#bc637a")!;
    insertCustom(data, answers, undefined, [user.id]).zh = "回答" + name;
  }
  await visit(page, data);
  await cover(page).click();
  const dialog = book(page);
  const slips = dialog.getByRole("group").getByRole("button");
  const turn = dialog.getByRole("button", { name: "翻阅" });
  const start = await turn.boundingBox();
  await expect(slips.last()).not.toBeInViewport();
  const strip = dialog.locator('[data-drag-scroll="x"]');
  const box = (await slips.nth(1).boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 60, y, { steps: 6 });
  await page.mouse.up();
  expect(await strip.evaluate(el => el.scrollLeft)).toBeGreaterThan(40);
  await expect(turn).toBeDisabled();
  // The wheel over the strip scrolls it back.
  const area = (await strip.boundingBox())!;
  await page.mouse.move(area.x + area.width / 2, area.y + area.height / 2);
  await page.mouse.wheel(0, -100);
  await expect.poll(() => strip.evaluate(el => el.scrollLeft)).toBe(0);
  await slips.first().click();
  for (let i = 1; i < 8; i++) await page.keyboard.press("ArrowRight");
  await expect(slips.last()).toBeFocused();
  await expect(slips.last()).toBeInViewport();
  await page.keyboard.press("Space");
  await expect(dialog.locator(".book-caption")).toHaveText("一 · 八");
  expect(await turn.boundingBox()).toEqual(start);
  await page.setViewportSize({ width: 568, height: 320 });
  await expect(dialog.getByRole("button", { pressed: true })).toHaveCount(2);
  await expect(dialog.getByRole("button", { name: "关闭答案之书" })).toBeInViewport();
  await expect(turn).toBeInViewport();
  await turn.click();
  await expect(dialog.getByRole("status")).toHaveText(/^回答[一八]$/, { timeout: 8000 });
  // A personal collection's answer links to it.
  await expect(dialog.locator(".book-source")).toHaveText("回答");
  await expect(dialog.getByRole("button", { name: "回答", exact: true })).toHaveCount(1);
});

test("a delayed answer cannot replace a newly opened picker", async ({ page }) => {
  await castKatsuraTakasugi(page);
  await page.goto("/");
  let release!: () => void;
  const wait = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/episodes/**/lines.jsonl", async route => {
    await wait;
    await route.abort();
  });
  await cover(page).click();
  const dialog = book(page);
  await dialog.getByRole("button", { name: "桂小太郎", exact: true }).click();
  const pending = page.waitForRequest("**/episodes/**/lines.jsonl");
  await dialog.getByRole("button", { name: "翻阅" }).click();
  const request = await pending;
  await page.keyboard.press("Escape");
  await cover(page).click();
  const failed = page.waitForEvent("requestfailed", req => req === request);
  release();
  await failed;
  await expect(dialog.getByRole("button", { name: "翻阅" })).toBeDisabled();
  await expect(dialog.getByRole("group")).toBeVisible();
});

test("turn two to five leaves, then follow the episode and restore the cast", async ({ page }) => {
  await castKatsuraTakasugi(page);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.route("**/data/character_index.jsonl", async route => {
    const response = await route.fetch();
    const body = (await response.text()).split("\n").filter(row =>
      row.includes("6be108de-0273-40df-a651-aab2fec1ffbd")).join("\n");
    await route.fulfill({ response, body });
  });
  await page.goto("/");
  await cover(page).click();
  const dialog = book(page);
  await dialog.getByRole("button", { name: "高杉晋助", exact: true }).click();
  await dialog.getByRole("button", { name: "翻阅" }).click();
  const leaves = dialog.locator(".book-leaf");
  await expect(leaves.first()).toBeAttached({ timeout: 8000 });
  const count = await leaves.count();
  expect(count).toBeGreaterThanOrEqual(2);
  expect(count).toBeLessThanOrEqual(5);
  await expect(dialog.locator(".book-words p")).toHaveCount(2);
  await expect(leaves).toHaveCount(0);
  await dialog.getByRole("button", { name: /第 16 集 · \d+:\d+/ }).click();
  await expect(page.locator(".reading-line.search-hit")).toBeInViewport();
  await page.getByRole("button", { name: "← 角色后台", exact: true }).click();
  await expect(page.locator(".cast-chip .name-slip-name")).toHaveText(["桂小太郎", "高杉晋助"]);
});

test("a character with only 台下台词 has no slip, and with none left the book is blank", async ({ page }) => {
  await page.goto("/");
  await page.goto("/data/manifest.json");
  const saved: ReaderData = await page.evaluate(() => JSON.parse(localStorage.getItem("whosayswhat.reader.v2")!));
  const list = saved.collections.find(c => c.owner === "gintama:katsura")!;
  const line = insertCustom(saved, list, undefined, [list.owner as CharacterId]);
  line.zh = "自己的台词";
  line.origin = { uuid: "source", episode: 3, start_ms: 65000, end_ms: 66000 };
  // No original lines to answer from.
  await page.route("**/data/character_index.jsonl", route => route.fulfill({body:""}));
  await visit(page, saved);
  await cover(page).click();
  const dialog = book(page);
  await expect(dialog.getByRole("button", { name: "桂小太郎", exact: true })).toHaveCount(0);
  await expect(dialog.getByRole("group")).toHaveCount(0);
  await expect(dialog).toContainText("此页留白");
});
