import { expect, test, type Locator, type Page } from "./fixtures";
import { furniture, groundAt, places } from "../src/figures";
import { SITE_NAME } from "../src/ui/brand";
import { castKatsuraTakasugi, castMenu } from "./cast";
import { addPair, carryTo, feetOf, meetByHand } from "./backstage-figures";

/**
 * Press a backstage figure's switch button (⇄) until it shows a model of
 * this kind: a figure shows its chibi until switched (backstage.ts).
 */
async function switchTo(figure: Locator, kind: string) {
  await expect(async () => {
    if ((await figure.getAttribute("data-model-kind")) !== kind)
      await figure.locator(".backstage-switch").dispatchEvent("click");
    await expect(figure).toHaveAttribute("data-model-kind", kind, { timeout: 500 });
  }).toPass({ timeout: 20_000 });
}

// These tests read with 桂 and 高杉 in the cast.
test.beforeEach(({ page }) => castKatsuraTakasugi(page));

test("home shows the cast; go opens the reader in text mode; back and brand return home", async ({
  page,
}) => {
  await page.goto("/");
  // The brand remains accessible to screen readers.
  await expect(page.locator("#nav")).toBeHidden();
  await expect(page.getByRole("heading", { name: SITE_NAME, exact: true })).toBeVisible();
  const chips = page.locator(".cast-chip");
  await expect(chips.first()).toHaveText("桂小太郎");
  await expect(chips.first()).not.toContainText("主视角");
  await expect(page.getByRole("button", { name: "选择台词集" })).toHaveText("原作台词");
  await expect(page.getByRole("button", { name: "阅读", exact: true })).toHaveCount(0);

  await page.getByRole("button", { name: "开始", exact: true }).click();
  await expect(page).toHaveURL(/#\/read$/);
  await expect(page.locator(".reading-line").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "文字模式" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  await page.goBack();
  await expect(page.locator(".home")).toBeVisible();
  await page.goForward();
  await expect(page.locator(".reading-line").first()).toBeVisible();

  await page.getByRole("button", { name: "演绎模式" }).click();
  await page.getByRole("button", { name: "← 角色后台", exact: true }).click();
  await expect(page).not.toHaveURL(/#/);
  await expect(page.locator(".home")).toBeVisible();
  await page.getByRole("button", { name: "开始", exact: true }).click();
  await expect(page.getByRole("button", { name: "文字模式" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.locator("#nav .brand").click();
  await expect(page.locator(".home")).toBeVisible();
});

test("the scene fills the window: the wide board, then the portrait board on a phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 840 });
  await page.goto("/");
  const drawing = page.locator(".home-scenery svg");
  await expect(drawing).toHaveAttribute("viewBox", "0 0 1440 840");
  const scene = page.locator(".home-scene");
  expect(await scene.boundingBox()).toMatchObject({ y: 0, height: 840 });
  async function checkCurtain() {
    const curtain = (await page.locator(".home-curtain").boundingBox())!;
    const names = (await page.locator(".cast-chip .name-slip-name").all()).slice(0, 2);
    const first = (await names[0]!.boundingBox())!;
    const second = (await names[1]!.boundingBox())!;
    const picker = (await page.locator(".collection-picker").boundingBox())!;
    const start = (await page.locator(".start").boundingBox())!;
    // The slips hang side by side.
    expect(second.x).toBeGreaterThan(first.x + first.width);
    expect(second.y + second.height).toBeLessThan(curtain.y + curtain.height);
    expect(first.x).toBeLessThan(curtain.x + curtain.width / 2);
    expect(picker.x).toBeGreaterThan(curtain.x + curtain.width / 2);
    expect(start.y).toBeGreaterThan(picker.y + picker.height);
  }
  await checkCurtain();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(drawing).toHaveAttribute("viewBox", "0 0 650 1040");
  await checkCurtain();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  // The drawing is kept across redraws.
  await page.evaluate(() => ((document.querySelector(".home-scenery") as any).marked = true));
  await castMenu(page, "让高杉晋助下场");
  expect(await page.evaluate(() => (document.querySelector(".home-scenery") as any).marked)).toBe(true);
});

test("the curtain's controls stay clear of each other on phones", async ({ page }) => {
  for (const [width, height] of [[390, 844], [320, 568], [844, 390]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    const box = async (selector: string) => (await page.locator(selector).first().boundingBox())!;
    const word = await box(".start-word");
    const left = await box(".start-stroke-left");
    const right = await box(".start-stroke:not(.start-stroke-left)");
    expect(left.x + left.width).toBeLessThan(word.x + 4);
    expect(right.x).toBeGreaterThan(word.x + word.width - 6);
    expect(await page.locator(".collection-name").evaluate(name => name.scrollWidth <= name.clientWidth)).toBe(true);
    const utility = await box(".home-utility");
    const title = await box(".home-title");
    if (width < height) expect(title.y).toBeGreaterThan(utility.y + utility.height);
  }
});

test("a reload keeps the reader open", async ({ page }) => {
  await page.goto("/#/read");
  await expect(page.locator(".reading-line").first()).toBeVisible();
  await page.reload();
  await expect(page.locator(".reading-line").first()).toBeVisible();
});

test("go is disabled with an empty cast", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    const key = "whosayswhat.reader.v2";
    const data = JSON.parse(localStorage.getItem(key)!);
    data.settings.main = null;
    data.settings.cast = [];
    localStorage.setItem(key, JSON.stringify(data));
  });
  await page.reload();
  await expect(page.getByText("还没有人上场")).toBeVisible();
  await expect(page.getByRole("button", { name: "开始", exact: true })).toBeDisabled();
});

test("the first visit starts with an empty cast; the strip and the list edit the cast", async ({
  page,
}) => {
  // A first visit: no saved data.
  await page.evaluate(() => localStorage.clear());
  await page.goto("/");
  const chips = page.locator(".cast-chip");
  await expect(page.getByText("还没有人上场")).toBeVisible();
  await expect(page.getByRole("button", { name: "开始", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "选择台词集" })).toHaveText("原作台词");
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await page.getByRole("button", { name: "请桂小太郎上场" }).click();
  await page.getByRole("button", { name: "请高杉晋助上场" }).click();
  await expect(chips).toHaveText([/桂/, /高杉/]);
  await expect(chips.first()).not.toContainText("主视角");

  await expect(page.locator(".roster-row").getByRole("button", { name: "让桂小太郎下场" })).toHaveCount(1);
  await castMenu(page, "让高杉晋助下场");
  await expect(chips).toHaveText([/桂/]);
  await expect(chips.first()).not.toContainText("主视角");

  await page.reload();
  await expect(chips).toHaveText([/桂/]);

  await page.getByRole("button", { name: "开始", exact: true }).click();
  await expect(page.locator(".mini-avatar")).toHaveText(["桂"]);
});

test("the picker lists unrelated collections and initializes an editable cast once", async ({
  page,
}) => {
  await addPair(page);
  await page.goto("/");
  await page.evaluate(() => {
    const key = "whosayswhat.reader.v2";
    const data = JSON.parse(localStorage.getItem(key)!);
    const line = (id: string, speaker: string) => ({
      id,
      kind: "dialogue",
      speakerIds: [speaker],
      ja: id,
      zh: "",
      source: "custom",
    });
    data.userLines.push(
      line("U_1", "ch_green"),
      line("U_2", "gintama:katsura"),
      line("U_3", "ch_white"),
    );
    const collection = (id: string, name: string, lines: string[]) => ({
      id,
      type: "user",
      name,
      lines,
      notes: {},
      display: { ja: true, zh: true, note: false },
    });
    data.collections.push(
      collection("c_green", "青禾日记", ["U_1", "U_2"]),
      collection("c_white", "白露集", ["U_3"]),
    );

    localStorage.setItem(key, JSON.stringify(data));
  });
  await page.reload();
  const chips = page.locator(".cast-chip");
  const picker = page.getByRole("button", { name: "选择台词集" });
  const menu = page.locator(".collection-menu");

  await picker.click();
  await expect(menu.locator(".menu-item")).toHaveText([
    /原作台词/,
    /青禾日记/,
    /白露集/,
    "＋ 新建台词集",
  ]);
  await expect(menu.locator(".collection-delete")).toHaveCount(2);
  await menu.getByRole("button", { name: "删除台词集「白露集」" }).click();
  const dialog = page.getByRole("dialog", { name: "删除台词集" });
  await expect(dialog).toContainText("白露集");
  await expect(picker).toHaveText("原作台词");
  await dialog.getByRole("button", { name: "删除台词集", exact: true }).click();
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await picker.click();
  await expect(menu.locator(".collection-delete")).toHaveCount(2);
  await menu.locator(".menu-item").filter({ hasText: "青禾日记" }).click();
  await expect(picker).toHaveText("青禾日记");
  await expect(chips).toHaveText(["青禾", "桂小太郎"]);
  await castMenu(page, "让青禾下场");
  await page.reload();
  await expect(chips).toHaveText(["桂小太郎"]);
  await picker.click();
  await menu.getByRole("button", { name: /原作台词/ }).click();
  await expect(chips).toHaveCount(0);

  // The reader shows the collection's title without a dropdown.
  await picker.click();
  await menu.locator(".menu-item").filter({ hasText: "青禾日记" }).click();
  await page.getByRole("button", { name: "开始", exact: true }).click();
  await expect(
    page.getByRole("textbox", { name: "台词集名称", exact: true }),
  ).toHaveValue("青禾日记");
  await expect(page.locator(".reader-header .collection-menu")).toHaveCount(0);

  await page.getByRole("button", { name: "← 角色后台", exact: true }).click();
  await picker.click();
  await menu.getByRole("button", { name: "＋ 新建台词集" }).click();
  const field = page.getByRole("textbox", { name: "新台词集名称" });
  await expect(field).toBeFocused();
  await field.fill("周末重看");
  await field.blur(); // "click somewhere else"
  await expect(picker).toHaveText("周末重看");
  // Escape creates nothing.
  await picker.click();
  await menu.getByRole("button", { name: "＋ 新建台词集" }).click();
  await field.press("Escape");
  await expect(picker).toHaveText("周末重看");
});

test("import and export all sit beside the curtain, not in the reader", async ({
  page,
}) => {
  await page.goto("/");
  const utility = page.locator(".home-utility");
  await expect(utility).not.toContainText("我的台词集 · 保存在这个浏览器里");
  await expect(utility.getByRole("button", { name: "台下台词语言" })).toBeVisible();
  await expect(utility.getByRole("button", { name: "导入", exact: true })).toBeVisible();
  const pending = page.waitForEvent("download");
  await utility.getByRole("button", { name: "导出全部", exact: true }).click();
  expect((await pending).suggestedFilename()).toBe("whosayswhat-backup.json");

  await page.getByRole("button", { name: "开始", exact: true }).click();
  await expect(page.locator(".reading-line").first()).toBeVisible();
  // The reader has no 「我的台词集」 link and no backup controls.
  await expect(page.locator("#nav")).not.toContainText("我的台词集");
  await expect(page.getByRole("button", { name: "导出全部", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "导入", exact: true })).toHaveCount(0);
});

test("backstage Aa keeps one language on and saves it separately from reader settings", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/");
  const display = page.getByRole("button", { name: "台下台词语言" });
  await display.click();
  const panel = page.getByRole("dialog", { name: "台下台词语言" });
  await expect(panel.getByRole("switch")).toHaveCount(2);
  const ja = page.getByRole("switch", { name: "原文", exact: true });
  const zh = page.getByRole("switch", { name: "翻译", exact: true });
  await ja.click();
  await expect(display).toHaveAttribute("aria-expanded", "true");
  await zh.click();
  await expect(zh).toBeChecked();
  await expect(page.locator("#toast")).toContainText("至少显示一种语言");
  await page.keyboard.press("Escape");
  await expect(display).toBeFocused();
  await page.reload();
  await display.click();
  await expect(ja).not.toBeChecked();
  await expect(zh).toBeChecked();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "开始", exact: true }).click();
  await page.getByRole("button", { name: "显示设置" }).click();
  await expect(ja).toBeChecked();
  await expect(zh).toBeChecked();
  await expect(page.getByRole("switch", { name: "备注" })).toBeVisible();
});

