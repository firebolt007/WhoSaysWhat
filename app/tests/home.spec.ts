import { expect, test } from "./fixtures";
import { furniture, groundAt } from "../src/figures";
import { SITE_NAME } from "../src/ui/brand";
import { castKatsuraTakasugi, castMenu } from "./cast";

// These tests read with 桂 and 高杉 in the cast.
test.beforeEach(({ page }) => castKatsuraTakasugi(page));

test("home shows the cast; 开始！ opens the reader in text mode; back and brand return home", async ({
  page,
}) => {
  await page.goto("/");
  // Home has no nav: the title hangs on the curtain.
  await expect(page.locator("#nav")).toBeHidden();
  await expect(page.getByRole("heading", { name: SITE_NAME, exact: true })).toBeVisible();
  const chips = page.locator(".cast-chip");
  await expect(chips.first()).toHaveClass(/main/);
  await expect(chips.first()).toContainText("主视角");
  await expect(page.getByRole("button", { name: "选择台词集" })).toHaveText("原作台词");
  await expect(page.getByRole("button", { name: "阅读", exact: true })).toHaveCount(0);

  await page.getByRole("button", { name: "开始！", exact: true }).click();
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

  await page.getByRole("button", { name: "逐句模式" }).click();
  await page.getByRole("button", { name: "← 角色后台", exact: true }).click();
  await expect(page).not.toHaveURL(/#/);
  await expect(page.locator(".home")).toBeVisible();
  await page.getByRole("button", { name: "开始！", exact: true }).click();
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
  // The title and choices sit on the curtain, side by side.
  const cast = (await page.locator(".cast-strip").boundingBox())!;
  const start = (await page.getByRole("button", { name: "开始！", exact: true }).boundingBox())!;
  expect(Math.abs(cast.y - start.y)).toBeLessThan(20);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(drawing).toHaveAttribute("viewBox", "0 0 650 1040");
  // Portrait: the collection and Start row sits below the cast.
  const castBelow = (await page.locator(".cast-strip").boundingBox())!;
  const startBelow = (await page.getByRole("button", { name: "开始！", exact: true }).boundingBox())!;
  expect(startBelow.y).toBeGreaterThan(castBelow.y + castBelow.height - 1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  // The drawing is kept across redraws.
  await page.evaluate(() => ((document.querySelector(".home-scenery") as any).marked = true));
  await castMenu(page, "让高杉下场");
  expect(await page.evaluate(() => (document.querySelector(".home-scenery") as any).marked)).toBe(true);
});

test("a reload keeps the reader open", async ({ page }) => {
  await page.goto("/#/read");
  await expect(page.locator(".reading-line").first()).toBeVisible();
  await page.reload();
  await expect(page.locator(".reading-line").first()).toBeVisible();
});

test("开始！ is disabled with an empty cast", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    const key = "whosayswhat.reader.v2";
    const data = JSON.parse(localStorage.getItem(key)!);
    data.settings.main = null;
    data.settings.others = [];
    localStorage.setItem(key, JSON.stringify(data));
  });
  await page.reload();
  await expect(page.getByText("还没有人上场")).toBeVisible();
  await expect(page.getByRole("button", { name: "开始！", exact: true })).toBeDisabled();
});

test("the first visit starts with an empty cast; the strip and the list edit the cast", async ({
  page,
}) => {
  // A first visit: no saved data.
  await page.evaluate(() => localStorage.clear());
  await page.goto("/");
  const chips = page.locator(".cast-chip");
  await expect(page.getByText("还没有人上场")).toBeVisible();
  await expect(page.getByRole("button", { name: "开始！", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "选择台词集" })).toHaveText("原作台词");
  // The first character added becomes main.
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await page.getByRole("button", { name: "请桂上场" }).click();
  await page.getByRole("button", { name: "请高杉上场" }).click();
  await expect(chips).toHaveText([/桂/, /高杉/]);
  await expect(chips.first()).toContainText("主视角");

  await castMenu(page, "让高杉当主视角");
  await expect(chips).toHaveText([/高杉/, /桂/]);
  await expect(chips.first()).toContainText("主视角");

  await page.getByRole("button", { name: "请冲田上场" }).click();
  await expect(chips).toHaveText([/高杉/, /桂/, /冲田/]);
  // In the roster, and in the menu a name opens.
  await expect(page.getByRole("button", { name: "让冲田下场" })).toHaveCount(1);
  await page.locator(".cast-chip").filter({ hasText: "冲田" }).click();
  const menu = page.locator(".cast-menu");
  await expect(menu.getByRole("button", { name: /当主视角$/ })).toHaveText([
    /高杉.*主视角/,
    /桂/,
    /冲田/,
  ]);
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);

  await castMenu(page, "让高杉下场");
  await expect(chips).toHaveText([/桂/, /冲田/]);
  await expect(chips.first()).toContainText("主视角");

  await page.reload();
  await expect(chips).toHaveText([/桂/, /冲田/]);

  await page.getByRole("button", { name: "开始！", exact: true }).click();
  await expect(page.locator(".mini-avatar")).toHaveText(["桂", "冲"]);
});

