import { expect, test, type Page } from "@playwright/test";

// Editing in place in text mode (FRONTEND_DESIGN_V2 §3.5).
const KEY = "whosayswhat.reader.v2";
const saved = (page: Page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), KEY);

async function collection(page: Page, lines: [string, string, string][]) {
  await page.goto("/#/read");
  await expect(page.locator(".reading-line").first()).toBeVisible();
  await page.evaluate(
    ({ key, lines }) => {
      const data = JSON.parse(localStorage.getItem(key)!);
      data.userLines.push(
        ...lines.map(([id, speaker, ja]) => ({
          id,
          kind: "dialogue",
          speakerIds: [speaker],
          ja,
          zh: "",
          source: "custom",
        })),
      );
      data.collections.push({
        id: "mine",
        name: "编辑测试",
        type: "user",
        lines: lines.map(([id]) => id),
        notes: {},
        display: { ja: true, zh: true, note: true },
      });
      data.settings.collectionId = "mine";
      localStorage.setItem(key, JSON.stringify(data));
    },
    { key: KEY, lines },
  );
  await page.reload();
}
// The line being edited: dialogue or a self-written annotation.
const editing = (page: Page) =>
  page.locator(".reading-line.editing, .annotation-line.editing");
const field = (page: Page, name: string) =>
  editing(page).getByRole("textbox", { name, exact: true });

test("a click edits a line in place; Enter adds the other party's line; Backspace and Esc", async ({
  page,
}) => {
  await collection(page, [
    ["U_a", "gintama:katsura", "攘夷だ"],
    ["U_b", "gintama:takasugi", "壊すだけだ"],
  ]);
  await page.locator('.reading-line[data-id="U_a"] .bubble').click();
  await expect(editing(page)).toHaveAttribute("data-id", "U_a");
  await expect(field(page, "台词")).toBeFocused();
  await expect(field(page, "台词")).toHaveValue("攘夷だ");
  await field(page, "台词").fill("攘夷がJOY");
  await field(page, "备注").fill("桂的口头禅");
  let data = await saved(page);
  expect(data.userLines.find((l: { id: string }) => l.id === "U_a").ja).toBe("攘夷がJOY");
  expect(data.collections.at(-1).notes).toEqual({ U_a: "桂的口头禅" });

  // Enter: a new line below, said by the other party (after main 桂: 高杉).
  await field(page, "备注").press("Enter");
  await expect(page.locator(".reading-line")).toHaveCount(3);
  await expect(field(page, "台词")).toBeFocused();
  await expect(field(page, "台词")).toHaveValue("");
  data = await saved(page);
  const added = data.collections.at(-1).lines[1];
  expect(data.userLines.find((l: { id: string }) => l.id === added).speakerIds).toEqual([
    "gintama:takasugi",
  ]);
  // Enter on an empty line adds nothing; Backspace deletes it and goes back.
  await field(page, "台词").press("Enter");
  await expect(page.locator(".reading-line")).toHaveCount(3);
  await field(page, "台词").press("Backspace");
  await expect(page.locator(".reading-line")).toHaveCount(2);
  await expect(editing(page)).toHaveAttribute("data-id", "U_a");
  await expect(field(page, "台词")).toBeFocused();

  // Esc: stop editing and select this line.
  await page.keyboard.press("Escape");
  await expect(editing(page)).toHaveCount(0);
  await expect(page.locator(".selection-count")).toHaveText("已选 1 句");
  // In selection mode a click selects instead of editing.
  await page.locator('.reading-line[data-id="U_b"] .bubble').click();
  await expect(page.locator(".selection-count")).toHaveText("已选 2 句");
  await expect(editing(page)).toHaveCount(0);
  await page.getByRole("button", { name: "完成", exact: true }).click();

  // ＋ in the margin inserts an empty line; leaving it empty removes it.
  await page.locator('.reading-line[data-id="U_b"]').hover();
  await page
    .locator('.reading-line[data-id="U_b"]')
    .getByRole("button", { name: "在下方插入台词", exact: true })
    .click();
  await expect(page.locator(".reading-line")).toHaveCount(3);
  await page.mouse.click(5, 500);
  await expect(editing(page)).toHaveCount(0);
  await expect(page.locator(".reading-line")).toHaveCount(2);
  expect((await saved(page)).userLines).toHaveLength(2);
});