test("backstage Aa changes the editable fields without losing the other language", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await page.getByRole("button", { name: "打开桂小太郎的角色卡" }).click();
  const add = page.getByRole("button", { name: "加一句台下台词" });
  const ja = page.getByRole("textbox", { name: "日文台词" });
  const zh = page.getByRole("textbox", { name: "中文翻译" });
  await add.click();
  await ja.fill("日文");
  await zh.fill("中文");
  const display = page.getByRole("button", { name: "台下台词语言" });
  await display.click();
  await page.getByRole("switch", { name: "原文" }).click();
  await expect(ja).toHaveCount(0);
  await expect(zh).toHaveValue("中文");
  await page.keyboard.press("Escape");
  await add.click();
  await expect(zh.last()).toBeFocused();
  await zh.last().fill("只有中文");
  await display.click();
  await page.getByRole("switch", { name: "原文" }).click();
  await page.getByRole("switch", { name: "翻译" }).click();
  await expect(ja).toHaveValue("日文");
  await expect(zh).toHaveValue("只有中文");
  await page.getByRole("switch", { name: "翻译" }).click();
  await expect(zh.first()).toHaveValue("中文");
});

test("the sliding door: hover previews, a click pins, Escape shuts; the card spans the window", async ({
  page,
}) => {
  await addPair(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  const pull = page.getByRole("button", { name: "人物栏", exact: true });
  const door = page.locator(".sliding-door");
  const list = page.getByRole("region", { name: "角色" });
  const sign = page.getByRole("button", { name: "＋ 新角色" });
  await expect(list).toBeHidden();
  await expect(pull).toHaveAttribute("aria-expanded", "false");
  // Hover previews; leaving the door dismisses the preview.
  await pull.hover();
  await expect(list).toBeVisible();
  await expect(sign).toBeHidden();
  await page.mouse.move(300, 700);
  await expect(list).toBeHidden();
  await expect(sign).toBeVisible();
  // A click pins it until × or Escape.
  await pull.click();
  await expect(pull).toHaveAttribute("aria-expanded", "true");
  await page.mouse.move(300, 700);
  await expect(list).toBeVisible();
  await list.getByRole("button", { name: "打开桂小太郎的角色卡" }).focus();
  await page.keyboard.press("Escape");
  await expect(list).toBeHidden();
  await expect(pull).toBeFocused();

  // The roster footer creates a character with the sign's dialog.
  await pull.click();
  await page.locator(".roster-actions").getByRole("button", { name: "新角色" }).click();
  await expect(page.getByRole("dialog", { name: "创造角色" })).toBeVisible();
  await page.keyboard.press("Escape");

  // The card: from the top of the window to the bottom, the handle on its
  // rails; 上场 keeps it open; ← goes back to the roster at its row.
  await list.getByRole("button", { name: "打开青禾的角色卡" }).click();
  const card = page.getByRole("dialog", { name: "青禾 的角色卡" });
  expect(await card.boundingBox()).toMatchObject({ y: 0, height: 800 });
  const handle = (await pull.boundingBox())!;
  expect(handle.y).toBeGreaterThan(16);
  expect(handle.y + handle.height).toBeLessThan(800 * 0.65);
  await card.getByRole("button", { name: "请青禾上场" }).click();
  await expect(card.getByRole("button", { name: "让青禾下场" })).toBeVisible();
  await card.getByRole("button", { name: "返回人物栏" }).click();
  await expect(page.locator(".roster-row.highlight")).toContainText("青禾");
  await page.getByRole("button", { name: "关上拉门" }).click();
  await expect(list).toBeHidden();
  await expect(sign).toBeVisible();
});

test("the roster opens a character card: colour, default model, hide and show again", async ({
  page,
}) => {
  await page.goto("/");
  const saved = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem("whosayswhat.reader.v2")!));
  const panel = page.getByRole("region", { name: "角色" });
  // Closed, previewed on hover.
  await expect(panel).toBeHidden();
  await page.getByRole("button", { name: "人物栏", exact: true }).hover();
  await expect(panel).toBeVisible();
  await expect(panel.locator(".roster-row").filter({ hasText: "桂" })).not.toContainText(
    "主视角",
  );
  await panel.getByRole("button", { name: "打开桂小太郎的角色卡" }).click();

  const card = page.getByRole("dialog", { name: "桂小太郎 的角色卡" });
  await expect(card).toContainText("内置角色 · 改动只保存在这个浏览器");
  // A built-in's name is read-only.
  await expect(card.getByRole("textbox", { name: "名字" })).toHaveCount(0);
  await card.getByRole("button", { name: "颜色 #e06a8c" }).click();
  expect((await saved()).builtinOverrides).toContainEqual(
    expect.objectContaining({ id: "gintama:katsura", color: "#e06a8c" }),
  );
  // The site portrait is 桂's default; one click makes the chibi the default.
  const chibi = card.getByRole("button", { name: "Q版（Q版）" });
  await expect(chibi).toHaveAttribute("aria-pressed", "false");
  await chibi.click();
  await expect(chibi).toHaveAttribute("aria-pressed", "true");
  expect((await saved()).builtinOverrides).toContainEqual(
    expect.objectContaining({ id: "gintama:katsura", defaultModelId: "chibi" }),
  );
  await card.locator(".card-model-tile").nth(1).click();
  await expect(chibi).toHaveAttribute("aria-pressed", "false");

  // Hiding takes 桂 off the cast; 「已隐藏 1」 shows him again, outside it.
  await card.getByRole("button", { name: "隐藏桂小太郎" }).click();
  await expect(card).toHaveCount(0);
  await expect(page.locator(".cast-chip")).toHaveText([/高杉/]);
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await page.getByRole("button", { name: "已隐藏 1" }).click();
  await page.getByRole("button", { name: "显示桂小太郎" }).click();
  await expect(panel.getByRole("button", { name: "打开桂小太郎的角色卡" })).toBeVisible();
  await expect(page.getByRole("button", { name: "已隐藏 1" })).toHaveCount(0);
  await expect(page.locator(".cast-chip")).toHaveText([/高杉/]);
});

test("a user character's card edits its name; a blank name is refused", async ({
  page,
}) => {
  await page.goto("/");
  await page.evaluate(() => {
    const key = "whosayswhat.reader.v2";
    const data = JSON.parse(localStorage.getItem(key)!);
    data.userCharacters.push({
      id: "ch_a",
      origin: "user",
      name: "阿星",
      aliases: [],
      color: "#5d9b4a",
      defaultModelId: "chibi",
      createdAt: "2026-12-21T00:00:00Z",
      updatedAt: "2026-12-21T00:00:00Z",
    });
    localStorage.setItem(key, JSON.stringify(data));
  });
  await page.reload();
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await page.getByRole("button", { name: "打开阿星的角色卡" }).click();
  const card = page.getByRole("dialog", { name: "阿星 的角色卡" });
  await expect(card).toContainText("你创造的角色 · 保存在这个浏览器");
  await expect(card.getByRole("button", { name: /^隐藏/ })).toHaveCount(0);
  const name = card.getByRole("textbox", { name: "名字" });
  await name.fill("星星");
  await name.press("Enter");
  await expect(page.getByRole("dialog", { name: "星星 的角色卡" })).toBeVisible();
  await page.getByRole("textbox", { name: "名字" }).fill(" ");
  await page.getByRole("textbox", { name: "名字" }).press("Enter");
  await expect(page.getByRole("textbox", { name: "名字" })).toHaveValue("星星");
  // Esc closes the card.
  await page.getByRole("textbox", { name: "名字" }).press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("a model added on the card becomes the default; deleting it falls back", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await page.getByRole("button", { name: "打开桂小太郎的角色卡" }).click();
  const card = page.getByRole("dialog", { name: "桂小太郎 的角色卡" });
  await card.getByRole("button", { name: "添加模型" }).click();
  await page
    .getByLabel("模型文件", { exact: true })
    .setInputFiles("untitled-pixi-live2d-engine/pngtuber/tests/fixtures/layered-package.zip");
  await page.getByRole("button", { name: "导入并使用", exact: true }).click();
  const added = page.getByRole("button", { name: /^layered-package（/ });
  await expect(added).toHaveAttribute("aria-pressed", "true");
  // Site models cannot be deleted; the added one can, after a confirmation.
  await page.getByRole("button", { name: "删除模型 layered-package" }).click();
  await page.locator(".modal").getByRole("button", { name: "删除模型" }).click();
  await expect(added).toHaveCount(0);
  await expect(page.locator(".card-model-tile[aria-pressed='true']")).toHaveCount(1);
  await expect(page.locator(".card-model-tile").nth(1)).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.locator(".card-model-delete")).toHaveCount(0);
});

test("the card's 台下台词 edit inline; 出现在 lists where the character speaks", async ({
  page,
}) => {
  await page.goto("/");
  // A copy in 桂's off-stage list, and a collection 桂 speaks in.
  await page.evaluate(() => {
    const key = "whosayswhat.reader.v2";
    const data = JSON.parse(localStorage.getItem(key)!);
    data.userLines.push(
      { id: "U_p", kind: "dialogue", speakerIds: ["gintama:katsura"], ja: "攘夷だ", zh: "", source: "anime", copiedFrom: "x" },
      { id: "U_c", kind: "dialogue", speakerIds: ["gintama:katsura"], ja: "ヅラじゃない", zh: "", source: "custom" },
    );
    data.collections.find(
      (c: { type: string; owner?: string }) => c.type === "pool" && c.owner === "gintama:katsura",
    ).lines = ["U_p"];
    data.collections.push({
      id: "c_k",
      type: "user",
      name: "桂语录",
      lines: ["U_c"],
      notes: {},
      display: { ja: true, zh: true, note: true },
    });
    localStorage.setItem(key, JSON.stringify(data));
  });
  await page.reload();
  const pool = () =>
    page.evaluate(() => {
      const data = JSON.parse(localStorage.getItem("whosayswhat.reader.v2")!);
      const pool = data.collections.find(
        (c: { type: string; owner?: string }) => c.type === "pool" && c.owner === "gintama:katsura",
      );
      return pool.lines.map((id: string) =>
        data.userLines.find((l: { id: string }) => l.id === id),
      );
    });
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await page.getByRole("button", { name: "打开桂小太郎的角色卡" }).click();
  const card = page.getByRole("dialog", { name: "桂小太郎 的角色卡" });
  // 出现在: read-only labels.
  await expect(card.locator(".card-appears-label")).toHaveText(["原作台词", "桂语录"]);

  const lines = card.locator(".card-line");
  await expect(lines).toHaveCount(1);
  await lines.first().getByRole("textbox", { name: "中文翻译" }).fill("是攘夷");
  expect((await pool())[0]).toMatchObject({ ja: "攘夷だ", zh: "是攘夷" });
  // Enter inserts the next line, said by 桂, 「原创」.
  await lines.first().getByRole("textbox", { name: "中文翻译" }).press("Enter");
  await expect(lines).toHaveCount(2);
  const second = lines.nth(1).getByRole("textbox", { name: "日文台词" });
  await expect(second).toBeFocused();
  await second.fill("逃げの小太郎");
  expect((await pool())[1]).toMatchObject({
    ja: "逃げの小太郎",
    speakerIds: ["gintama:katsura"],
    source: "custom",
  });
  // ＋ adds a line at the end; left empty, it goes when focus leaves.
  await card.getByRole("button", { name: "加一句台下台词" }).click();
  await expect(lines).toHaveCount(3);
  await card.locator(".card-origin").click();
  await expect(lines).toHaveCount(2);
  // ✕ deletes a line.
  await lines.first().getByRole("button", { name: "删除这句" }).click();
  await expect(lines).toHaveCount(1);
  expect((await pool()).map((l: { ja: string }) => l.ja)).toEqual(["逃げの小太郎"]);
});

test("「＋ 新角色」 needs a name, preselects a colour and opens the new card", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "＋ 新角色" }).click();
  const dialog = page.getByRole("dialog", { name: "创造角色" });
  await expect(dialog).toContainText("长袍颜色");
  const name = dialog.getByRole("textbox");
  await expect(name).toBeFocused();
  const create = dialog.getByRole("button", { name: "放进后台" });
  await expect(create).toBeDisabled();
  await expect(dialog.locator(".card-swatch[aria-pressed='true']")).toHaveCount(1);
  await dialog.getByRole("button", { name: "颜色 #d94932" }).click();
  await expect(
    dialog.getByRole("button", { name: "颜色 #d94932" }),
  ).toHaveAttribute("aria-pressed", "true");
  await name.fill("  ");
  await expect(create).toBeDisabled();
  await name.fill("小樱");
  await name.press("Enter");
  const card = page.getByRole("dialog", { name: "小樱 的角色卡" });
  await expect(card).toBeVisible();
  await expect(card.getByRole("textbox", { name: "名字" })).toHaveValue("小樱");
  await expect(
    card.getByRole("button", { name: "颜色 #d94932" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(card.locator(".card-lines-empty")).toBeVisible();
  // Outside the cast.
  await expect(page.locator(".cast-chip")).toHaveText([/桂/, /高杉/]);
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("whosayswhat.reader.v2")!),
  );
  expect(saved.userCharacters).toMatchObject([
    { name: "小樱", color: "#d94932", defaultModelId: "chibi", chibi: { base: "stick" } },
  ]);
});