test("the picker filters by the cast chosen by hand; a collection adds its speakers until dismissed", async ({
  page,
}) => {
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
      line("U_1", "gintama:okita"),
      line("U_2", "gintama:katsura"),
      line("U_3", "gintama:sakamoto"),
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
      collection("c_okita", "冲田日记", ["U_1", "U_2"]),
      collection("c_sakamoto", "坂本集", ["U_3"]),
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
    /冲田日记/,
    "＋ 新建台词集",
  ]);
  await menu.getByRole("button", { name: /冲田日记/ }).click();
  await expect(picker).toHaveText("冲田日记");
  await expect(chips).toHaveText([/桂/, /高杉/, /冲田/]);
  await expect(chips.last()).toHaveClass(/added/);

  await castMenu(page, "让冲田下场");
  await expect(chips).toHaveText([/桂/, /高杉/]);
  await page.reload();
  await expect(chips).toHaveText([/桂/, /高杉/]);

  // Switching collections brings dismissed members back.
  await picker.click();
  await menu.getByRole("button", { name: /原作台词/ }).click();
  await expect(chips).toHaveText([/桂/, /高杉/]);
  await picker.click();
  await menu.getByRole("button", { name: /冲田日记/ }).click();
  await expect(chips).toHaveText([/桂/, /高杉/, /冲田/]);

  // Starring an added member makes it one chosen by hand.
  await castMenu(page, "让冲田当主视角");
  await picker.click();
  await menu.getByRole("button", { name: /原作台词/ }).click();
  await expect(chips).toHaveText([/冲田.*主视角/, /桂/, /高杉/]);

  // The reader shows the collection's title without a dropdown.
  await picker.click();
  await menu.getByRole("button", { name: /冲田日记/ }).click();
  await page.getByRole("button", { name: "开始！", exact: true }).click();
  await expect(
    page.getByRole("textbox", { name: "台词集名称", exact: true }),
  ).toHaveValue("冲田日记");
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

  await page.getByRole("button", { name: "开始！", exact: true }).click();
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
  await page.getByRole("button", { name: "开始！", exact: true }).click();
  await page.getByRole("button", { name: "显示设置" }).click();
  await expect(ja).toBeChecked();
  await expect(zh).toBeChecked();
  await expect(page.getByRole("switch", { name: "备注" })).toBeVisible();
});

