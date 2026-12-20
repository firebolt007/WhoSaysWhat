import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";

async function open(page: Page) {
  const catalogResponse = page.waitForResponse("**/data/characters.json");
  await page.goto("/#/read");
  await expect(page.locator(".reading-line").first()).toBeVisible();
  return (await (await catalogResponse).json()).characters as {
    name: string;
  }[];
}
async function state(page: Page) {
  return page.evaluate(() =>
    JSON.parse(localStorage.getItem("whosayswhat.reader.v2") ?? "null"),
  );
}
// ⋮⋮ starts a selection; a click on a line's bubble edits it.
function grip(page: Page, index: number) {
  return page
    .locator(".reading-line")
    .nth(index)
    .getByRole("button", { name: "选择台词", exact: true });
}
async function createFromSelection(page: Page, name: string) {
  await grip(page, 0).click();
  await page.getByRole("button", { name: "＋台词集", exact: true }).click();
  await page.getByRole("textbox", { name: "新台词集名称" }).fill(name);
  await page.getByRole("button", { name: "新建", exact: true }).click();
}

test("episode 17 individual translations stay visible in reading and stage modes", async ({
  page,
}) => {
  await open(page);
  await page.getByLabel("跳到集数", { exact: true }).selectOption("17");
  const katsura = page.locator(
    ".reading-line[data-id='8bf219ee-de27-4f72-83ef-6638193f2c87']",
  );
  const takasugi = page.locator(
    ".reading-line[data-id='2715262b-c32e-4dd6-ba7e-b98815d2fd4f']",
  );
  await expect(katsura.locator(".zh")).toHaveText("你是谁");
  await expect(takasugi.locator(".zh")).toHaveText("哼哼 假发");
  await expect(katsura.locator(".shared-label")).toHaveCount(0);
  await expect(takasugi.locator(".shared-label")).toHaveCount(0);
  await page.getByRole("button", { name: "逐句模式", exact: true }).click();
  await expect(page.locator(".dialogue-box .zh")).toHaveText("你是谁");
  await page.getByRole("button", { name: "下一句", exact: true }).click();
  await expect(page.locator(".dialogue-box .zh")).toHaveText("哼哼 假发");
  await expect(page.locator(".stage-history .zh")).toHaveText("你是谁");
});

test("full-episode stage progress fits a mobile viewport with hundreds of steps", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await page.getByLabel("跳到集数", { exact: true }).selectOption("317");
  await expect(page.locator(".episode-divider")).toContainText("第 317 集");
  await page.getByRole("button", { name: "逐句模式", exact: true }).click();
  expect(await page.locator(".line-tick").count()).toBeGreaterThan(100);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});