test("deleting a user character shows what it affects; its lines can go to another character", async ({
  page,
}) => {
  await page.goto("/");
  await page.evaluate(() => {
    const key = "whosayswhat.reader.v2";
    const data = JSON.parse(localStorage.getItem(key)!);
    data.userCharacters.push({
      id: "ch_a",
      origin: "user",
      name: "阿星",
      aliases: [],
      color: "#5d9b4a",
      defaultModelId: "chibi",
      createdAt: "2026-12-21T00:00:00Z",
      updatedAt: "2026-12-21T00:00:00Z",
    });
    data.userLines.push(
      { id: "U_1", kind: "dialogue", speakerIds: ["ch_a"], ja: "一", zh: "", source: "custom" },
      { id: "U_2", kind: "dialogue", speakerIds: ["ch_a"], ja: "二", zh: "", source: "custom" },
    );
    data.collections.push({
      id: "c_a",
      type: "user",
      name: "阿星语录",
      lines: ["U_1", "U_2"],
      notes: {},
      display: { ja: true, zh: true, note: true },
    });
    data.groups.push({ id: "group_1", memberIds: ["ch_a", "gintama:katsura"], defaultModelId: "chibi" });
    data.settings.cast.push("ch_a");
    localStorage.setItem(key, JSON.stringify(data));
  });
  await page.reload();
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await page.getByRole("button", { name: "打开阿星的角色卡" }).click();
  await page.getByRole("button", { name: "删除阿星" }).click();
  const confirm = page.getByRole("dialog", { name: "删除角色" });
  await expect(confirm).toContainText("0 个模型 · 0 句台下台词");
  // Its groups by their names (「阿星x桂」), then where it speaks.
  await expect(confirm.locator(".delete-list li")).toHaveText(["阿星 x 桂小太郎", "阿星语录 · 2 句"]);
  await expect(confirm.getByRole("radio", { name: "不指定说话人" })).toBeChecked();
  // Choosing someone selects 「改给」.
  await confirm.getByRole("combobox", { name: "改给谁" }).selectOption({ label: "高杉晋助" });
  await expect(confirm.getByRole("radio", { name: /^改给/ })).toBeChecked();
  await confirm.getByRole("button", { name: "删除角色" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("#toast")).toContainText("已删除阿星");
  await expect(page.locator(".cast-chip")).toHaveText([/桂/, /高杉/]);
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("whosayswhat.reader.v2")!),
  );
  expect(saved.userCharacters).toEqual([]);
  expect(saved.groups).toEqual([]);
  expect(
    saved.collections.some((c: { owner?: string }) => c.owner === "ch_a"),
  ).toBe(false);
  expect(
    saved.userLines.map((l: { speakerIds: string[] }) => l.speakerIds),
  ).toEqual([["gintama:takasugi"], ["gintama:takasugi"]]);
});

test("deleting a user character deletes the models it owns", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "＋ 新角色" }).click();
  await page.getByRole("dialog", { name: "创造角色" }).getByRole("textbox").fill("小樱");
  await page.getByRole("button", { name: "放进后台" }).click();
  const card = page.getByRole("dialog", { name: "小樱 的角色卡" });
  await card.getByRole("button", { name: "添加模型" }).click();
  await page
    .getByLabel("模型文件", { exact: true })
    .setInputFiles("untitled-pixi-live2d-engine/pngtuber/tests/fixtures/layered-package.zip");
  await page.getByRole("button", { name: "导入并使用", exact: true }).click();
  await expect(page.getByRole("button", { name: /^layered-package（/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const stored = () =>
    page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          const open = indexedDB.open("whosayswhat.avatar", 1);
          open.onsuccess = () => {
            const count = open.result
              .transaction("models")
              .objectStore("models")
              .count();
            count.onsuccess = () => {
              resolve(count.result);
              open.result.close();
            };
          };
        }),
    );
  expect(await stored()).toBe(1);
  await page.getByRole("button", { name: "删除小樱" }).click();
  const confirm = page.getByRole("dialog", { name: "删除角色" });
  await expect(confirm).toContainText("1 个模型 · 0 句台下台词");
  // Nothing else to decide when it speaks nowhere.
  await expect(confirm.getByRole("radio")).toHaveCount(0);
  await confirm.getByRole("button", { name: "删除角色" }).click();
  await expect(page.locator("#toast")).toContainText("已删除小樱");
  expect(await stored()).toBe(0);
});

test("the card's Q版 tile shows the chibi in the character's colour", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "＋ 新角色" }).click();
  await page.getByRole("dialog", { name: "创造角色" }).getByRole("textbox").fill("小樱");
  await page.getByRole("button", { name: "放进后台" }).click();
  const tile = page.getByRole("button", { name: "Q版（Q版）" });
  await expect(tile).toHaveAttribute("aria-pressed", "true");
  const face = tile.locator(".avatar-thumbnail");
  await expect(face.locator("img")).toHaveCount(1);
  const before = await face.getAttribute("data-model-id");
  // A new colour is a new picture.
  await page.getByRole("button", { name: "颜色 #5d9b4a" }).click();
  await expect(face).not.toHaveAttribute("data-model-id", before!);
  await expect(face.locator("img")).toHaveCount(1);
});

test("the card's model tiles set the default, with no backstage check marks; 上场 / 下场 changes the cast", async ({
  page,
}) => {
  await addPair(page);
  await page.goto("/");
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await page.getByRole("button", { name: "打开青禾的角色卡" }).click();
  const card = page.getByRole("dialog", { name: "青禾 的角色卡" });
  // A figure changes its model with the switch button on its tag instead.
  await expect(card.locator(".card-model-check")).toHaveCount(0);
  await expect(card.getByRole("button", { name: /在后台出现/ })).toHaveCount(0);
  await expect(
    card.getByRole("button", { name: "Q版（Q版）" }),
  ).toHaveAttribute("aria-pressed", "true");

  await card.getByRole("button", { name: "请青禾上场" }).click();
  await expect(page.locator(".cast-chip")).toHaveText([/桂/, /高杉/, /青禾/]);
  await card.getByRole("button", { name: "让青禾下场" }).click();
  await expect(page.locator(".cast-chip")).toHaveText([/桂/, /高杉/]);
});

test("the veranda shows the characters off the cast; 下场 brings one back; 「属性关闭」", async ({
  page,
}) => {
  await page.goto("/");
  // A figure walking off is marked leaving: it no longer counts.
  const figures = page.locator(".backstage-figure:not([data-leaving])");
  const names = () =>
    figures.evaluateAll((items) => items.map((item) => item.dataset.name));
  // Both built-ins are on stage.
  await expect.poll(names).toEqual([]);
  await castMenu(page, "让高杉晋助下场");
  await expect(figures.first()).toHaveAttribute("data-render-state", "ready");
  await expect(figures.first()).toHaveAttribute("data-model-kind", "chibi");
  await expect.poll(names).toEqual(["高杉晋助"]);

  // A user character stays when Gintama characters are hidden.
  await page.getByRole("button", { name: "＋ 新角色" }).click();
  await page.getByRole("dialog", { name: "创造角色" }).getByRole("textbox").fill("小樱");
  await page.getByRole("button", { name: "放进后台" }).click();
  await expect.poll(names).toEqual(["高杉晋助", "小樱"]);
  await page.getByRole("button", { name: "关上拉门" }).click();
  // The switch sits beside 导入 / 导出全部; its label names the state.
  const on = page.locator(".home-utility").getByRole("switch", { name: "属性开启" });
  await expect(on).toHaveAttribute("aria-checked", "true");
  await on.click();
  await expect.poll(names).toEqual(["小樱"]);
  const off = page.getByRole("switch", { name: "属性关闭" });
  await expect(off).toHaveAttribute("aria-checked", "false");
  await expect(page.locator(".roster-actions").getByRole("switch")).toHaveCount(0);
});

test("「属性关闭」 hides the Gintama characters and the original everywhere; 「属性开启」 brings them back", async ({
  page,
}) => {
  await page.goto("/");
  const chips = page.locator(".cast-chip");
  const picker = page.getByRole("button", { name: "选择台词集" });
  const start = page.getByRole("button", { name: "开始", exact: true });
  await expect(chips).toHaveText([/桂/, /高杉/]);
  await expect(picker).toHaveText("原作台词");
  await page.getByRole("switch", { name: "属性开启" }).click();

  // The saved cast (桂, 高杉) and selection (原作) are out of sight.
  await expect(chips).toHaveCount(0);
  await expect(page.getByRole("button", { name: "还没有人上场" })).toBeVisible();
  await expect(picker).toHaveText("选择台词集");
  await expect(start).toBeDisabled();
  await expect(page.locator(".backstage-figure:not([data-leaving])")).toHaveCount(0);
  // The reader's address leads back home while 原作 is hidden.
  await page.goto("/#/read");
  await expect(page.locator(".home")).toBeVisible();
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await expect(page.locator(".roster-row")).toHaveCount(0);

  // One's own character and collection work as usual.
  await page.locator(".roster-actions").getByRole("button", { name: "新角色" }).click();
  await page.getByRole("dialog", { name: "创造角色" }).getByRole("textbox").fill("小樱");
  await page.getByRole("button", { name: "放进后台" }).click();
  await page
    .getByRole("dialog", { name: "小樱 的角色卡" })
    .getByRole("button", { name: "上场" })
    .click();
  await page.getByRole("button", { name: "关上拉门" }).click();
  await expect(chips).toHaveText([/小樱/]);
  await picker.click();
  await expect(page.locator(".collection-menu .menu-item")).toHaveText(["＋ 新建台词集"]);
  await page.getByRole("button", { name: "＋ 新建台词集" }).click();
  await page.getByRole("textbox", { name: "新台词集名称" }).fill("小樱集");
  await page.getByRole("textbox", { name: "新台词集名称" }).press("Enter");
  await expect(picker).toHaveText("小樱集");
  await expect(start).toBeDisabled();
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await page.getByRole("button", { name: "请小樱上场" }).click();
  await page.getByRole("button", { name: "关上拉门" }).click();
  await start.click();
  await expect(page.locator(".reader-header")).toBeVisible();
  // Search looks through the original only: gone while off.
  await expect(page.getByRole("button", { name: "搜索台词" })).toHaveCount(0);

  // The new collection starts with an empty cast.
  await page.getByRole("button", { name: "← 角色后台", exact: true }).click();
  await page.getByRole("switch", { name: "属性关闭" }).click();
  await expect(chips).toHaveText([/小樱/]);
  await picker.click();
  await expect(page.locator(".collection-menu .menu-item").first()).toHaveText(/原作台词/);
});

test("a heavy model switched to is drawn backstage within the budget", async ({
  page,
}) => {
  test.setTimeout(60000);
  // Exercise the runtime fallback for site models without a bundled picture.
  await page.route("**/avatars/catalog.json", async (route) => {
    const response = await route.fetch();
    const catalog = await response.json();
    for (const model of catalog.models)
      if (model.id === "site:katsura:pngtuber") delete model.thumbnail;
    await route.fulfill({ response, json: catalog });
  });
  await page.goto("/");
  await castMenu(page, "让桂小太郎下场");
  // 桂 shows his chibi until his switch button takes him to the PNGTuber.
  const katsura = page.locator('.backstage-figure[data-id="gintama:katsura"]');
  await expect(katsura).toHaveAttribute("data-model-kind", "chibi");
  await switchTo(katsura, "pngtuber");
  // Loading the site's PNGTuber package takes ~10 s alone, more in a full run.
  await expect(katsura).toHaveAttribute("data-render-state", "ready", { timeout: 40000 });
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await page.getByRole("button", { name: "打开桂小太郎的角色卡" }).click();
  const tile = page.getByRole("button", { name: "pngtuber0（PNGTuber）" });
  await expect(tile.locator("img")).toHaveAttribute("src", /^blob:/, { timeout: 10_000 });
});

