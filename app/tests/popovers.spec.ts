import { test, expect, type Page } from "./fixtures";
import { castKatsuraTakasugi } from "./cast";

// These tests read with 桂 and 高杉 in the cast.
test.beforeEach(({ page }) => castKatsuraTakasugi(page));

async function open(page: Page) {
  await page.goto("/#/read");
  await expect(page.locator(".reading-line").first()).toBeVisible();
}

test("character panel updates selection and dialogue choices while open", async ({
  page,
}) => {
  await open(page);
  const trigger = page.getByRole("button", { name: "角色选择", exact: true });
  await trigger.click();
  const groups = page.locator(".people-panel .people-options");
  const main = groups.first();
  const oldName = (await main.locator('[aria-pressed="true"]').textContent())!;
  const next = main.locator('[aria-pressed="false"]').first();
  const nextName = (await next.textContent())!;
  await next.click();
  await expect(
    main.getByRole("button", { name: nextName, exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    main.getByRole("button", { name: oldName, exact: true }),
  ).toHaveAttribute("aria-pressed", "false");
  await expect(
    groups.last().getByRole("button", { name: nextName, exact: true }),
  ).toHaveCount(0);
  const other = groups
    .last()
    .getByRole("button", { name: oldName, exact: true });
  const previous = await other.getAttribute("aria-pressed");
  await other.click();
  await expect(other).toHaveAttribute(
    "aria-pressed",
    previous === "true" ? "false" : "true",
  );
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await trigger.click();
  await expect(
    main.getByRole("button", { name: nextName, exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
});

test("display settings retain their current trigger and keyboard focus after changes", async ({
  page,
}) => {
  await open(page);
  const trigger = page.getByRole("button", { name: "显示设置", exact: true });
  await trigger.click();
  const toggle = page.getByRole("switch", { name: "原文", exact: true });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
});

test("model picker follows its replacement trigger and closes with one click", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // The picker is ~610px tall with the chibi's row: give it room beside its
  // trigger, or it is clamped on top of the avatar and the closing click
  // cannot reach it.
  await page.setViewportSize({ width: 1280, height: 1300 });
  await open(page);
  const row = page.locator(".reading-line").first();
  await row.evaluate((node) => node.scrollIntoView({ block: "center" }));
  const trigger = row.locator(":scope > .avatar");
  await trigger.click();
  await page
    .locator(".avatar-picker")
    .getByRole("button", { name: /^沿用/ })
    .click();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await trigger.click();
  await expect(page.locator(".avatar-picker")).toBeVisible();
  await trigger.click();
  await expect(page.locator(".popover")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("the reader's model picker hangs from its avatar, follows it and closes once it is gone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 840 });
  await open(page);
  const avatar = () => page.locator(".reading-line:has(> .avatar)").nth(1).locator(":scope > .avatar");
  const picker = page.locator(".avatar-model-popover");
  await avatar().evaluate((node) => node.scrollIntoView({ block: "center" }));
  await avatar().click();
  // Below it, aligned with it, 11px away.
  let a = (await avatar().boundingBox())!;
  let p = (await picker.boundingBox())!;
  await expect(picker).toHaveAttribute("data-side", "below");
  expect(Math.round(p.y - (a.y + a.height))).toBe(11);
  expect(Math.round(p.x)).toBe(Math.round(a.x));
  // The page scrolls; the picker goes with the avatar.
  await page.mouse.move(700, 120);
  await page.mouse.wheel(0, 100);
  await expect.poll(async () => {
    a = (await avatar().boundingBox())!;
    p = (await picker.boundingBox())!;
    return Math.round(p.y - (a.y + a.height));
  }).toBe(11);
  await page.keyboard.press("Escape");
  // Near the bottom of the window it opens above.
  await avatar().evaluate((node) => {
    node.scrollIntoView({ block: "end" });
    scrollBy(0, 40);
  });
  await avatar().click();
  await expect(picker).toHaveAttribute("data-side", "above");
  a = (await avatar().boundingBox())!;
  p = (await picker.boundingBox())!;
  expect(Math.round(a.y - (p.y + p.height))).toBe(11);
  // A save redraws the reader: the picker stays with the new avatar.
  await picker.locator(".avatar-state-options .avatar-choice").nth(1).click();
  await expect(picker.locator('.avatar-state-options [aria-pressed="true"]')).toHaveCount(1);
  await expect(avatar()).toHaveAttribute("aria-expanded", "true");
  // Scrolled under the sticky header, the avatar takes the picker with it.
  // (The wheel over the picker would scroll the picker.)
  await page.mouse.move(1420, 420);
  for (let i = 0; i < 12 && (await picker.count()); i++) {
    await page.mouse.wheel(0, 150);
    await page.waitForTimeout(50);
  }
  await expect(picker).toHaveCount(0);
});

test("speaker chips list every character, even in an empty collection, and follow a speaker change", async ({
  page,
}) => {
  await open(page);
  const catalog = await (await page.request.get("/characters.json")).json();
  await page.getByRole("button", { name: "← 角色后台", exact: true }).click();
  await page.getByRole("button", { name: "选择台词集" }).click();
  await page.getByRole("button", { name: "＋ 新建台词集" }).click();
  await page.getByRole("textbox", { name: "新台词集名称" }).press("Enter");
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await page.getByRole("button", { name: "请桂上场" }).click();
  await page.getByRole("button", { name: "请高杉上场" }).click();
  await page.getByRole("button", { name: "关上拉门" }).click();
  await page.getByRole("button", { name: "开始", exact: true }).click();
  await page.getByRole("button", { name: "添加第一句台词", exact: true }).click();
  const editing = page.locator(".reading-line.editing");
  await editing
    .getByRole("textbox", { name: "台词", exact: true })
    .fill("测试人物切换");
  const chips = editing.locator(".speaker-chip:not(.unknown):not(.more)");
  await expect(chips).toHaveCount(catalog.characters.length);
  // A character other than the line's speaker.
  const name = (await chips.evaluateAll((nodes) =>
    nodes
      .filter((node) => node.getAttribute("aria-pressed") === "false")
      .map((node) => node.getAttribute("aria-label")!),
  ))[0];
  await editing.getByRole("button", { name, exact: true }).click();
  await expect(page.locator(".reading-line.editing .speaker-chip:not(.unknown):not(.more)")).toHaveCount(
    catalog.characters.length,
  );
  await expect(page.locator(".reading-line.editing > .avatar")).toHaveAttribute(
    "aria-label",
    `${name}：模型与状态`,
  );
});

test("an explicit picker button switches an open popover without consuming the click", async ({
  page,
}) => {
  await open(page);
  await page.getByRole("button", { name: "角色选择", exact: true }).click();
  const row = page.locator(".reading-line").first();
  await row.evaluate((node) => node.scrollIntoView({ block: "center" }));
  await row.locator(":scope > .avatar").click();
  await expect(page.locator(".people-panel")).toHaveCount(0);
  await expect(page.locator(".avatar-picker")).toBeVisible();
});

test("reader remembers a viewpoint independently of backstage order", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "角色选择", exact: true }).click();
  await page.locator(".people-options").first().getByRole("button", { name: "高杉" }).click();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "← 角色后台", exact: true }).click();
  await expect(page.locator(".cast-chip .name-slip-name")).toHaveText(["桂", "高杉"]);
  await page.reload();
  await page.getByRole("button", { name: "开始", exact: true }).click();
  await expect(page.locator(".mini-avatar").first()).toHaveAttribute("title", "高杉");
});