test("backstage Aa changes the editable fields without losing the other language", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await page.getByRole("button", { name: "打开桂的角色卡" }).click();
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
  await list.getByRole("button", { name: "打开桂的角色卡" }).focus();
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
  await list.getByRole("button", { name: "打开冲田的角色卡" }).click();
  const card = page.getByRole("dialog", { name: "冲田 的角色卡" });
  expect(await card.boundingBox()).toMatchObject({ y: 0, height: 800 });
  const handle = (await pull.boundingBox())!;
  expect(handle.y).toBeGreaterThan(16);
  expect(handle.y + handle.height).toBeLessThan(800 * 0.65);
  await card.getByRole("button", { name: "请冲田上场" }).click();
  await expect(card.getByRole("button", { name: "让冲田下场" })).toBeVisible();
  await card.getByRole("button", { name: "返回人物栏" }).click();
  await expect(page.locator(".roster-row.highlight")).toContainText("冲田");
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
  await expect(panel.locator(".roster-row").filter({ hasText: "桂" })).toContainText(
    "主视角",
  );
  await panel.getByRole("button", { name: "打开桂的角色卡" }).click();

  const card = page.getByRole("dialog", { name: "桂 的角色卡" });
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
  await card.getByRole("button", { name: "隐藏桂" }).click();
  await expect(card).toHaveCount(0);
  await expect(page.locator(".cast-chip")).toHaveText([/高杉.*主视角/]);
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await page.getByRole("button", { name: "已隐藏 1" }).click();
  await page.getByRole("button", { name: "显示桂" }).click();
  await expect(panel.getByRole("button", { name: "打开桂的角色卡" })).toBeVisible();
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
  await page.getByRole("button", { name: "打开桂的角色卡" }).click();
  const card = page.getByRole("dialog", { name: "桂 的角色卡" });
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
  await page.getByRole("button", { name: "打开桂的角色卡" }).click();
  const card = page.getByRole("dialog", { name: "桂 的角色卡" });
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
    data.settings.others.push("ch_a");
    localStorage.setItem(key, JSON.stringify(data));
  });
  await page.reload();
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await page.getByRole("button", { name: "打开阿星的角色卡" }).click();
  await page.getByRole("button", { name: "删除阿星" }).click();
  const confirm = page.getByRole("dialog", { name: "删除角色" });
  await expect(confirm).toContainText("0 个模型 · 0 句台下台词");
  await expect(confirm.locator(".delete-list li")).toHaveText(["阿星・桂", "阿星语录 · 2 句"]);
  await expect(confirm.getByRole("radio", { name: "不指定说话人" })).toBeChecked();
  // Choosing someone selects 「改给」.
  await confirm.getByRole("combobox", { name: "改给谁" }).selectOption({ label: "高杉" });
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

test("the card's check marks put models on the backstage; 上场 / 下场 changes the cast", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await page.getByRole("button", { name: "打开冲田的角色卡" }).click();
  const card = page.getByRole("dialog", { name: "冲田 的角色卡" });
  const check = card.getByRole("button", { name: "Q版在后台出现" });
  await expect(check).toHaveAttribute("aria-pressed", "true");
  await check.click();
  await expect(check).toHaveAttribute("aria-pressed", "false");
  const saved = () =>
    page.evaluate(() =>
      JSON.parse(localStorage.getItem("whosayswhat.reader.v2")!),
    );
  expect((await saved()).builtinOverrides).toEqual([
    { id: "gintama:okita", backstageModelIds: [] },
  ]);
  // The default is a separate setting.
  await expect(
    card.getByRole("button", { name: "Q版（Q版）" }),
  ).toHaveAttribute("aria-pressed", "true");

  await card.getByRole("button", { name: "请冲田上场" }).click();
  await expect(page.locator(".cast-chip")).toHaveText([/桂/, /高杉/, /冲田/]);
  await card.getByRole("button", { name: "让冲田下场" }).click();
  await expect(page.locator(".cast-chip")).toHaveText([/桂/, /高杉/]);
});