test("an empty collection offers ＋; the original edits only notes", async ({
  page,
}) => {
  await collection(page, []);
  await page.getByRole("button", { name: "添加第一句台词", exact: true }).click();
  await expect(field(page, "台词")).toBeFocused();
  await field(page, "台词").fill("最初の一言");
  await page.mouse.click(5, 500);
  await expect(page.locator(".reading-line .bubble")).toContainText("最初の一言");
  const data = await saved(page);
  expect(data.userLines.find((l: { ja: string }) => l.ja === "最初の一言").speakerIds).toEqual([
    "gintama:katsura",
  ]);

  // The original: the text stays read-only, the note can change.
  await page.evaluate((key) => {
    const data = JSON.parse(localStorage.getItem(key)!);
    data.settings.collectionId = "orig";
    localStorage.setItem(key, JSON.stringify(data));
  }, KEY);
  await page.reload();
  const first = page.locator(".reading-line").first();
  const id = await first.getAttribute("data-id");
  await first.locator(".bubble").click();
  await expect(editing(page)).toContainText("原作台词 · 可修改备注、模型与状态");
  await expect(field(page, "台词")).toHaveCount(0);
  await expect(field(page, "备注")).toBeFocused();
  await field(page, "备注").fill("原作的备注");
  expect((await saved(page)).collections[0].notes[id!]).toBe("原作的备注");
  await expect(
    editing(page).getByRole("button", { name: "在下面加一句" }),
  ).toHaveCount(0);
});