test("the card shows the bundled PNGTuber thumbnail without downloading the model", async ({ page }) => {
  let downloads = 0;
  page.on("request", (request) => {
    if (request.url().endsWith("/avatars/katsura/inm.pngRemix")) downloads++;
  });
  await page.goto("/");
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  const open = page.getByRole("button", { name: "打开桂小太郎的角色卡" });
  await expect(open).toBeVisible();
  expect(downloads).toBe(0);
  await open.click();
  const tile = page.getByRole("button", { name: "pngtuber0（PNGTuber）" });
  const image = tile.locator("img");
  await expect(image).toHaveAttribute("src", /\/avatars\/katsura\/inm-thumb\.png$/);
  await image.evaluate((img: HTMLImageElement) => img.decode());
  await expect(tile).toHaveAttribute("aria-pressed", "false");
  const url = await image.getAttribute("src");
  await page.getByRole("button", { name: "返回人物栏" }).click();
  await open.click();
  await expect(image).toHaveAttribute("src", url!);
  expect(downloads).toBe(0);
});

test("a model is drawn at import: its thumbnail and framing are there before it is shown", async ({
  page,
}) => {
  await addPair(page);
  const records = () =>
    page.evaluate(
      () =>
        new Promise<{ id: string; framing?: string; thumbnail?: Blob }[]>(
          (resolve) => {
            const open = indexedDB.open("whosayswhat.avatar", 1);
            open.onsuccess = () => {
              const all = open.result
                .transaction("models")
                .objectStore("models")
                .getAll();
              all.onsuccess = () => {
                resolve(all.result);
                open.result.close();
              };
            };
          },
        ),
    );
  await page.goto("/");
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await page.getByRole("button", { name: "打开青禾的角色卡" }).click();
  const card = page.getByRole("dialog", { name: "青禾 的角色卡" });
  await card.getByRole("button", { name: "添加模型" }).click();
  await page
    .getByLabel("模型文件", { exact: true })
    .setInputFiles("untitled-pixi-live2d-engine/pngtuber/tests/fixtures/layered-package.zip");
  await page.getByRole("button", { name: "导入并使用", exact: true }).click();
  const tile = card.getByRole("button", { name: /^layered-package（/ });
  // A picture of the model itself, not the ▧ placeholder.
  await expect(tile.locator("img")).toHaveCount(1);
  const [record] = await records();
  expect(record.thumbnail).toBeTruthy();
  expect(["full", "half"]).toContain(record.framing);

  // A model stored without its picture gets one when the library opens.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const open = indexedDB.open("whosayswhat.avatar", 1);
        open.onsuccess = () => {
          const store = open.result
            .transaction("models", "readwrite")
            .objectStore("models");
          const all = store.getAll();
          all.onsuccess = () => {
            for (const model of all.result) {
              delete model.thumbnail;
              delete model.framing;
              store.put(model);
            }
            store.transaction.oncomplete = () => {
              open.result.close();
              resolve();
            };
          };
        };
      }),
  );
  await page.reload();
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await page.getByRole("button", { name: "打开青禾的角色卡" }).click();
  await expect(
    page.getByRole("button", { name: /^layered-package（/ }).locator("img"),
  ).toHaveCount(1, { timeout: 15000 });
  await expect.poll(async () => (await records())[0].framing).toBeTruthy();
});

const positions = (page: import("@playwright/test").Page) =>
  page
    .locator(".backstage-figure")
    .evaluateAll((items) =>
      items.map((item) => `${item.dataset.x},${item.dataset.y}`),
    );

test("figures move about the veranda; reduced motion keeps them still", async ({
  page,
}) => {
  await page.clock.install();
  await page.goto("/");
  await castMenu(page, "让高杉晋助下场");
  await expect(page.locator(".backstage-figure").first()).toHaveAttribute(
    "data-x",
    /\d/,
  );
  const before = await positions(page);
  // Figures rest most of the time (the behaviour table): let the visit run
  // until one of them walks.
  let moved = false;
  for (let i = 0; i < 40 && !moved; i++) {
    await page.clock.runFor(4000);
    moved = (await positions(page)).join(" ") !== before.join(" ");
  }
  expect(moved).toBe(true);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  // Every figure has stood and reported its place before the snapshot.
  await expect
    .poll(async () =>
      (await positions(page)).every((p) => !p.includes("undefined")),
    )
    .toBe(true);
  const still = await positions(page);
  await page.waitForTimeout(3000);
  expect(await positions(page)).toEqual(still);
});

test("a walking figure steps: its squash and lift change as it goes; reduced motion keeps them at rest", async ({
  page,
}) => {
  test.setTimeout(45000);
  await addPair(page);
  await page.goto("/");
  await castMenu(page, "让高杉晋助下场");
  const figures = page.locator(".backstage-figure");
  await expect(figures.first()).toHaveAttribute("data-squash", /\d/);
  // While some figure walks, its body rises and squashes with each step.
  const seen = { squash: new Set<string>(), lift: new Set<string>() };
  await expect
    .poll(
      async () => {
        for (const item of await figures.evaluateAll((nodes) =>
          nodes.map((n) => ({ ...(n as HTMLElement).dataset })),
        ))
          if (item.activity === "walk") {
            seen.squash.add(item.squash!);
            seen.lift.add(item.lift!);
          }
        return seen.squash.size > 1 && seen.lift.size > 1;
      },
      { timeout: 30000, intervals: [100] },
    )
    .toBe(true);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await expect(figures.first()).toHaveAttribute("data-squash", /\d/);
  await page.waitForTimeout(1000);
  for (const item of await figures.evaluateAll((nodes) =>
    nodes.map((n) => ({ ...(n as HTMLElement).dataset })),
  ))
    expect([item.squash, item.lift]).toEqual(["1.000", "0.0"]);
});

test("a sleeping figure shows a zzz beside its head; awake, none", async ({ page }) => {
  await addPair(page);
  test.setTimeout(90000);
  await page.clock.install();
  await page.goto("/");
  await castMenu(page, "让高杉晋助下场");
  const figures = page.locator(".backstage-figure");
  await expect(figures.first()).toHaveAttribute("data-activity", /\w/);
  const states = () =>
    figures.evaluateAll((nodes) =>
      nodes.map((n) => ({ activity: (n as HTMLElement).dataset.activity, mark: (n as HTMLElement).dataset.mark })),
    );
  // Let the visit run until someone falls asleep.
  let asleep = false;
  for (let i = 0; i < 60 && !asleep; i++) {
    await page.clock.runFor(4000);
    asleep = (await states()).some((s) => s.activity === "sleep" || s.activity === "doze");
  }
  expect(asleep).toBe(true);
  // Asleep: the Zzz; awake, never (a face may show its own symbol).
  for (const { activity, mark } of await states())
    if (activity === "sleep" || activity === "doze") expect(mark).toBe("zzz");
    else expect(mark).not.toBe("zzz");
});

test("figures go to the table on their own, one per place, and stay there a while", async ({ page }) => {
  await addPair(page);
  test.setTimeout(180000);
  await page.clock.install();
  await page.goto("/");
  const figures = page.locator(".backstage-figure");
  await expect(figures.first()).toHaveAttribute("data-activity", /\w/);
  const states = () =>
    figures.evaluateAll((nodes) =>
      nodes.map((n) => ({ ...(n as HTMLElement).dataset })),
    );
  // Let the visit run until someone sits at the table (figures/room.ts places).
  let seated: Record<string, string | undefined> | undefined;
  for (let i = 0; i < 150 && !seated; i++) {
    await page.clock.runFor(4000);
    const now = await states();
    const held = now.map((s) => s.place).filter(Boolean);
    expect(new Set(held).size).toBe(held.length);
    seated = now.find((s) => s.activity === "table");
  }
  expect(seated?.place).toMatch(/^table-(left|right)$/);
  // It stays where the place is.
  const at = `${seated!.x},${seated!.y}`;
  await page.clock.runFor(3000);
  const later = (await states()).find((s) => s.id === seated!.id)!;
  if (later.activity === "table") expect(`${later.x},${later.y}`).toBe(at);
});

test("figures that bump while wandering meet: both stand together, under the heart", async ({ page }) => {
  await addPair(page);
  test.setTimeout(240000);
  // Nobody on stage: every character wanders backstage, so more pairs bump
  // (a wandering bump meets only at MEETING.chance; a miss cools the pair).
  await page.evaluate(() => {
    const key = "whosayswhat.reader.v2";
    const data = JSON.parse(localStorage.getItem(key)!);
    data.settings.main = null;
    data.settings.cast = [];
    localStorage.setItem(key, JSON.stringify(data));
  });
  await page.clock.install();
  await page.goto("/");
  const figures = page.locator(".backstage-figure");
  await expect(figures.first()).toHaveAttribute("data-activity", /\w/);
  // Let the visit run until two figures meet (figures/meeting.ts); no saved groups.
  const meeting = page.locator('.backstage-figure[data-meeting="meeting"]');
  for (let i = 0; i < 300 && (await meeting.count()) < 2; i++) await page.clock.runFor(4000);
  const count = await meeting.count();
  expect(count).toBeGreaterThanOrEqual(2);
  for (const id of await meeting.evaluateAll((nodes) => nodes.map((n) => (n as HTMLElement).dataset.id!)))
    await expect(page.locator(`.backstage-figure[data-id="${id}"]`)).toHaveAttribute("data-activity", "greet");
  // One heart per meeting: none of them form a group.
  await expect(page.locator(".backstage-heart")).toHaveCount(count / 2);
});

test("a figure put down beside another meets it at once, the pointer still on it, and again within the cooldown", async ({
  page,
}) => {
  await addPair(page);
  await page.clock.install();
  // Standing still, so only the drags move them.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const green = page.locator('.backstage-figure[data-id="ch_green"]');
  const white = page.locator('.backstage-figure[data-id="ch_white"]');
  await expect(green).toHaveAttribute("data-render-state", "ready");
  await expect(white).toHaveAttribute("data-render-state", "ready");
  const feet = feetOf;
  const carry = (figure: Locator, to: { x: number; y: number }) => carryTo(page, figure, to);
  // Standing on the canvas: their feet are known.
  for (const figure of [green, white])
    await expect.poll(async () => (await feet(figure)).x).toBeGreaterThan(0);
  // 白露 first, away from 青禾: put down, he stands there, going about his life.
  const width = page.viewportSize()!.width;
  const start = await feet(green);
  const at = await feet(white);
  let x = start.x < width / 2 ? width * 0.7 : width * 0.3;
  // Far enough to be a carry, not a click (whose line would keep him from meeting).
  if (Math.abs(at.x - x) < 40) x += x < width / 2 ? 80 : -80;
  const spot = { x, y: at.y };
  await carry(white, spot);
  await expect.poll(async () => Math.abs((await feet(white)).x - spot.x)).toBeLessThan(5);
  // 青禾 put down right beside him: they meet at once, the pointer still on 青禾.
  const beside = await feet(white);
  await carry(green, { x: beside.x + 20, y: beside.y });
  await expect(green).toHaveAttribute("data-meeting", "meeting");
  await expect(white).toHaveAttribute("data-meeting", "meeting");
  // Two who form no group greet each other.
  await expect(green).toHaveAttribute("data-activity", "greet");
  await expect(white).toHaveAttribute("data-activity", "greet");
  await expect(page.getByRole("button", { name: "让青禾和白露结成小组" })).toBeVisible();
  // Over (5 s); carried off and put down beside him again, well within the
  // cooldown: by hand, they meet again.
  await page.clock.runFor(5_500);
  await expect(green).not.toHaveAttribute("data-meeting", /./);
  await carry(green, { x: beside.x + (beside.x < width / 2 ? 300 : -300), y: beside.y });
  await expect.poll(async () => Math.abs((await feet(green)).x - beside.x)).toBeGreaterThan(200);
  // The scene reports feet every 250 ms. A fast drag can cross 200px
  // while the last reported point is still mid-carry.
  await expect(green).not.toHaveAttribute("data-activity", "carried");
  await carry(green, { x: beside.x + 20, y: beside.y });
  await expect(green).toHaveAttribute("data-meeting", "meeting");
  await expect(white).toHaveAttribute("data-meeting", "meeting");
});

test("a meeting of two who form no group ends after its 5 s: the heart goes, one walks away, the other stands", async ({
  page,
}) => {
  await addPair(page);
  await page.clock.install();
  // Standing still while they are put together; moving again for the end.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const green = page.locator('.backstage-figure[data-id="ch_green"]');
  const white = page.locator('.backstage-figure[data-id="ch_white"]');
  await expect(green).toHaveAttribute("data-render-state", "ready");
  await expect(white).toHaveAttribute("data-render-state", "ready");
  await meetByHand(page, green, white);
  await expect(page.getByRole("button", { name: "让青禾和白露结成小组" })).toBeVisible();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  // Its time runs out: the heart goes with it.
  for (let i = 0; i < 30 && (await green.getAttribute("data-meeting")) !== null; i++)
    await page.clock.runFor(250);
  await expect(green).not.toHaveAttribute("data-meeting", /./);
  await expect(white).not.toHaveAttribute("data-meeting", /./);
  await expect(page.locator(".backstage-heart")).toHaveCount(0);
  // Its activities reported: one walks off, the other stands.
  await page.clock.runFor(300);
  const activities = [await green.getAttribute("data-activity"), await white.getAttribute("data-activity")];
  expect(activities.sort()).toEqual(["idle", "walk"]);
});