test("「太多人啦」 refuses a ninth heavy model on the backstage", async ({
  page,
}) => {
  // Nine PNGTuber models for 桂 from the site catalog (not loaded here).
  await page.route("**/avatars/catalog.json", (route) =>
    route.fulfill({
      json: {
        models: Array.from({ length: 9 }, (_, i) => ({
          id: `site:k-heavy-${i}`,
          characterId: "gintama:katsura",
          name: `重${i}`,
          kind: "pngtuber",
          file: "none.zip",
        })),
      },
    }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await page.getByRole("button", { name: "打开桂的角色卡" }).click();
  const card = page.getByRole("dialog", { name: "桂 的角色卡" });
  for (let i = 0; i < 8; i++)
    await card.getByRole("button", { name: `重${i}在后台出现` }).click();
  const ninth = card.getByRole("button", { name: "重8在后台出现" });
  await ninth.click();
  await expect(page.locator("#toast")).toContainText("太多人啦");
  await expect(ninth).toHaveAttribute("aria-pressed", "false");
  // Unchecking one makes room.
  await card.getByRole("button", { name: "重0在后台出现" }).click();
  await ninth.click();
  await expect(ninth).toHaveAttribute("aria-pressed", "true");
});

test("the veranda shows checked characters off the cast; 下场 brings one back; 「属性关闭」", async ({
  page,
}) => {
  await page.goto("/");
  // A figure walking off is marked leaving: it no longer counts.
  const figures = page.locator(".backstage-figure:not([data-leaving])");
  const names = () =>
    figures.evaluateAll((items) => items.map((item) => item.dataset.name));
  // 桂 and 高杉 are on stage (the cast): the others stand backstage.
  await expect.poll(names).toEqual(["冲田", "坂本"]);
  await expect(figures.first()).toHaveAttribute("data-render-state", "ready");
  await expect(figures.first()).toHaveAttribute("data-model-kind", "chibi");
  await castMenu(page, "让高杉下场");
  await expect.poll(names).toEqual(["冲田", "坂本", "高杉"]);

  // Nothing checked: not on the veranda.
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await page.getByRole("button", { name: "打开冲田的角色卡" }).click();
  await page.getByRole("button", { name: "Q版在后台出现" }).click();
  await expect.poll(names).toEqual(["坂本", "高杉"]);
  await page.getByRole("button", { name: "关上拉门" }).click();

  // A user character stays when Gintama characters are hidden.
  await page.getByRole("button", { name: "＋ 新角色" }).click();
  await page.getByRole("dialog", { name: "创造角色" }).getByRole("textbox").fill("小樱");
  await page.getByRole("button", { name: "放进后台" }).click();
  await expect.poll(names).toEqual(["坂本", "高杉", "小樱"]);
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
  const start = page.getByRole("button", { name: "开始！", exact: true });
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
  await start.click();
  await expect(page.locator(".reader-header")).toBeVisible();
  // Search looks through the original only: gone while off.
  await expect(page.getByRole("button", { name: "搜索台词" })).toHaveCount(0);

  // 「属性开启」: the saved cast returns, with 小樱 after it.
  await page.getByRole("button", { name: "← 角色后台", exact: true }).click();
  await page.getByRole("switch", { name: "属性关闭" }).click();
  await expect(chips).toHaveText([/桂/, /高杉/, /小樱/]);
  await picker.click();
  await expect(page.locator(".collection-menu .menu-item").first()).toHaveText(/原作台词/);
});

test("a checked heavy model is drawn backstage within the budget", async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.goto("/");
  await castMenu(page, "让桂下场");
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await page.getByRole("button", { name: "打开桂的角色卡" }).click();
  const card = page.getByRole("dialog", { name: "桂 的角色卡" });
  // Only the PNGTuber checked for 桂.
  await card.getByRole("button", { name: "pngtuber0在后台出现" }).click();
  await card.getByRole("button", { name: "Q版在后台出现" }).click();
  const katsura = page.locator('.backstage-figure[data-id="gintama:katsura"]');
  await expect(katsura).toHaveAttribute("data-model-kind", "pngtuber");
  // Loading the site's PNGTuber package takes ~10 s alone, more in a full run.
  await expect(katsura).toHaveAttribute("data-render-state", "ready", { timeout: 40000 });
});

test("a model is drawn at import: its thumbnail and framing are there before it is shown", async ({
  page,
}) => {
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
  await page.getByRole("button", { name: "打开冲田的角色卡" }).click();
  const card = page.getByRole("dialog", { name: "冲田 的角色卡" });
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
  await page.getByRole("button", { name: "打开冲田的角色卡" }).click();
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
  await page.goto("/");
  await castMenu(page, "让高杉下场");
  await expect(page.locator(".backstage-figure").first()).toHaveAttribute(
    "data-x",
    /\d/,
  );
  const before = await positions(page);
  await expect
    .poll(async () => (await positions(page)).join(" "), { timeout: 20000 })
    .not.toBe(before.join(" "));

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
  await page.goto("/");
  await castMenu(page, "让高杉下场");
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
  test.setTimeout(90000);
  await page.clock.install();
  await page.goto("/");
  await castMenu(page, "让高杉下场");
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
  for (const { activity, mark } of await states())
    expect(mark).toBe(activity === "sleep" || activity === "doze" ? "zzz" : undefined);
});

test("the screen and the table are always in the room, in depth order with the figures", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await castMenu(page, "让高杉下场");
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
  await castMenu(page, "让高杉下场");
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
  await page.getByRole("button", { name: "打开高杉的角色卡" }).click();
  await page.getByRole("button", { name: "添加模型" }).click();
  await page
    .getByLabel("模型文件", { exact: true })
    .setInputFiles({ name: "bust.png", mimeType: "image/png", buffer: Buffer.from(png) });
  await page.getByRole("button", { name: "导入并使用", exact: true }).click();
  const picture = page.getByRole("button", { name: "bust在后台出现" });
  const chibi = page.getByRole("button", { name: "Q版在后台出现" });
  await picture.click();
  await chibi.click();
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
  await expect(picture).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "开启底座" }).press("Enter");
  await expect(cloud).toBeVisible();
  await expect.poll(creamPixels).toBeGreaterThan(100);
  const width = (await actor.boundingBox())!.width;
  await page.setViewportSize({ width: 980, height: 720 });
  await expect.poll(async () => (await actor.boundingBox())!.width).toBeLessThan(width);
  await expect.poll(creamPixels).toBeGreaterThan(100);
  await chibi.click();
  await picture.click();
  await expect(actor).toHaveAttribute("data-model-kind", "chibi");
  await expect(actor).toHaveAttribute("data-render-state", "ready");
  await expect.poll(creamPixels).toBeLessThan(10);

  // The built-in image has no stored edge. It gets measured when first shown.
  await page.getByRole("button", { name: "立绘0在后台出现" }).click();
  await chibi.click();
  await expect(actor).toHaveAttribute("data-model-kind", "image");
  await expect(actor).toHaveAttribute("data-render-state", "ready");
  await expect.poll(creamPixels).toBeGreaterThan(10);
});