test("separate shared assignments under one parent alignment each display their translation", async ({
  page,
}) => {
  const parent = "A-shared-parent";
  const ids = ["shared-a1", "shared-a2", "shared-b1", "shared-b2"];
  const rows = ids.map((id, i) => ({
    id,
    uuid: `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
    kind: "dialogue",
    episode: 17,
    start_ms: 1000 + i * 1000,
    end_ms: 2000 + i * 1000,
    text: `shared reference ${i + 1}`,
    speakers: [i % 2 ? "高杉" : "桂"],
    speaker_labels: [],
    speaker_source: "label_registry",
    translations: {
      zh: {
        text: i < 2 ? "第一组共享翻译" : "第二组共享翻译",
        confidence: 0.9,
        alignment_id: parent,
        scope: "alignment_group",
        shared_with: [ids[i % 2 ? i - 1 : i + 1]],
      },
    },
  }));
  const text = rows.map((row) => JSON.stringify(row)).join("\n");
  await page.route("**/data/frontend/episodes/0017/reading.json", (route) =>
    route.fulfill({
      json: {
        schema: "reading/1",
        schema_version: 1,
        episode: 17,
        lines_sha256: createHash("sha256").update(text).digest("hex"),
        items: rows.map((row) => ({ kind: "dialogue", members: [row.uuid] })),
      },
    }),
  );
  await page.route("**/data/episodes/0017/lines.jsonl", (route) =>
    route.fulfill({
      contentType: "application/x-ndjson",
      body: text,
    }),
  );
  await open(page);
  await page.getByLabel("跳到集数", { exact: true }).selectOption("17");
  await expect(page.locator(".reading-line")).toHaveCount(4);
  await expect(page.locator(".reading-line .zh")).toHaveText([
    "第一组共享翻译",
    "第二组共享翻译",
  ]);
  await expect(page.locator(".reading-line .shared-label")).toHaveCount(2);
  await expect(page.locator(".reading-line").nth(0).locator(".zh")).toHaveCount(
    0,
  );
  await expect(page.locator(".reading-line").nth(2).locator(".zh")).toHaveCount(
    0,
  );
});

test("only catalog characters, sticky header, display fallback and per-collection settings", async ({
  page,
}) => {
  const catalog = await open(page);
  await page.getByRole("button", { name: "角色选择" }).click();
  await expect(
    page.locator(".people-panel .people-options").first().getByRole("button"),
  ).toHaveCount(catalog.length);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "显示设置" }).click();
  await page.getByRole("switch", { name: "原文" }).click();
  await expect(
    page.locator(".reading-line .primary-text").first(),
  ).toBeVisible();
  // A line without an available group translation must fall back to Japanese.
  expect(await page.locator(".reading-line .ja").count()).toBeLessThan(
    await page.locator(".reading-line").count(),
  );
  await page.evaluate(() => window.scrollTo(0, 500));
  expect(
    await page
      .locator(".reader-header")
      .evaluate((n) => Math.round(n.getBoundingClientRect().top)),
  ).toBe(0);
  expect(
    await page
      .locator("#nav")
      .evaluate((n) => n.getBoundingClientRect().bottom),
  ).toBeLessThan(0);
  await page.reload();
  await expect(page.locator(".reading-line").first()).toBeVisible();
  expect((await state(page)).collections[0].display.ja).toBe(false);
});

test("range selection, outside click consumption, add and undo", async ({
  page,
}) => {
  await open(page);
  await grip(page, 0).click();
  await page
    .locator(".bubble")
    .nth(3)
    .click({ modifiers: ["Shift"] });
  await expect(page.locator(".reading-line.selected")).toHaveCount(4);
  expect(await page.evaluate(() => getSelection()?.toString())).toBe("");
  await page.getByRole("button", { name: "＋台词集", exact: true }).click();
  await page.locator(".bubble").nth(4).click();
  await expect(page.locator(".popover")).toHaveCount(0);
  await expect(page.locator(".reading-line.selected")).toHaveCount(4);
  await page.getByRole("button", { name: "＋台词集", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".reading-line.selected")).toHaveCount(4);
  await page.getByRole("button", { name: "＋台词集", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".reading-line.selected")).toHaveCount(4);
  await page.getByRole("button", { name: "＋台词集", exact: true }).click();
  await page.getByRole("textbox", { name: "新台词集名称" }).fill("测试台词集");
  await page.getByRole("button", { name: "新建", exact: true }).click();
  await expect(page.locator(".selection-actions")).toHaveCount(0);
  await expect(page.locator("#toast")).toContainText(
    "已把 4 句加入「测试台词集」",
  );
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(page.locator(".reading-line.selected")).toHaveCount(4);
  const saved = await state(page);
  expect(
    saved.collections.find((c: { name: string }) => c.name === "测试台词集")
      .lines,
  ).toEqual([]);
  expect(saved.collections[0]).not.toHaveProperty("lines");
  expect(saved.userLines).toHaveLength(0);
});

test("collection custom rows, copied note snapshots and reload", async ({
  page,
}) => {
  await open(page);
  const id = (await page
    .locator(".reading-line")
    .first()
    .getAttribute("data-id"))!;
  // A note on the original before copying travels with the copy.
  await page.evaluate((id) => {
    const key = "whosayswhat.reader.v2";
    const data = JSON.parse(localStorage.getItem(key)!);
    data.collections[0].notes[id] = "原作的备注";
    localStorage.setItem(key, JSON.stringify(data));
  }, id);
  await page.reload();
  await createFromSelection(page, "收藏");
  await page.getByRole("button", { name: "去编辑", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "台词集名称" })).toHaveValue(
    "收藏",
  );
  const collected = (await state(page)).collections.find(
    (c: { name: string }) => c.name === "收藏",
  ).lines;
  const copy = page.locator(`.editor-row[data-id='${collected[0]}']`);
  await expect(
    copy.getByRole("textbox", { name: "备注", exact: true }),
  ).toHaveValue("原作的备注");
  const rows = await page.locator(".editor-row").count();
  await page.locator(".editor-row").last().hover();
  await page.getByRole("button", { name: "在下方插入台词" }).click();
  const written = page.locator(".editor-row").last();
  await written
    .getByRole("textbox", { name: "翻译", exact: true })
    .fill("只有中文，也应该保留");
  await written.getByRole("textbox", { name: "翻译", exact: true }).press("Enter");
  await expect(page.locator(".editor-row")).toHaveCount(rows + 1);
  await page.reload();
  await page.getByRole("button", { name: /^我的台词集/ }).click();
  await page.getByRole("button", { name: "切换台词集" }).click();
  await page.getByRole("button", { name: /^收藏/ }).click();
  await expect(page.locator(".editor-row")).toHaveCount(rows + 1);
  // The copy's note is its own: changing it leaves the original's alone.
  await copy
    .getByRole("textbox", { name: "备注", exact: true })
    .fill("只改收藏");
  await copy.getByRole("textbox", { name: "备注", exact: true }).blur();
  const data = await state(page);
  expect(data.collections[0].notes[id]).toBe("原作的备注");
  expect(
    data.collections.find((c: { name: string }) => c.name === "收藏").notes[
      collected[0]
    ],
  ).toBe("只改收藏");
});

test("new empty custom rows disappear, Chinese-only rows remain and Enter never inserts", async ({
  page,
}) => {
  await open(page);
  await page.getByRole("button", { name: /^我的台词集/ }).click();
  await page.getByRole("button", { name: "新建台词集", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "台词集名称" })).toBeFocused();
  await page.getByRole("button", { name: "＋ 写一句台词" }).click();
  await page.getByRole("textbox", { name: "台词", exact: true }).fill("自写");
  await page.getByRole("textbox", { name: "台词", exact: true }).press("Enter");
  await expect(page.locator(".editor-row")).toHaveCount(1);
  await page.locator(".editor-row").hover();
  await page.getByRole("button", { name: "在下方插入台词" }).click();
  await expect(page.locator(".editor-row")).toHaveCount(2);
  await expect(
    page.getByRole("textbox", { name: "台词", exact: true }).nth(1),
  ).toBeFocused();
  await page.getByRole("textbox", { name: "台词集名称" }).focus();
  await expect(page.locator(".editor-row")).toHaveCount(1);
});

test("line bar, stage progress, model picker and return to current record", async ({
  page,
}) => {
  await open(page);
  const records = await page.locator(".reading-line").evaluateAll((rows) =>
    rows.map((row) => ({
      id: (row as HTMLElement).dataset.id,
      index: (row as HTMLElement).dataset.index,
    })),
  );
  await page.getByRole("button", { name: "逐句模式", exact: true }).click();
  await expect(page.locator(".line-bar")).toHaveCount(1);
  const cell = page.getByRole("button", { name: /条对话：桂$/ }).nth(1);
  const index = Number(await cell.getAttribute("data-index"));
  const id = records.find((row) => Number(row.index) === index)!.id;
  await cell.click();
  await expect(page.locator(".stage-top")).toContainText(
    `第 ${index + 1} 条对话`,
  );
  await page.locator(".stage-slot.speaking .stage-portrait").click();
  await expect(page.locator(".avatar-rings")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "记录", exact: true }).click();
  await expect(page.locator(".stage")).toHaveCount(0);
  await expect(page.locator(`.reading-line[data-id='${id}']`)).toHaveClass(
    /search-hit/,
  );
});

test("mobile layout has no horizontal overflow and browser-local collections work", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  const box = await page.locator(".bubble").nth(1).boundingBox();
  expect(box!.width).toBeGreaterThan(150);
  await createFromSelection(page, "手机收藏");
  await page.getByRole("button", { name: "去编辑", exact: true }).click();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await expect(page.getByRole("textbox", { name: "台词集名称" })).toHaveValue(
    "手机收藏",
  );
});

test("search highlights results, opens original line and does not persist original text", async ({
  page,
}) => {
  await open(page);
  // Keep the search small and deterministic while exercising the real index.
  await page.getByRole("button", { name: "搜索台词", exact: true }).click();
  await page.getByRole("button", { name: /^只搜/ }).click();
  await page.getByRole("searchbox", { name: "搜索台词" }).fill("桂");
  await expect(page.locator(".search-result").first()).toBeVisible({
    timeout: 20000,
  });
  await expect(page.locator(".search-result mark").first()).toBeVisible();
  await page.locator(".search-result").first().click();
  await expect(page.locator(".modal")).toHaveCount(0);
  await expect(page.locator(".reading-line.search-hit")).toHaveCount(1);
  const data = await state(page);
  expect(data.userLines).toEqual([]);
  expect(data.collections[0]).not.toHaveProperty("lines");
});

test("off-stage pools stay stored and undoable but are absent from the editor menu", async ({
  page,
}) => {
  const catalog = await open(page);
  await grip(page, 0).click();
  await page.getByRole("button", { name: "台下", exact: true }).click();
  expect(
    (await state(page)).collections.find(
      (c: { type: string; lines?: string[] }) =>
        c.type === "pool" && c.lines?.length === 1,
    ).lines,
  ).toHaveLength(1);
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(page.locator(".selected")).toHaveCount(1);
  await page.getByRole("button", { name: /^我的台词集/ }).click();
  await page.getByRole("button", { name: "切换台词集" }).click();
  await expect(
    page
      .locator(".collection-menu .menu-item")
      .filter({ hasText: "的台下台词" }),
  ).toHaveCount(0);
  await expect(
    page.locator(".collection-menu .menu-heading"),
  ).not.toContainText(["台下台词"]);
  expect(
    (await state(page)).collections.filter(
      (c: { type: string }) => c.type === "pool",
    ),
  ).toHaveLength(catalog.length);
});

test("export, validated import and share round trip keep copies' origins", async ({
  page,
  browser,
}) => {
  await open(page);
  const originalId = await page
    .locator(".reading-line")
    .first()
    .getAttribute("data-id");
  await createFromSelection(page, "分享验证");
  await page.getByRole("button", { name: "去编辑", exact: true }).click();
  const copied = await page.locator(".editor-row").count();
  await page.locator(".editor-row").last().hover();
  await page.getByRole("button", { name: "在下方插入台词" }).click();
  const written = page.locator(".editor-row").last();
  await written
    .getByRole("textbox", { name: "台词", exact: true })
    .fill("自写台词");
  await written.getByRole("textbox", { name: "台词", exact: true }).press("Enter");
  await page.getByRole("button", { name: "分享", exact: true }).click();
  const link = await page
    .getByRole("textbox", { name: "台词集分享链接" })
    .inputValue();
  const context = await browser.newContext();
  const receiver = await context.newPage();
  await receiver.goto(link);
  await receiver
    .getByRole("button", { name: "导入台词集", exact: true })
    .click();
  // A shared collection lands on the home page, selected.
  await expect(
    receiver.getByRole("button", { name: "选择台词集" }),
  ).toHaveText("分享验证 ▾");
  const received = await state(receiver);
  expect(
    received.collections.find((c: { name: string }) => c.name === "分享验证")
      .lines,
  ).toHaveLength(copied + 1);
  await context.close();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "← 角色后台", exact: true }).click();
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "导出全部", exact: true }).click();
  const download = await pending;
  const backup = JSON.parse(await readFile((await download.path())!, "utf8"));
  // Every line is the collection's own: copies of the original plus one written.
  const shared = backup.collections.find(
    (c: { name: string }) => c.name === "分享验证",
  );
  expect(backup.userLines).toHaveLength(copied + 1);
  expect(
    backup.userLines.find((l: { id: string }) => l.id === shared.lines[0]),
  ).toMatchObject({ copiedFrom: originalId, origin: { uuid: originalId } });
  expect(backup.collections[0]).not.toHaveProperty("lines");
  await page.getByRole("button", { name: "导入", exact: true }).click();
  await page.locator("#import-file").setInputFiles({
    name: "backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(backup)),
  });
  await page.getByRole("button", { name: "确认导入", exact: true }).click();
  await expect(page.getByRole("button", { name: "选择台词集" })).toHaveText(
    "分享验证（导入） ▾",
  );
});

test("native dragging and chronological sort are undoable", async ({
  page,
}) => {
  await open(page);
  await grip(page, 0).click();
  await page
    .locator(".bubble")
    .nth(2)
    .click({ modifiers: ["Shift"] });
  await page.getByRole("button", { name: "＋台词集", exact: true }).click();
  await page.getByRole("textbox", { name: "新台词集名称" }).fill("排序");
  await page.getByRole("button", { name: "新建", exact: true }).click();
  await page.getByRole("button", { name: "去编辑", exact: true }).click();
  const ids = await page
    .locator(".editor-row")
    .evaluateAll((rows) => rows.map((row) => (row as HTMLElement).dataset.id));
  const transfer = await page.evaluateHandle(() => new DataTransfer());
  await transfer.evaluate(
    (data, id) => data.setData("text/plain", id!),
    ids[2],
  );
  await page
    .locator(".editor-row")
    .first()
    .dispatchEvent("drop", { dataTransfer: transfer });
  await expect(page.locator(".editor-row").first()).toHaveAttribute(
    "data-id",
    ids[2]!,
  );
  await page.getByRole("button", { name: "按原作排序", exact: true }).click();
  await expect(page.locator(".editor-row").first()).toHaveAttribute(
    "data-id",
    ids[0]!,
  );
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(page.locator(".editor-row").first()).toHaveAttribute(
    "data-id",
    ids[2]!,
  );
});

test("touch long press reveals metadata and supports avatar drag and swipe delete", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  await open(page);
  const cdp = await context.newCDPSession(page);
  const touch = async (
    type: "touchStart" | "touchMove" | "touchEnd",
    x: number,
    y: number,
  ) => {
    await cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x, y }],
    });
  };
  await page.locator(".bubble").first().scrollIntoViewIfNeeded();
  const bubble = (await page.locator(".bubble").first().boundingBox())!;
  await touch("touchStart", bubble.x + 20, bubble.y + 20);
  await page.waitForTimeout(500); // The product's documented 450 ms long press.
  await expect(page.locator(".line-area.peek")).toHaveCount(1);
  await touch("touchEnd", 0, 0);
  await expect(page.locator(".selected")).toHaveCount(0);
  await grip(page, 0).tap();
  await page.locator(".bubble").nth(1).tap();
  await page.getByRole("button", { name: "＋台词集", exact: true }).tap();
  await page.getByRole("textbox", { name: "新台词集名称" }).fill("触屏排序");
  await page.getByRole("button", { name: "新建", exact: true }).tap();
  await page.getByRole("button", { name: "去编辑", exact: true }).tap();
  const ids = await page
    .locator(".editor-row")
    .evaluateAll((rows) => rows.map((row) => (row as HTMLElement).dataset.id));
  const first = (await page
    .locator(".editor-row .avatar")
    .first()
    .boundingBox())!;
  const second = (await page.locator(".editor-row").nth(1).boundingBox())!;
  await touch("touchStart", first.x + 15, first.y + 15);
  await page.waitForTimeout(500);
  await touch("touchMove", second.x + 25, second.y + second.height - 15);
  await touch("touchEnd", 0, 0);
  await expect(page.locator(".editor-row").first()).toHaveAttribute(
    "data-id",
    ids[1]!,
  );
  const row = (await page.locator(".editor-row").first().boundingBox())!;
  await touch("touchStart", row.x + row.width - 30, row.y + 30);
  await touch("touchMove", row.x + row.width - 140, row.y + 30);
  await touch("touchEnd", 0, 0);
  await expect(page.locator(".editor-row.swiped .swipe-delete")).toBeVisible();
  await context.close();
});

test("episode one can skip its final unlabeled block, revisit it, and proceed to episode two", async ({
  page,
}) => {
  await open(page);
  await page.getByLabel("跳到集数", { exact: true }).selectOption("1");
  await expect(page.locator(".episode-divider")).toContainText("第 1 集");
  await page.getByRole("button", { name: "逐句模式", exact: true }).click();
  const ticks = page.locator(".line-tick");
  await expect(ticks).toHaveCount(474);
  await ticks.nth(398).click();
  await expect(page.locator(".dialogue-box .ja")).toContainText("その笠");
  const skip = page.getByRole("button", {
    name: "跳过未标注对白",
    exact: true,
  });
  await expect(skip).toBeEnabled();
  await skip.click();
  await expect(
    page.getByRole("heading", { name: "第 1 集结束", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".line-tick.past")).toHaveCount(474);
  await expect(page.locator(".line-progress-label")).toContainText(
    "已结束 · 共 474 条对话",
  );
  await page.getByRole("button", { name: "上一句", exact: true }).click();
  await expect(page.locator(".dialogue-box .ja")).toContainText("後半へ続く");
  await ticks.nth(398).click();
  await skip.click();
  await page
    .locator(".stage-ending")
    .getByRole("button", { name: "下一集", exact: true })
    .click();
  await expect(page.getByLabel("跳到集数", { exact: true })).toHaveValue("2");
  await expect(page.locator(".stage-ending")).toHaveCount(0);
  await expect(ticks).toHaveCount(434);
  await expect(page.locator(".line-progress-label")).toContainText(
    "第 1 / 434 条对话",
  );
});