test("a figure put down at the table sits there, holding the place (the reaction table)", async ({ page }) => {
  await addPair(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const green = page.locator('.backstage-figure[data-id="ch_green"]');
  await expect(green).toHaveAttribute("data-render-state", "ready");
  await expect.poll(async () => (await feetOf(green)).x).toBeGreaterThan(0);
  // The table's left place, in the scene (figures/room.ts `places`).
  const box = (await page.locator(".home-scene").boundingBox())!;
  const left = places({ width: box.width, height: box.height }).find((p) => p.id === "table-left")!;
  await carryTo(page, green, { x: left.x + 10, y: left.y });
  await expect(green).toHaveAttribute("data-activity", "table");
  await expect(green).toHaveAttribute("data-place", "table-left");
  // Put down away from the table, and away from 白露 (put down beside him
  // it would meet him, BACKSTAGE_BEHAVIOUR §2.11): it simply stands.
  const white = await feetOf(page.locator('.backstage-figure[data-id="ch_white"]'));
  const away = Math.abs(white.x - box.width * 0.3) > box.width * 0.2 ? 0.3 : 0.6;
  await carryTo(page, green, { x: box.width * away, y: (await feetOf(green)).y + 120 });
  await expect(green).toHaveAttribute("data-activity", "idle");
  await expect(green).not.toHaveAttribute("data-place", /./);
});

test("two characters who meet and form no group get a heart; clicking it makes them a group, listed under 小组, and they stand together", async ({
  page,
}) => {
  await addPair(page);
  await page.clock.install();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const green = page.locator('.backstage-figure[data-id="ch_green"]');
  const white = page.locator('.backstage-figure[data-id="ch_white"]');
  await expect(green).toHaveAttribute("data-render-state", "ready");
  await expect(white).toHaveAttribute("data-render-state", "ready");
  // No group yet: the roster lists none.
  await expect(page.locator(".roster-groups")).toHaveCount(0);
  await meetByHand(page, green, white);
  // The heart above them, named in the roster's order.
  const heart = page.getByRole("button", { name: "让青禾和白露结成小组" });
  await expect(heart).toBeVisible();
  // Two who form no group greet each other; the heart's click makes them
  // a group, standing together.
  await expect(green).toHaveAttribute("data-activity", "greet");
  await heart.click();
  await expect(page.locator(".backstage-heart")).toHaveCount(0);
  // Group mode at once, for a fresh 15 s (past the 5 s of two who form no
  // group): the stacked chibi stands in for the two,
  // who are set aside (guide step 10e); no pink bubble.
  const group = page.locator('.backstage-figure[data-id^="group_"]');
  await expect(group).toBeVisible();
  await expect(group).toHaveAttribute("data-model-kind", "chibi");
  await expect(group).toHaveAttribute("data-activity", "together");
  await expect(green).toBeHidden();
  await expect(white).toBeHidden();
  await expect(green).toHaveAttribute("data-meeting", "group");
  await expect(page.locator(".backstage-together")).toHaveCount(0);
  await page.clock.runFor(6_000);
  await expect(group).toBeVisible();
  // Carried away, the group figure ends group mode: the two are back where
  // it is put down, and stand.
  const width = page.viewportSize()!.width;
  const feet = await feetOf(group);
  const to = { x: feet.x > width / 2 ? width * 0.3 : width * 0.7, y: feet.y };
  await carryTo(page, group, to);
  await expect(group).toHaveCount(0);
  await expect(green).toBeVisible();
  await expect(white).toBeVisible();
  await expect(green).not.toHaveAttribute("data-meeting", /./);
  await expect.poll(async () => Math.abs((await feetOf(green)).x - to.x)).toBeLessThan(width * 0.1);
  await expect(green).toHaveAttribute("data-activity", "idle");
  await expect(white).toHaveAttribute("data-activity", "idle");
  // Saved, with its own off-stage list, and listed under 「小组 1」.
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("whosayswhat.reader.v2")!),
  );
  expect(saved.groups).toHaveLength(1);
  expect(saved.groups[0].memberIds).toEqual(["ch_green", "ch_white"]);
  expect(
    saved.collections.filter((c: { owner?: string }) => c.owner === saved.groups[0].id),
  ).toHaveLength(1);
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  const entry = page.getByRole("button", { name: "小组 1" });
  await expect(entry).toHaveAttribute("aria-expanded", "false");
  await entry.click();
  await expect(page.getByRole("button", { name: "小组 1" })).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator(".roster-group")).toHaveText(["青禾x白露"]);
});

test("two characters who are already a group get no heart when they meet; at the group's chance they stand together", async ({
  page,
}) => {
  await addPair(page);
  await page.clock.install();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.evaluate(() => {
    const key = "whosayswhat.reader.v2";
    const data = JSON.parse(localStorage.getItem(key)!);
    data.groups = [
      {
        id: `group_${crypto.randomUUID()}`,
        memberIds: ["ch_green", "ch_white"],
        defaultModelId: "chibi",
      },
    ];
    localStorage.setItem(key, JSON.stringify(data));
  });
  await page.reload();
  const green = page.locator('.backstage-figure[data-id="ch_green"]');
  const white = page.locator('.backstage-figure[data-id="ch_white"]');
  await expect(green).toHaveAttribute("data-render-state", "ready");
  await expect(white).toHaveAttribute("data-render-state", "ready");
  // Every roll low while they meet: the group's chance (MEETING.group) comes up.
  await page.evaluate(() => {
    const saved = window as unknown as { realRandom: () => number };
    saved.realRandom = Math.random;
    Math.random = () => 0.1;
  });
  await meetByHand(page, green, white);
  await page.evaluate(() => {
    Math.random = (window as unknown as { realRandom: () => number }).realRandom;
  });
  await expect(page.getByRole("button", { name: "让青禾和白露结成小组" })).toHaveCount(0);
  await expect(green).toHaveAttribute("data-meeting", "group");
  // Group mode: the group figure stands in for the two (guide step 10e).
  const group = page.locator('.backstage-figure[data-id^="group_"]');
  await expect(group).toBeVisible();
  await expect(green).toBeHidden();
  await expect(white).toBeHidden();
  await expect(green).toHaveAttribute("data-activity", "together");
  await expect(white).toHaveAttribute("data-activity", "together");
  // A group's meeting lasts 15 s: still on past 6 s.
  await page.clock.runFor(6_000);
  await expect(group).toBeVisible();
  // Listed (its off-stage list made when the data loaded).
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await page.getByRole("button", { name: "小组 1" }).click();
  await expect(page.locator(".roster-group")).toHaveText(["青禾x白露"]);
  // Deleted on its card during group mode: the group figure splits back
  // into the two, who stand.
  await page.getByRole("button", { name: "打开青禾x白露的小组卡" }).click();
  await page.getByRole("button", { name: "删除小组青禾x白露" }).click();
  await expect(group).toHaveCount(1);
  await page.getByRole("dialog", { name: "删除小组" }).getByRole("button", { name: "删除小组" }).click();
  await expect(group).toHaveCount(0);
  await expect(green).not.toHaveAttribute("data-activity", "together");
  await expect(white).not.toHaveAttribute("data-activity", "together");
  await expect(green).toHaveAttribute("data-render-state", "ready");
});

test("group mode: the group figure stands in for the two for 15 s, then goes; the two come back beside its spot and one walks away", async ({
  page,
}) => {
  await addPair(page);
  await page.clock.install();
  // Standing still while they are put together; moving again for the end.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.evaluate(() => {
    const key = "whosayswhat.reader.v2";
    const data = JSON.parse(localStorage.getItem(key)!);
    data.groups = [
      {
        id: `group_${crypto.randomUUID()}`,
        memberIds: ["ch_green", "ch_white"],
        defaultModelId: "chibi",
      },
    ];
    localStorage.setItem(key, JSON.stringify(data));
  });
  await page.reload();
  const green = page.locator('.backstage-figure[data-id="ch_green"]');
  const white = page.locator('.backstage-figure[data-id="ch_white"]');
  await expect(green).toHaveAttribute("data-render-state", "ready");
  await expect(white).toHaveAttribute("data-render-state", "ready");
  // Every roll low while they meet: group mode.
  await page.evaluate(() => {
    const saved = window as unknown as { realRandom: () => number };
    saved.realRandom = Math.random;
    Math.random = () => 0.1;
  });
  await meetByHand(page, green, white);
  await page.evaluate(() => {
    Math.random = (window as unknown as { realRandom: () => number }).realRandom;
  });
  const group = page.locator('.backstage-figure[data-id^="group_"]');
  await expect(group).toBeVisible();
  await expect(group).toHaveAttribute("data-name", "青禾x白露");
  await expect(group).toHaveAttribute("data-model-kind", "chibi");
  await expect(group).toHaveAttribute("data-model-id", /^chibi:[a-f0-9]+:group_/);
  await expect(group).toHaveAttribute("data-render-state", "ready");
  await expect(group.locator(".backstage-base")).toBeHidden();
  await expect(group).toHaveAttribute("data-framing", "full");
  // Its tag (shown on hover): the name opens the group's card; a group is
  // never cast.
  await expect(group.locator(".backstage-plate")).toHaveAttribute("aria-label", "打开青禾x白露的小组卡");
  await expect(group.locator(".backstage-cast")).toHaveAttribute("hidden", "");
  const at = await feetOf(group);
  // Its 15 s run out, motion on: it goes; the two are back, side by side
  // where it stood, and one walks off.
  await page.emulateMedia({ reducedMotion: "no-preference" });
  for (let i = 0; i < 80 && (await group.count()) > 0; i++) await page.clock.runFor(250);
  await expect(group).toHaveCount(0);
  await expect(green).toBeVisible();
  await expect(white).toBeVisible();
  for (const member of [green, white])
    expect(Math.abs((await feetOf(member)).x - at.x)).toBeLessThan(160);
  await page.clock.runFor(300);
  const activities = [await green.getAttribute("data-activity"), await white.getAttribute("data-activity")];
  expect(activities.sort()).toEqual(["idle", "walk"]);
});

test("the group figure: a click says one of the group's lines; carried and put back (Escape), it splits where it stood", async ({
  page,
}) => {
  await addPair(page);
  await page.clock.install();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  // A group 青禾x白露 with one line, said by 白露.
  await page.evaluate(() => {
    const key = "whosayswhat.reader.v2";
    const data = JSON.parse(localStorage.getItem(key)!);
    const group = `group_${crypto.randomUUID()}`;
    const line = `U_${crypto.randomUUID()}`;
    data.groups = [{ id: group, memberIds: ["ch_green", "ch_white"], defaultModelId: "chibi" }];
    data.userLines.push({ id: line, kind: "dialogue", speakerIds: ["ch_white"], ja: "ふたりで行こう", zh: "一起去吧", source: "custom" });
    data.collections.push({
      id: `c_${crypto.randomUUID()}`,
      type: "pool",
      owner: group,
      name: "青禾x白露的台下台词",
      lines: [line],
      notes: {},
      display: { ja: true, zh: true, note: true },
    });
    localStorage.setItem(key, JSON.stringify(data));
  });
  await page.reload();
  const green = page.locator('.backstage-figure[data-id="ch_green"]');
  const white = page.locator('.backstage-figure[data-id="ch_white"]');
  await expect(green).toHaveAttribute("data-render-state", "ready");
  await expect(white).toHaveAttribute("data-render-state", "ready");
  // Every roll low from here: group mode, and a click's reaction is a line.
  await page.evaluate(() => {
    Math.random = () => 0.1;
  });
  await meetByHand(page, green, white);
  const group = page.locator('.backstage-figure[data-id^="group_"]');
  await expect(group).toHaveAttribute("data-render-state", "ready");
  await group.locator(".backstage-body").click();
  await expect(group.locator(".backstage-bubble")).toContainText("ふたりで行こう");
  // Carried, then put back with Escape: group mode ends there. (Dropped on
  // the lantern it floats instead: floating.spec.)
  const grab = await group.locator(".backstage-body").evaluate((body) => {
    const r = body.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height * 0.6 };
  });
  await page.mouse.move(grab.x, grab.y);
  await page.mouse.down();
  await page.mouse.move(grab.x + 20, grab.y, { steps: 2 });
  await expect(group).toHaveAttribute("data-carried", "");
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(group).toHaveCount(0);
  await expect(green).toBeVisible();
  await expect(white).toBeVisible();
  await expect(green).toHaveAttribute("data-activity", "idle");
  await expect(white).toHaveAttribute("data-activity", "idle");
});