test("over the visit a figure switches among its checked models, but not while its card is open", async ({
  page,
}) => {
  await page.clock.install();
  await page.goto("/");
  await castMenu(page, "让高杉下场");
  const png = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(80, 120);
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#b55335";
    context.fillRect(20, 10, 40, 80);
    return Array.from(
      new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer()),
    );
  });
  // 高杉 has two checked models: the chibi and a picture.
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await page.getByRole("button", { name: "打开高杉的角色卡" }).click();
  await page.getByRole("button", { name: "添加模型" }).click();
  await page
    .getByLabel("模型文件", { exact: true })
    .setInputFiles({ name: "pose.png", mimeType: "image/png", buffer: Buffer.from(png) });
  await page.getByRole("button", { name: "导入并使用", exact: true }).click();
  await page.getByRole("button", { name: "pose在后台出现" }).click();
  const takasugi = page.locator('.backstage-figure[data-id="gintama:takasugi"]');
  await expect(takasugi).toHaveAttribute("data-render-state", "ready");
  const model = () => takasugi.getAttribute("data-model-id");
  const shown = await model();

  // The card is open: 高杉 is pinned, nobody else can switch.
  await page.clock.fastForward(100_000);
  await page.clock.runFor(500);
  expect(await model()).toBe(shown);

  await page.getByRole("button", { name: "关上拉门" }).click();
  await page.clock.fastForward(100_000);
  await page.clock.runFor(500);
  await expect.poll(model).not.toBe(shown);
});

test("hovering a figure shows its nameplate and 上场; the nameplate finds its roster row", async ({
  page,
}) => {
  // Standing still, so the pointer can stay on a figure.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const okita = page.locator('.backstage-figure[data-id="gintama:okita"]');
  await expect(okita).toHaveAttribute("data-render-state", "ready");
  const plate = okita.getByRole("button", { name: "在角色列表里找到冲田" });
  await expect(plate).toBeHidden();
  await okita.getByRole("button", { name: "冲田", exact: true }).hover();
  await expect(plate).toBeVisible();
  await expect(plate).toHaveText("冲田");
  // Moving onto the tag keeps it open.
  await plate.hover();
  await plate.click();
  const row = page.locator(".roster-row.highlight");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("冲田");
  // Closing the roster clears the highlight.
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await expect(page.locator(".roster-row.highlight")).toHaveCount(0);

  // 上场 from the tag: 冲田 joins the cast and leaves the veranda.
  await okita.getByRole("button", { name: "冲田", exact: true }).hover();
  await okita.getByRole("button", { name: "请冲田上场" }).click();
  await expect(page.locator(".cast-chip")).toHaveText([/桂/, /高杉/, /冲田/]);
  await expect(okita).toHaveCount(0);
});