test("the toolbar sets speaker, source and kind; Tab cycles an empty line; 移除 undoes", async ({
  page,
}) => {
  await collection(page, [
    ["U_a", "gintama:katsura", "攘夷だ"],
    ["U_b", "gintama:takasugi", "壊すだけだ"],
  ]);
  const line = (id: string) =>
    page.evaluate(
      ({ key, id }) =>
        JSON.parse(localStorage.getItem(key)!).userLines.find(
          (l: { id: string }) => l.id === id,
        ),
      { key: KEY, id },
    );
  const toolbar = () => editing(page).locator(".line-toolbar");
  await page.locator('.reading-line[data-id="U_a"] .bubble').click();
  await expect(toolbar().getByRole("button", { name: "台词", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(toolbar().getByRole("button", { name: "桂", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  // A speaker chip moves the line to that side.
  await toolbar().getByRole("button", { name: "高杉", exact: true }).click();
  await expect(editing(page)).toHaveClass(/other-side/);
  expect((await line("U_a")).speakerIds).toEqual(["gintama:takasugi"]);
  await expect(field(page, "台词")).toBeFocused();
  await toolbar().getByRole("button", { name: "未标注", exact: true }).click();
  expect((await line("U_a")).speakerIds).toEqual([]);
  // 来源 ▾: 「动画原作」 is not offered for a line written by hand.
  await toolbar().getByRole("button", { name: "来源：原创" }).click();
  await expect(page.locator(".source-menu")).not.toContainText("动画原作");
  await page.locator(".source-menu").getByRole("button", { name: "漫画" }).click();
  expect((await line("U_a")).source).toBe("manga");
  // 注记: centred, no speaker, no note; 台词: a speaker again by the default rule.
  await toolbar().getByRole("button", { name: "注记", exact: true }).click();
  await expect(page.locator(".annotation-line.editing")).toHaveCount(1);
  await expect(field(page, "备注")).toHaveCount(0);
  expect(await line("U_a")).toMatchObject({ kind: "annotation", speakerIds: [] });
  await toolbar().getByRole("button", { name: "台词", exact: true }).click();
  expect(await line("U_a")).toMatchObject({
    kind: "dialogue",
    speakerIds: ["gintama:katsura"],
  });

  // Tab in an empty line: main, the other cast member, 注记, main again.
  await field(page, "台词").press("Enter");
  const added = (await saved(page)).collections.at(-1).lines[1];
  expect((await line(added)).speakerIds).toEqual(["gintama:takasugi"]);
  await field(page, "台词").press("Tab");
  expect(await line(added)).toMatchObject({ kind: "annotation", speakerIds: [] });
  await field(page, "台词").press("Tab");
  expect((await line(added)).speakerIds).toEqual(["gintama:katsura"]);
  await field(page, "台词").press("Tab");
  expect((await line(added)).speakerIds).toEqual(["gintama:takasugi"]);
  // In a line with text, Tab is left alone.
  await field(page, "台词").fill("一言");
  await field(page, "台词").press("Tab");
  expect((await line(added)).speakerIds).toEqual(["gintama:takasugi"]);

  // 移除 deletes the line; 撤销 puts it back.
  await page.locator(`.reading-line[data-id="${added}"] .bubble`).click();
  await toolbar().getByRole("button", { name: "移除", exact: true }).click();
  await expect(page.locator(`.reading-line[data-id="${added}"]`)).toHaveCount(0);
  expect(await line(added)).toBeUndefined();
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(page.locator(`.reading-line[data-id="${added}"]`)).toHaveCount(1);
});

test("Aa keeps one language on; with 原文 off a line edits only its Chinese", async ({
  page,
}) => {
  await collection(page, [["U_a", "gintama:katsura", "攘夷だ"]]);
  await page.getByRole("button", { name: "显示设置" }).click();
  await page.getByRole("switch", { name: "原文" }).click();
  await page.getByRole("switch", { name: "翻译" }).click();
  await expect(page.locator("#toast")).toContainText("至少显示一种语言");
  await expect(page.getByRole("switch", { name: "翻译" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await page.keyboard.press("Escape");
  await page.locator('.reading-line[data-id="U_a"] .bubble').click();
  await expect(field(page, "台词")).toHaveCount(0);
  await expect(field(page, "翻译")).toBeFocused();
});

test("the header renames, sorts and shares; ⋯ exports and deletes; ⋮⋮ drags to reorder", async ({
  page,
}) => {
  await collection(page, [
    ["U_a", "gintama:katsura", "二つ目"],
    ["U_b", "gintama:takasugi", "一つ目"],
    ["U_c", "gintama:katsura", "書き足し"],
  ]);
  await page.evaluate((key) => {
    const data = JSON.parse(localStorage.getItem(key)!);
    const at = (id: string, start: number) =>
      (data.userLines.find((l: { id: string }) => l.id === id).origin = {
        uuid: `orig-${id}`,
        episode: 1,
        start_ms: start,
        end_ms: start + 1,
      });
    at("U_a", 20);
    at("U_b", 10);
    data.collections.at(-1).notes = { U_a: "私人备注" };
    localStorage.setItem(key, JSON.stringify(data));
  }, KEY);
  await page.reload();
  const order = () =>
    page
      .locator(".reading-line")
      .evaluateAll((rows) => rows.map((row) => (row as HTMLElement).dataset.id));

  // Title: edited in place; an empty name becomes 未命名台词集.
  const title = page.getByRole("textbox", { name: "台词集名称", exact: true });
  await expect(title).toHaveValue("编辑测试");
  await title.fill("新名字");
  await title.press("Enter");
  expect((await saved(page)).collections.at(-1).name).toBe("新名字");
  await title.fill(" ");
  await title.press("Enter");
  await expect(title).toHaveValue("未命名台词集");
  await expect(page.locator(".reader-subtitle")).toContainText(
    "3 句 · 拖动排序，点文字直接编辑",
  );

  // ⋮⋮ drags a line: dropped on the top half of U_a, U_c goes before it.
  const transfer = await page.evaluateHandle(() => new DataTransfer());
  await transfer.evaluate((data) => data.setData("text/plain", "U_c"));
  await page
    .locator('.reading-line[data-id="U_a"]')
    .dispatchEvent("drop", { dataTransfer: transfer, clientY: 0 });
  expect(await order()).toEqual(["U_c", "U_a", "U_b"]);
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect.poll(order).toEqual(["U_a", "U_b", "U_c"]);
  await expect(
    page.locator('.reading-line[data-id="U_a"]').getByRole("button", { name: "选择台词", exact: true }),
  ).toHaveAttribute("draggable", "true");

  // 按原作排序: by place in the original; U_c, with none, stays after U_b.
  await page.locator(".reader-subtitle").getByRole("button", { name: "按原作排序" }).click();
  await expect.poll(order).toEqual(["U_b", "U_c", "U_a"]);
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect.poll(order).toEqual(["U_a", "U_b", "U_c"]);

  // 分享: a link, without private notes.
  await page.locator(".reader-subtitle").getByRole("button", { name: "分享" }).click();
  await expect(page.locator(".share-panel")).toContainText("不含私人备注");
  await expect(page.getByRole("textbox", { name: "台词集分享链接" })).toHaveValue(
    /#collection=/,
  );
  await page.keyboard.press("Escape");

  // ⋯: export this collection, and delete it.
  await page.getByRole("button", { name: "更多", exact: true }).click();
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "导出这个台词集", exact: true }).click();
  expect((await pending).suggestedFilename()).toBe("collection-mine.json");
  await page.getByRole("button", { name: "更多", exact: true }).click();
  await page.locator(".collection-actions").getByRole("button", { name: "删除台词集" }).click();
  await page.locator(".modal").getByRole("button", { name: "删除台词集" }).click();
  // Back on the home page, with 原作台词 selected.
  await expect(page.locator(".home")).toBeVisible();
  await expect(page.getByRole("button", { name: "选择台词集" })).toHaveText("原作台词 ▾");
  expect((await saved(page)).collections.some((c: { id: string }) => c.id === "mine")).toBe(
    false,
  );
  // 撤销 restores the collection and its selection.
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(page.getByRole("button", { name: "选择台词集" })).toHaveText("未命名台词集 ▾");
});