test("a group's card: opened from 小组, it shows the name and members, keeps its own lines, and 删除小组 asks first, counting them", async ({
  page,
}) => {
  await addPair(page);
  const key = "whosayswhat.reader.v2";
  await page.goto("/");
  await page.evaluate((key) => {
    const data = JSON.parse(localStorage.getItem(key)!);
    data.groups = [
      {
        id: `group_${crypto.randomUUID()}`,
        memberIds: ["ch_green", "ch_white"],
        defaultModelId: "chibi",
      },
    ];
    localStorage.setItem(key, JSON.stringify(data));
  }, key);
  await page.reload();
  const saved = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), key);
  const groupId: string = (await saved()).groups[0].id;
  const card = page.getByRole("dialog", { name: "青禾x白露 的小组卡" });
  const openGroupCard = async () => {
    await page.getByRole("button", { name: "人物栏", exact: true }).click();
    const entry = page.getByRole("button", { name: "小组 1" });
    if ((await entry.getAttribute("aria-expanded")) !== "true") await entry.click();
    await page.getByRole("button", { name: "打开青禾x白露的小组卡" }).click();
    await expect(card).toBeVisible();
  };
  await openGroupCard();
  await expect(card.locator(".card-name")).toHaveText("青禾x白露");
  await expect(card.getByRole("button", { name: "打开青禾的角色卡" })).toBeVisible();
  await expect(card.getByRole("button", { name: "打开白露的角色卡" })).toBeVisible();
  // No colour picker and no models until a combined figure exists.
  await expect(card.locator(".card-colours, .card-models")).toHaveCount(0);
  // Its own lines, written here, each said by one member (its chips): the
  // first by 青禾, the next by 白露, in turns; still there after closing.
  await expect(card.getByText("还没有台下台词")).toBeVisible();
  const said = () =>
    saved().then((data) => {
      const pool = data.collections.find((c: { owner?: string }) => c.owner === groupId);
      return data.userLines
        .filter((line: { id: string }) => pool.lines.includes(line.id))
        .map((line: { ja: string; speakerIds: string[] }) => [line.ja, ...line.speakerIds]);
    });
  const rows = card.locator(".card-line");
  const chip = (row: number, member: string) =>
    rows.nth(row).getByRole("button", { name: member, exact: true });
  await card.getByRole("button", { name: "加一句台下台词" }).click();
  await rows.nth(0).getByRole("textbox", { name: "日文台词" }).fill("一緒だ");
  await expect(chip(0, "青禾")).toHaveAttribute("aria-pressed", "true");
  await expect(chip(0, "白露")).toHaveAttribute("aria-pressed", "false");
  await card.getByRole("button", { name: "加一句台下台词" }).click();
  await rows.nth(1).getByRole("textbox", { name: "日文台词" }).fill("うん");
  await expect(chip(1, "白露")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(said).toEqual([["一緒だ", "ch_green"], ["うん", "ch_white"]]);
  // A chip gives the line to the other member.
  await chip(1, "青禾").click();
  await expect(chip(1, "青禾")).toHaveAttribute("aria-pressed", "true");
  await expect(chip(1, "白露")).toHaveAttribute("aria-pressed", "false");
  await expect.poll(said).toEqual([["一緒だ", "ch_green"], ["うん", "ch_green"]]);
  await page.getByRole("button", { name: "关上拉门" }).click();
  await expect(card).toHaveCount(0);
  await openGroupCard();
  await expect(card.locator(".card-line-ja").nth(0)).toHaveValue("一緒だ");
  await expect(card.locator(".card-line-ja").nth(1)).toHaveValue("うん");
  // A member opens its own card; back in the roster, the group opens again.
  await card.getByRole("button", { name: "打开白露的角色卡" }).click();
  await expect(page.getByRole("dialog", { name: "白露 的角色卡" })).toBeVisible();
  await page.getByRole("button", { name: "返回人物栏" }).click();
  await page.getByRole("button", { name: "打开青禾x白露的小组卡" }).click();
  await expect(card).toBeVisible();
  // 删除小组 asks first, counting only what goes; cancelled, the group stays.
  await card.getByRole("button", { name: "删除小组青禾x白露" }).click();
  const confirm = page.getByRole("dialog", { name: "删除小组" });
  await expect(confirm).toContainText("删除小组「青禾x白露」？");
  await expect(confirm).toContainText("2 句台下台词");
  await confirm.getByRole("button", { name: "关闭" }).click();
  await expect(confirm).toHaveCount(0);
  await expect(card).toBeVisible();
  expect((await saved()).groups).toHaveLength(1);
  // Confirmed: the group, its list and its line go; the members keep their own lists.
  await card.getByRole("button", { name: "删除小组青禾x白露" }).click();
  await confirm.getByRole("button", { name: "删除小组" }).click();
  await expect(card).toHaveCount(0);
  await expect.poll(async () => (await saved()).groups.length).toBe(0);
  const after = await saved();
  expect(after.collections.some((c: { owner?: string }) => c.owner === groupId)).toBe(false);
  expect(after.userLines.some((line: { ja: string }) => ["一緒だ", "うん"].includes(line.ja))).toBe(false);
  for (const member of ["ch_green", "ch_white"])
    expect(
      after.collections.some((c: { type: string; owner?: string }) => c.type === "pool" && c.owner === member),
    ).toBe(true);
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await expect(page.locator(".roster-groups")).toHaveCount(0);
});

test("in a meeting of a group, a member says the group's lines it says, else its own; after the meeting, its own", async ({
  page,
}) => {
  await addPair(page);
  await page.clock.install();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  // A group 青禾x白露 whose list has one line, said by 青禾.
  await page.evaluate(() => {
    const key = "whosayswhat.reader.v2";
    const data = JSON.parse(localStorage.getItem(key)!);
    const group = `group_${crypto.randomUUID()}`;
    const line = `U_${crypto.randomUUID()}`;
    data.groups = [{ id: group, memberIds: ["ch_green", "ch_white"], defaultModelId: "chibi" }];
    data.userLines.push({ id: line, kind: "dialogue", speakerIds: ["ch_green"], ja: "一緒だ", zh: "在一起", source: "custom" });
    data.collections.push({
      id: `c_${crypto.randomUUID()}`,
      type: "pool",
      owner: group,
      name: "青禾x白露的台下台词",
      lines: [line],
      notes: {},
      display: { ja: true, zh: true, note: true },
    });
    localStorage.setItem(key, JSON.stringify(data));
  });
  await page.reload();
  const green = page.locator('.backstage-figure[data-id="ch_green"]');
  const white = page.locator('.backstage-figure[data-id="ch_white"]');
  await expect(green).toHaveAttribute("data-render-state", "ready");
  await expect(white).toHaveAttribute("data-render-state", "ready");
  // Every roll high while they meet: not group mode, so both stay in view
  // (in group mode the group figure would stand in for them).
  await page.evaluate(() => {
    const saved = window as unknown as { realRandom: () => number };
    saved.realRandom = Math.random;
    Math.random = () => 0.9;
  });
  await meetByHand(page, green, white);
  await page.evaluate(() => {
    Math.random = (window as unknown as { realRandom: () => number }).realRandom;
  });
  await expect(green).toHaveAttribute("data-meeting", "meeting");
  await expect(green).toHaveAttribute("data-activity", "together");
  // Every roll low from here: a click's reaction is a line, the first one.
  await page.evaluate(() => {
    Math.random = () => 0.1;
  });
  // (Clicked in place: the two overlap, so a pointer click could land on the other.)
  await green.locator(".backstage-body").dispatchEvent("click");
  await expect(green.locator(".backstage-bubble")).toContainText("一緒だ");
  // 白露 says none of the group's: one of his own.
  await white.locator(".backstage-body").dispatchEvent("click");
  await expect(white.locator(".backstage-bubble")).toBeVisible();
  await expect(white.locator(".backstage-bubble")).not.toContainText("一緒だ");
  // After the meeting (a group's lasts 15 s), 青禾 says his own.
  await page.clock.runFor(16_000);
  await expect(green).not.toHaveAttribute("data-meeting", /./);
  await green.locator(".backstage-body").dispatchEvent("click");
  await expect(green.locator(".backstage-bubble")).toBeVisible();
  await expect(green.locator(".backstage-bubble")).not.toContainText("一緒だ");
});

test("the screen and the table are drawn on an empty veranda, with everyone on stage", async ({
  page,
}) => {
  await page.goto("/");
  // 桂小太郎 and 高杉晋助 are both on stage (beforeEach): nobody is on the veranda.
  await expect(page.locator(".cast-chip")).toHaveCount(2);
  await expect(page.locator(".backstage-figure")).toHaveCount(0);
  const layer = page.locator(".backstage-layer");
  await expect(layer.locator("canvas")).toHaveCount(1);
  await expect(layer).toHaveAttribute("data-furniture", /^screen .*;table /);
  // The table's picture is on the canvas (transparent everywhere else).
  const tablePixels = () =>
    layer.evaluate((host) => {
      const stage = host.querySelector("canvas")!;
      const table = host.dataset.furniture!.split(";").find((p) => p.startsWith("table "))!;
      const [left, top, right, foot] = table.split(" ").slice(1).map(Number);
      const scene = stage.getBoundingClientRect();
      const sx = stage.width / scene.width, sy = stage.height / scene.height;
      const strip = new OffscreenCanvas(100, 20);
      const ctx = strip.getContext("2d")!;
      ctx.drawImage(stage, left! * sx, top! * sy, (right! - left!) * sx, (foot! - top!) * sy, 0, 0, 100, 20);
      const pixels = ctx.getImageData(0, 0, 100, 20).data;
      let opaque = 0;
      for (let i = 3; i < pixels.length; i += 4) if (pixels[i]! > 200) opaque++;
      return opaque;
    });
  await expect.poll(tablePixels).toBeGreaterThan(400);
});

test("the screen and the table are always in the room, in depth order with the figures", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await castMenu(page, "让高杉晋助下场");
  const figures = page.locator(".backstage-figure");
  await expect(figures.first()).toHaveAttribute("data-framing", "full");
  // Only whole bodies, yet both pieces are drawn, each at its foot line.
  const layer = page.locator(".backstage-layer");
  await expect(layer).toHaveAttribute("data-furniture", /^screen .*;table /);
  const pieces = ((await layer.getAttribute("data-furniture")) ?? "").split(";").map((p) => {
    const [kind, left, top, right, foot, depth] = p.split(" ");
    return { kind, left: +left!, top: +top!, right: +right!, foot: +foot!, depth: +depth! };
  });
  const bounds = (await layer.boundingBox())!;
  const { height } = bounds;
  expect(pieces.map((p) => p.kind)).toEqual(["screen", "table"]);
  expect(pieces[0]!.foot).toBeCloseTo((0.628 + 0.27 * 238 / 252) * height, -1);
  for (const piece of pieces) expect(piece.depth).toBe(piece.foot);
  // Figures can stop on either side. Use the actual edge at their x,
  // allowing for rounding in the actor's integer CSS depth.
  await expect
    .poll(async () => (await figures.evaluateAll((n) => n.map((f) => f.dataset.y))).every(Boolean))
    .toBe(true);
  for (const figure of await figures.all()) {
    if ((await figure.getAttribute("data-framing")) !== "full") continue;
    const x = Number(await figure.getAttribute("data-x"));
    const y = Number(await figure.getAttribute("data-y"));
    const depth = Number(await figure.evaluate((n) => (n as HTMLElement).style.zIndex));
    for (const piece of furniture(bounds)) {
      if (x <= piece.left || x >= piece.left + piece.width) continue;
      const edge = groundAt(piece, x);
      expect(Math.abs(y - edge)).toBeGreaterThanOrEqual(4.5);
      if (y < edge) expect(depth).toBeLessThan(Math.round(piece.foot));
      else expect(depth).toBeGreaterThanOrEqual(Math.round(piece.foot));
    }
  }
});