test("keyboard: focusing a figure shows its tag, and Tab reaches the nameplate and 上场", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const okita = page.locator('.backstage-figure[data-id="gintama:okita"]');
  await expect(okita).toHaveAttribute("data-render-state", "ready");
  await okita.getByRole("button", { name: "冲田", exact: true }).focus();
  await expect(okita.getByRole("button", { name: "在角色列表里找到冲田" })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(okita.getByRole("button", { name: "在角色列表里找到冲田" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(okita.getByRole("button", { name: "请冲田上场" })).toBeFocused();
});

test("a figure called back appears in a puff where it stands; one sent on stage disappears in place", async ({
  page,
}) => {
  await page.goto("/");
  const takasugi = page.locator('.backstage-figure[data-id="gintama:takasugi"]');
  const layer = page.locator(".backstage-layer");
  const puffs = async () => Number((await layer.getAttribute("data-puffs")) ?? 0);
  await castMenu(page, "让高杉下场");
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
  await page.getByRole("button", { name: "请高杉上场" }).click();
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
  await castMenu(page, "让高杉下场");
  const takasugi = page.locator('.backstage-figure[data-id="gintama:takasugi"]');
  await expect(takasugi).toHaveAttribute("data-render-state", "ready");
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await page.getByRole("button", { name: "打开高杉的角色卡" }).click();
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
  await castMenu(page, "让高杉下场");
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
  await page.mouse.move(grab.x, grab.y);
  await page.mouse.down();
  await page.mouse.move(grab.x + dx / 2, grab.y, { steps: 3 });
  await page.mouse.move(grab.x + dx, grab.y, { steps: 3 });
  await expect(takasugi).toHaveAttribute("data-carried", "");
  await page.mouse.up();
  await expect(takasugi).not.toHaveAttribute("data-carried");
  await expect.poll(x).toBeCloseTo(before + dx, -1);
  await expect(takasugi.locator(".backstage-bubble")).toHaveCount(0);

  // Picked up again, Escape puts it back where it was.
  const moved = await x();
  await page.mouse.move(grab.x + dx, grab.y);
  await page.mouse.down();
  await page.mouse.move(grab.x + dx * 2, grab.y, { steps: 4 });
  await expect(takasugi).toHaveAttribute("data-carried", "");
  await page.keyboard.press("Escape");
  await expect(takasugi).not.toHaveAttribute("data-carried");
  // Released over the figure, back in its place: still not a click.
  await expect.poll(x).toBeCloseTo(moved, -1);
  await page.mouse.move(grab.x + dx, grab.y);
  await page.mouse.up();
  await expect.poll(x).toBeCloseTo(moved, -1);
  await expect(takasugi.locator(".backstage-bubble")).toHaveCount(0);
});

test("a click on a figure says one of its off-stage lines; with none, 「……」", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const okita = page.locator('.backstage-figure[data-id="gintama:okita"]');
  const body = okita.getByRole("button", { name: "冲田", exact: true });
  await expect(okita).toHaveAttribute("data-render-state", "ready");
  // Only the chibi, no lines: the only reaction is 「……」. (Figures stand
  // where they were placed at random and may overlap: click its own button.)
  await body.dispatchEvent("click");
  await expect(okita.locator(".backstage-bubble")).toHaveText("……");
  await expect(page.locator(".backstage-actors [aria-live]")).toHaveText("冲田：……");

  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await page.getByRole("button", { name: "打开冲田的角色卡" }).click();
  await page.getByRole("button", { name: "加一句台下台词" }).click();
  await page.getByRole("textbox", { name: "日文台词" }).fill("死んでください");
  await page.getByRole("textbox", { name: "中文翻译" }).fill("请去死吧");
  await page.getByRole("button", { name: "关上拉门" }).click();
  // Enter on the focused figure works like a click.
  await body.focus();
  await page.keyboard.press("Enter");
  await expect(okita.locator(".backstage-bubble")).toContainText("死んでください");
  await expect(okita.locator(".backstage-bubble small")).toHaveText("请去死吧");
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

test("the card remembers which images have clouds, even when unchecked or no longer selected", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const click = (name: string) => page.getByRole("button", { name, exact: true }).click();
  const open = async () => {
    await click("人物栏");
    await click("打开桂的角色卡");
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
  await expect(page.getByRole("button", { name: "layer2在后台出现" })).toHaveAttribute("aria-pressed", "false");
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
  await castMenu(page, "让高杉下场");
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