test("a cropped image stands on a marshmallow on the floor and loses it on switching to the chibi", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await castMenu(page, "让高杉晋助下场");
  const actor = page.locator('.backstage-figure[data-id="gintama:takasugi"]');
  await expect(actor).toHaveAttribute("data-render-state", "ready");
  // A wide, off-centre cut that used to put the figure behind the screen.
  const png = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(120, 140);
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#4a6fa5";
    context.fillRect(8, 0, 80, 140);
    return Array.from(
      new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer()),
    );
  });
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await page.getByRole("button", { name: "打开高杉晋助的角色卡" }).click();
  await page.getByRole("button", { name: "添加模型" }).click();
  await page
    .getByLabel("模型文件", { exact: true })
    .setInputFiles({ name: "bust.png", mimeType: "image/png", buffer: Buffer.from(png) });
  await page.getByRole("button", { name: "导入并使用", exact: true }).click();
  await expect(actor).toHaveAttribute("data-model-kind", "image");
  await expect(actor).toHaveAttribute("data-render-state", "ready");
  await expect(actor).toHaveAttribute("data-framing", "full");
  await expect(actor).not.toHaveAttribute("data-piece");

  // Read the rendered floor strip so a detached base or a stale layer fails too.
  const creamPixels = () => actor.evaluate((node) => {
    const stage = document.querySelector<HTMLCanvasElement>(".backstage-layer canvas")!;
    const scene = stage.getBoundingClientRect();
    const box = node.getBoundingClientRect();
    const strip = new OffscreenCanvas(100, 10);
    const ctx = strip.getContext("2d")!;
    const sx = stage.width / scene.width, sy = stage.height / scene.height;
    ctx.drawImage(stage, (box.left - scene.left) * sx, (box.bottom - scene.top - 10) * sy,
      box.width * sx, 10 * sy, 0, 0, 100, 10);
    const pixels = ctx.getImageData(0, 0, 100, 10).data;
    let count = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      // The marshmallow's main fill (#ffe4e1), allowing for canvas rounding.
      if (pixels[i]! > 250 && Math.abs(pixels[i + 1]! - 228) < 4 &&
          Math.abs(pixels[i + 2]! - 225) < 4 && pixels[i + 3]! > 245) count++;
    }
    return count;
  });
  await expect.poll(creamPixels).toBeGreaterThan(100);
  const tile = page.getByRole("button", { name: "bust（图片）" });
  const cloud = tile.locator(".card-model-cloud");
  await expect(cloud).toBeVisible();
  await page.getByRole("button", { name: "关闭底座" }).click();
  await expect(cloud).toHaveCount(0);
  await expect.poll(creamPixels).toBeLessThan(10);
  await expect(actor).toHaveAttribute("data-framing", "full");
  await expect(actor).not.toHaveAttribute("data-piece");
  await expect(tile).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "开启底座" }).press("Enter");
  await expect(cloud).toBeVisible();
  await expect.poll(creamPixels).toBeGreaterThan(100);
  const width = (await actor.boundingBox())!.width;
  await page.setViewportSize({ width: 980, height: 720 });
  await expect.poll(async () => (await actor.boundingBox())!.width).toBeLessThan(width);
  await expect.poll(creamPixels).toBeGreaterThan(100);
  await page.getByRole("button", { name: "关上拉门" }).click();
  await expect(actor).toHaveAttribute("data-model-kind", "chibi");
  await expect(actor).toHaveAttribute("data-render-state", "ready");
  await expect.poll(creamPixels).toBeLessThan(10);
});

test("a site picture uses the floor when switched from the chibi", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const takasugi = page.locator('.backstage-figure[data-id="gintama:takasugi"]');
  await castMenu(page, "让高杉晋助下场");
  await switchTo(takasugi, "image");
  await expect(takasugi).toHaveAttribute("data-framing", "full");
  await expect(takasugi).not.toHaveAttribute("data-piece");
  await expect(takasugi).toHaveAttribute("data-render-state", "ready");
});

test("over the visit a figure keeps its model: only its switch button changes it", async ({
  page,
}) => {
  await addPair(page);
  await page.clock.install();
  await page.goto("/");
  await castMenu(page, "让高杉晋助下场");
  const png = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(80, 120);
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#b55335";
    context.fillRect(20, 10, 40, 80);
    return Array.from(
      new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer()),
    );
  });
  // 青禾 gets a second model, a picture.
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await page.getByRole("button", { name: "打开青禾的角色卡" }).click();
  await page.getByRole("button", { name: "添加模型" }).click();
  await page
    .getByLabel("模型文件", { exact: true })
    .setInputFiles({ name: "pose.png", mimeType: "image/png", buffer: Buffer.from(png) });
  await page.getByRole("button", { name: "导入并使用", exact: true }).click();
  await page.getByRole("button", { name: "关上拉门" }).click();
  const green = page.locator('.backstage-figure[data-id="ch_green"]');
  await expect(green).toHaveAttribute("data-render-state", "ready");
  // His chibi, until switched: never on its own, however long the visit.
  await expect(green).toHaveAttribute("data-model-kind", "chibi");
  const model = () => green.getAttribute("data-model-id");
  const shown = await model();
  for (let i = 0; i < 3; i++) {
    await page.clock.fastForward(100_000);
    await page.clock.runFor(500);
    expect(await model()).toBe(shown);
  }
  await green.locator(".backstage-switch").dispatchEvent("click");
  await expect(green).toHaveAttribute("data-model-kind", "image");
});

test("the tag's switch button changes to the next model; a click on the body never does", async ({
  page,
}) => {
  await addPair(page);
  // Standing still, so the pointer can stay on a figure.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const png = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(80, 120);
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#b55335";
    context.fillRect(20, 10, 40, 80);
    return Array.from(
      new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer()),
    );
  });
  // 青禾 gets a second model, a picture; 白露 has only his chibi.
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await page.getByRole("button", { name: "打开青禾的角色卡" }).click();
  await page.getByRole("button", { name: "添加模型" }).click();
  await page
    .getByLabel("模型文件", { exact: true })
    .setInputFiles({ name: "pose.png", mimeType: "image/png", buffer: Buffer.from(png) });
  await page.getByRole("button", { name: "导入并使用", exact: true }).click();
  await page.getByRole("button", { name: "关上拉门" }).click();

  const green = page.locator('.backstage-figure[data-id="ch_green"]');
  // The card's preview over: his own look, the chibi.
  await expect(green).toHaveAttribute("data-model-kind", "chibi");
  await expect(green).toHaveAttribute("data-render-state", "ready");
  const model = () => green.getAttribute("data-model-id");
  const first = await model();
  const body = green.getByRole("button", { name: "青禾", exact: true });
  const swap = green.getByRole("button", { name: "给青禾换个模型" });
  await expect(swap).toBeHidden();
  // The tag shows on hover or keyboard focus (one rule). Focus here: figures
  // stand where placed at random and may cover each other, a switch changes
  // the figure's size under the pointer, and the page redraws a moment
  // after the card closes, which drops focus (so focus until it holds).
  await expect(async () => {
    await body.focus();
    await expect(swap).toBeVisible({ timeout: 300 });
  }).toPass({ timeout: 10_000 });
  // Its click, whether or not the tag still shows by then.
  const press = () => green.locator(".backstage-switch").dispatchEvent("click");
  await press();
  await expect.poll(model).not.toBe(first);
  // Two models: the next one is the first again.
  await press();
  await expect.poll(model).toBe(first);

  // 白露 has one model: no switch button, even with his tag shown.
  const white = page.locator('.backstage-figure[data-id="ch_white"]');
  const plate = white.getByRole("button", { name: "在角色列表里找到白露" });
  await expect(async () => {
    await white.getByRole("button", { name: "白露", exact: true }).focus();
    await expect(plate).toBeVisible({ timeout: 300 });
  }).toPass({ timeout: 10_000 });
  await expect(white.locator(".backstage-switch")).toBeHidden();

  // A click on the body: whatever the reaction table picks, never another model.
  for (let i = 0; i < 6; i++) {
    await green.locator(".backstage-body").dispatchEvent("click");
    await expect(green).toHaveAttribute("data-reaction", /\S/);
    expect(await green.getAttribute("data-reaction")).not.toContain("switch");
    expect(await model()).toBe(first);
  }
});

test("a model clicked on the card shows on the figure beside it, drawn on top; closing the card brings its own model back", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await castMenu(page, "让高杉晋助下场");
  await castMenu(page, "让桂小太郎下场");
  const katsura = page.locator('.backstage-figure[data-id="gintama:katsura"]');
  await expect(katsura).toHaveAttribute("data-model-kind", "chibi");
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await page.getByRole("button", { name: "打开桂小太郎的角色卡" }).click();
  const card = page.getByRole("dialog", { name: "桂小太郎 的角色卡" });

  // Beside the card, 桂 is drawn on top of every other figure.
  const depth = (figure: Locator) =>
    figure.evaluate((node) => Number((node as HTMLElement).style.zIndex));
  const others = page.locator('.backstage-figure:not([data-id="gintama:katsura"]):not([data-leaving])');
  await expect(others).not.toHaveCount(0);
  await expect.poll(() => depth(katsura)).toBeGreaterThan(10_000);
  for (const other of await others.all())
    expect(await depth(other)).toBeLessThan(await depth(katsura));

  // A tile: the stage default, and shown on the figure while the card is
  // open. His picture is a half body, but beside the card it stands as a
  // whole body, in front, not behind the furniture.
  const picture = card.getByRole("button", { name: "立绘0（图片）" });
  await picture.click();
  await expect(picture).toHaveAttribute("aria-pressed", "true");
  await expect(katsura).toHaveAttribute("data-model-kind", "image");
  await expect(katsura).toHaveAttribute("data-framing", "full");
  await expect(katsura).not.toHaveAttribute("data-piece", /./);
  await expect.poll(() => depth(katsura)).toBeGreaterThan(10_000);
  // Closed: his own look again (the chibi, never switched).
  await page.getByRole("button", { name: "关上拉门" }).click();
  await expect(katsura).toHaveAttribute("data-model-kind", "chibi");

  // Showing the picture again, the switch button goes on from it, and that stays.
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await page.getByRole("button", { name: "打开桂小太郎的角色卡" }).click();
  await picture.click();
  await expect(katsura).toHaveAttribute("data-model-kind", "image");
  await katsura.locator(".backstage-switch").dispatchEvent("click");
  await expect(katsura).toHaveAttribute("data-model-kind", "pngtuber");
  await page.getByRole("button", { name: "关上拉门" }).click();
  await expect(katsura).toHaveAttribute("data-model-kind", "pngtuber");
});

test("hovering a figure shows its nameplate and 上场; the nameplate finds its roster row", async ({
  page,
}) => {
  await addPair(page);
  // Standing still, so the pointer can stay on a figure.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const green = page.locator('.backstage-figure[data-id="ch_green"]');
  await expect(green).toHaveAttribute("data-render-state", "ready");
  const plate = green.getByRole("button", { name: "在角色列表里找到青禾" });
  await expect(plate).toBeHidden();
  await green.getByRole("button", { name: "青禾", exact: true }).hover();
  await expect(plate).toBeVisible();
  await expect(plate).toHaveText("青禾");
  // Moving onto the tag keeps it open.
  await plate.hover();
  await plate.click();
  const row = page.locator(".roster-row.highlight");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("青禾");
  // Closing the roster clears the highlight.
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await expect(page.locator(".roster-row.highlight")).toHaveCount(0);

  // 上场 from the tag: 青禾 joins the cast and leaves the veranda.
  await green.getByRole("button", { name: "青禾", exact: true }).hover();
  await green.getByRole("button", { name: "请青禾上场" }).click();
  await expect(page.locator(".cast-chip")).toHaveText([/桂/, /高杉/, /青禾/]);
  await expect(green).toHaveCount(0);
});

test("keyboard: focusing a figure shows its tag, and Tab reaches the nameplate and 上场", async ({
  page,
}) => {
  await addPair(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const green = page.locator('.backstage-figure[data-id="ch_green"]');
  await expect(green).toHaveAttribute("data-render-state", "ready");
  await green.getByRole("button", { name: "青禾", exact: true }).focus();
  await expect(green.getByRole("button", { name: "在角色列表里找到青禾" })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(green.getByRole("button", { name: "在角色列表里找到青禾" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(green.getByRole("button", { name: "请青禾上场" })).toBeFocused();
});

test("a figure called back appears in a puff where it stands; one sent on stage disappears in place", async ({
  page,
}) => {
  await page.goto("/");
  const takasugi = page.locator('.backstage-figure[data-id="gintama:takasugi"]');
  const layer = page.locator(".backstage-layer");
  const puffs = async () => Number((await layer.getAttribute("data-puffs")) ?? 0);
  await castMenu(page, "让高杉晋助下场");
  // Its first reported place is inside the scene, appearing there in a puff.
  await expect(takasugi).toHaveAttribute("data-x", /\d/);
  const width = await page.locator(".home-scene").evaluate((s) => s.clientWidth);
  const x = Number(await takasugi.getAttribute("data-x"));
  expect(x).toBeGreaterThan(0);
  expect(x).toBeLessThan(width);
  await expect.poll(puffs).toBeGreaterThan(0);
  const arrived = await puffs();

  // Back on stage: marked leaving, a puff where it is, then removed.
  await expect(takasugi).not.toHaveAttribute("data-activity", "enter");
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await page.getByRole("button", { name: "请高杉晋助上场" }).click();
  await expect(takasugi).toHaveAttribute("data-leaving", "");
  await expect.poll(puffs).toBeGreaterThan(arrived);
  const leftAt = Number(await takasugi.getAttribute("data-x"));
  expect(leftAt).toBeGreaterThan(0);
  expect(leftAt).toBeLessThan(width);
  await expect(takasugi).toHaveCount(0, { timeout: 15000 });
});

test("opening a card brings its figure beside the card and keeps it there", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await castMenu(page, "让高杉晋助下场");
  const takasugi = page.locator('.backstage-figure[data-id="gintama:takasugi"]');
  await expect(takasugi).toHaveAttribute("data-render-state", "ready");
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await page.getByRole("button", { name: "打开高杉晋助的角色卡" }).click();
  await expect(takasugi).toHaveAttribute("data-activity", "stay");
  // Left of the card, not under it.
  const card = await page.locator(".character-card").boundingBox();
  const scene = await page.locator(".home-scene").boundingBox();
  const x = Number(await takasugi.getAttribute("data-x"));
  expect(scene!.x + x).toBeLessThan(card!.x);
  expect(scene!.x + x).toBeGreaterThan(card!.x - 200);
  // A cast member's card brings nobody over.
  await page.getByRole("button", { name: "关上拉门" }).click();
  await expect(takasugi).not.toHaveAttribute("data-activity", "stay");
});

test("a figure can be carried: put down where released, never a body click; Escape puts it back", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await castMenu(page, "让高杉晋助下场");
  const takasugi = page.locator('.backstage-figure[data-id="gintama:takasugi"]');
  await expect(takasugi).toHaveAttribute("data-render-state", "ready");
  const x = async () => Number(await takasugi.getAttribute("data-x"));
  await expect.poll(x).toBeGreaterThan(0);
  // Rendering can finish while the entrance still prevents grabbing.
  await expect(takasugi).not.toHaveAttribute("data-activity", "enter");
  // A fast drag can reach pointerup before any movement is delivered.
  // Choose clear ground near the centre, away from either piece.
  const scene = (await page.locator(".backstage-layer").boundingBox())!;
  const before = Math.round(scene.width * (await x() < scene.width / 2 ? 0.55 : 0.45));
  const targetY = Math.round(scene.height * 0.7);
  const body = takasugi.locator(".backstage-body");
  const box = (await body.boundingBox())!;
  const pointer = { pointerId: 42, isPrimary: true, button: 0 };
  const clientX = box.x + box.width / 2;
  const clientY = box.y + box.height / 2;
  await body.dispatchEvent("pointerdown", { ...pointer, clientX, clientY });
  await body.dispatchEvent("pointerup", {
    ...pointer,
    clientX: clientX + before - await x(),
    clientY: clientY + targetY - Number(await takasugi.getAttribute("data-y")),
  });
  await expect.poll(x).toBe(before);
  await expect.poll(async () => Number(await takasugi.getAttribute("data-y"))).toBe(targetY);
  // Figures stand where they were placed at random and may overlap: press
  // on a point of 高杉 that no other figure covers.
  const grab = await takasugi.evaluate((root) => {
    const body = root.querySelector(".backstage-body")!;
    const r = body.getBoundingClientRect();
    for (let fy = 0.5; fy > 0.05; fy -= 0.1)
      for (const fx of [0.5, 0.3, 0.7, 0.15, 0.85]) {
        const x = r.left + r.width * fx,
          y = r.top + r.height * fy;
        if (document.elementFromPoint(x, y) === body) return { x, y };
      }
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  // Carry it 60px towards the centre of the scene.
  const dx = before < 640 ? 60 : -60;
  // The first movement can already be over a control that consumes pointer
  // events. The figure must still get the release and the final coordinates.
  await page.evaluate(({ x, y }) => {
    const control = document.createElement("button");
    control.id = "drag-target";
    Object.assign(control.style, {
      position: "fixed", left: `${x - 12}px`, top: `${y - 12}px`,
      width: "24px", height: "24px", zIndex: "999999",
    });
    control.onpointermove = control.onpointerup = (event) => event.stopPropagation();
    document.body.append(control);
  }, { x: grab.x + dx, y: grab.y });
  await page.mouse.move(grab.x, grab.y);
  await page.mouse.down();
  await page.mouse.move(grab.x + dx, grab.y);
  await page.mouse.up();
  await page.locator("#drag-target").evaluate((node) => node.remove());
  await expect.poll(x).toBeCloseTo(before + dx, -1);
  // Carry it back in several steps.
  await page.mouse.down();
  await page.mouse.move(grab.x + dx / 2, grab.y, { steps: 3 });
  await page.mouse.move(grab.x, grab.y, { steps: 3 });
  await expect(takasugi).toHaveAttribute("data-carried", "");
  await page.mouse.up();
  await expect(takasugi).not.toHaveAttribute("data-carried");
  await expect.poll(x).toBeCloseTo(before, -1);
  await expect(takasugi.locator(".backstage-bubble")).toHaveCount(0);

  // Picked up again, Escape puts it back where it was.
  const moved = await x();
  await page.mouse.move(grab.x, grab.y);
  await page.mouse.down();
  await page.mouse.move(grab.x + dx, grab.y, { steps: 4 });
  await expect(takasugi).toHaveAttribute("data-carried", "");
  await page.keyboard.press("Escape");
  await expect(takasugi).not.toHaveAttribute("data-carried");
  // Released over the figure, back in its place: still not a click.
  await expect.poll(x).toBeCloseTo(moved, -1);
  await page.mouse.move(grab.x, grab.y);
  await page.mouse.up();
  await expect.poll(x).toBeCloseTo(moved, -1);
  await expect(takasugi.locator(".backstage-bubble")).toHaveCount(0);
});

test("a click on a figure says one of its off-stage lines; with none, 「……」", async ({
  page,
}) => {
  await addPair(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const green = page.locator('.backstage-figure[data-id="ch_green"]');
  const body = green.getByRole("button", { name: "青禾", exact: true });
  await expect(green).toHaveAttribute("data-render-state", "ready");
  // No lines: a line is 「……」. A click picks by weight (the reaction table:
  // a line, a face, a hop; asleep, it wakes), so click until it speaks.
  // (Figures stand where they were placed at random and may overlap: click
  // its own button.)
  await expect(async () => {
    await body.dispatchEvent("click");
    await expect(green.locator(".backstage-bubble")).toHaveText("……", { timeout: 300 });
  }).toPass({ timeout: 15_000 });
  await expect(page.locator(".backstage-actors [aria-live]")).toHaveText("青禾：……");

  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await page.getByRole("button", { name: "打开青禾的角色卡" }).click();
  await page.getByRole("button", { name: "加一句台下台词" }).click();
  await page.getByRole("textbox", { name: "日文台词" }).fill("死んでください");
  await page.getByRole("textbox", { name: "中文翻译" }).fill("请去死吧");
  await page.getByRole("button", { name: "关上拉门" }).click();
  // Enter on the focused figure works like a click. (Focus again each time:
  // the page redraws a moment after the card closes, and a redraw moves the
  // figures' buttons, which drops their focus.)
  await expect(async () => {
    await body.focus();
    await page.keyboard.press("Enter");
    await expect(green.locator(".backstage-bubble")).toContainText("死んでください", {
      timeout: 300,
    });
  }).toPass({ timeout: 15_000 });
  await expect(green.locator(".backstage-bubble small")).toHaveText("请去死吧");
});

test("a new character drops onto the spot beside its card", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "＋ 新角色" }).click();
  await page.getByRole("dialog", { name: "创造角色" }).getByRole("textbox").fill("小樱");
  await page.getByRole("button", { name: "放进后台" }).click();
  const sakura = page.locator('.backstage-figure[data-name="小樱"]');
  await expect(sakura).toHaveAttribute("data-activity", /drop|stay/);
  await expect(sakura).toHaveAttribute("data-activity", "stay");
  const card = await page.locator(".character-card").boundingBox();
  const scene = await page.locator(".home-scene").boundingBox();
  expect(scene!.x + Number(await sakura.getAttribute("data-x"))).toBeLessThan(card!.x);
});

test("the card remembers which images have clouds, even after changing the default", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const click = (name: string) => page.getByRole("button", { name, exact: true }).click();
  const open = async () => {
    await click("人物栏");
    await click("打开桂小太郎的角色卡");
  };
  await open();
  const site = page.getByRole("button", { name: "立绘0（图片）" });
  const local = page.getByRole("button", { name: "layer2（图片）" });
  const toggle = page.locator(".card-base-toggle");
  await expect(site.locator(".card-model-cloud")).toBeVisible();
  await click("关闭底座");
  await click("添加模型");
  await page.getByLabel("模型文件", { exact: true }).setInputFiles("app/public/avatars/takasugi/layer2.png");
  await click("导入并使用");
  await expect(local.locator(".card-model-cloud")).toBeVisible();
  await expect(site.locator(".card-model-cloud")).toHaveCount(0);
  await click("关闭底座");
  await site.click();
  await click("开启底座");
  await click("Q版（Q版）");
  await expect(toggle).toHaveCount(0);
  await click("pngtuber0（PNGTuber）");
  await expect(toggle).toHaveCount(0);
  await expect(site.locator(".card-model-cloud")).toBeVisible();
  await local.click();
  await page.reload();
  await open();
  await expect(toggle).toHaveText("开启底座");
  await expect(local).toHaveAttribute("aria-pressed", "true");
  await expect(local.locator(".card-model-cloud")).toHaveCount(0);
  await expect(site.locator(".card-model-cloud")).toBeVisible();
  await click("删除模型 layer2");
  await click("删除模型");
  await expect(local).toHaveCount(0);
  await expect(toggle).toHaveText("关闭底座");
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("whosayswhat.reader.v2")!));
  expect(saved.builtinOverrides.find((o: { id: string }) => o.id === "gintama:katsura")?.noBaseModelIds).toBeUndefined();
});


test("a phone drop can stay behind the paper or overlap the sloping frame in front", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await castMenu(page, "让高杉晋助下场");
  const actor = page.locator('.backstage-figure[data-id="gintama:takasugi"]');
  // Reduced motion holds whichever free activity follows the entrance.
  await expect(actor).toHaveAttribute("data-activity", /^(idle|walk|sleep|doze)$/);
  const layer = page.locator(".backstage-layer");
  const bounds = (await layer.boundingBox())!;
  const [screen] = furniture(bounds);
  async function drop(x: number, y: number) {
    const body = (await actor.locator(".backstage-body").boundingBox())!;
    const startX = body.x + body.width / 2;
    const startY = body.y + body.height / 2;
    const dx = x - Number(await actor.getAttribute("data-x"));
    const dy = y - Number(await actor.getAttribute("data-y"));
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX + dx, startY + dy, { steps: 6 });
    await expect(actor).toHaveAttribute("data-carried", "");
    await page.mouse.up();
    await expect(actor).not.toHaveAttribute("data-carried");
    await expect.poll(async () => Number(await actor.getAttribute("data-x"))).toBeCloseTo(x, -1);
    await expect.poll(async () => Number(await actor.getAttribute("data-y"))).toBeCloseTo(y, -1);
    return actor.evaluate(el => Number((el as HTMLElement).style.zIndex));
  }
  expect(await drop(78, 660)).toBeLessThan(screen!.foot);
  // Near the far end, the figure is in front even though its feet are
  // higher on screen than the hinge.
  const y = groundAt(screen!, 158) + 24;
  expect(y).toBeLessThan(screen!.foot);
  expect(await drop(158, y)).toBeGreaterThanOrEqual(Math.round(screen!.foot));
  await page.setViewportSize({ width: 844, height: 390 });
  await expect.poll(async () => Number(await actor.getAttribute("data-y"))).toBeLessThanOrEqual(390);
});
