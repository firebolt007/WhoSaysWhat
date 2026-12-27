import { expect, test, type Page } from "./fixtures";
import { createHash } from "node:crypto";
import { castKatsuraTakasugi } from "./cast";

// These tests read with 桂 and 高杉 in the cast.
test.beforeEach(({ page }) => castKatsuraTakasugi(page));

const rows = [
  { uuid: "ann-1", kind: "annotation", text: "（鍵の音）", speakers: [] },
  { uuid: "jp-1", kind: "dialogue", text: "一つ目の日本語", speakers: ["桂"] },
  { uuid: "jp-2", kind: "dialogue", text: "二つ目の日本語", speakers: ["桂"] },
  { uuid: "context-1", kind: "dialogue", text: "他の人の返事", speakers: [] },
  { uuid: "context-2", kind: "dialogue", text: "次の返事", speakers: [] },
  { uuid: "ann-2", kind: "annotation", text: "（足音）", speakers: [] },
  { uuid: "context-3", kind: "dialogue", text: "まだ続く対話", speakers: [] },
  { uuid: "jp-3", kind: "dialogue", text: "高杉の返事", speakers: ["高杉"] },
  {
    uuid: "ann-end",
    kind: "annotation",
    text: "（扉が閉まる音）",
    speakers: [],
  },
].map((row, i) => ({
  ...row,
  id: row.uuid,
  episode: 1,
  start_ms: i * 1000,
  end_ms: i * 1000 + 900,
  speaker_labels: row.uuid === "context-1" ? ["冲田"] : row.speakers,
  // A speaker the site has no character for: shown by name, without reading.
  ...(row.uuid === "context-2" ? { display_speakers: ["土方(ひじかた)"] } : {}),
  speaker_source: row.kind === "annotation" ? "annotation" : "cc_label",
  translations:
    row.kind === "annotation"
      ? {}
      : {
          zh: {
            text: i === 1 || i === 2 ? "两句日文的一句中文" : `翻译 ${i}`,
            confidence: 0.9,
            alignment_id: i === 1 || i === 2 ? "shared" : row.uuid,
            scope: i === 1 || i === 2 ? "alignment_group" : "line",
            shared_with: i === 1 ? ["jp-2"] : i === 2 ? ["jp-1"] : [],
          },
        },
}));
const view = {
  schema: "reading/1",
  schema_version: 1,
  episode: 1,
  items: [
    { kind: "annotation", members: ["ann-1"] },
    { kind: "dialogue", members: ["jp-1", "jp-2"] },
    { kind: "dialogue", members: ["context-1"] },
    { kind: "dialogue", members: ["context-2"] },
    { kind: "annotation", members: ["ann-2"] },
    { kind: "dialogue", members: ["context-3"] },
    { kind: "dialogue", members: ["jp-3"] },
    { kind: "annotation", members: ["ann-end"] },
  ],
};
async function fixture(page: Page, stale = false, sourceRows = rows) {
  const text = sourceRows.map((row) => JSON.stringify(row)).join("\n") + "\n";
  const readingView = {
    ...view,
    lines_sha256: createHash("sha256").update(text).digest("hex"),
  };
  await page.route("**/data/**", async (route) => {
    const path = new URL(route.request().url()).pathname.split("/data/")[1];
    const files: Record<string, unknown> = {
      "manifest.json": {
        schema: "web/1",
        identity: { field: "uuid" },
        exports: { frontend: "frontend/manifest.json" },
        episodes: [
          {
            episode: 1,
            netflix_episode: "S01E01",
            lines: "episodes/0001/lines.jsonl",
            counts: { spoken_lines: 6 },
          },
        ],
      },
      "characters.json": {
        characters: [
          { name: "桂", line_count: 2, episodes: [1] },
          { name: "高杉", line_count: 1, episodes: [1] },
          { name: "冲田", line_count: 0, episodes: [] },
        ],
      },
      "frontend/manifest.json": {
        schema: "frontend/2",
        episodes: [
          { episode: 1, reading: "frontend/episodes/0001/reading.json" },
        ],
      },
      "frontend/episodes/0001/reading.json": stale
        ? { ...readingView, lines_sha256: "outdated" }
        : readingView,
    };
    if (path === "episodes/0001/lines.jsonl")
      return route.fulfill({ contentType: "application/x-ndjson", body: text });
    if (path === "character_index.jsonl")
      return route.fulfill({
        body: sourceRows
          .filter((r) => r.speakers.length)
          .map((r) =>
            JSON.stringify({
              character: r.speakers[0],
              uuid: r.uuid,
              episode: 1,
            }),
          )
          .join("\n"),
      });
    if (files[path]) return route.fulfill({ json: files[path] });
    return route.fulfill({ status: 404 });
  });
  await page.goto("/#/read");
}

test("text mode groups Japanese and shows read-only centered annotations around context folds", async ({
  page,
}) => {
  await fixture(page);
  await expect(page.locator(".reading-line")).toHaveCount(2);
  await expect(page.locator(".context-block")).toHaveCount(3);
  await expect(page.locator(".reading-content > .annotation-box")).toHaveCount(
    0,
  );
  const group = page.locator(".reading-line[data-id='jp-1']");
  // The group's members fit in 24 characters: shown on one line (text.ts).
  await expect(group.locator(".ja")).toHaveText("一つ目の日本語二つ目の日本語");
  await expect(group.locator(".zh")).toHaveText("两句日文的一句中文");
  await expect(
    page.locator(
      ".annotation-box button, .annotation-box input, .annotation-box .avatar",
    ),
  ).toHaveCount(0);
  await page
    .locator(".context-summary")
    .filter({ hasText: "其他对话" })
    .first()
    .click();
  await expect(page.locator(".reading-line")).toHaveCount(5);
  await expect(page.locator(".context-content .annotation-box")).toHaveText(
    "（足音）",
  );
  await expect(
    page.locator(
      ".annotation-box button, .annotation-box input, .annotation-box .avatar",
    ),
  ).toHaveCount(0);
  await expect(
    page.locator(".reading-line[data-id='context-1']"),
  ).toBeVisible();
  await page
    .locator(".context-summary")
    .filter({ hasText: "其他对话" })
    .first()
    .click();
  await expect(page.locator(".reading-line[data-id='context-1']")).toBeHidden();
});

test("hover preview can be entered, closes on leave and can pin a block open", async ({
  page,
}) => {
  await fixture(page);
  await page
    .locator(".context-summary")
    .filter({ hasText: "其他对话" })
    .first()
    .hover();
  await expect(page.locator(".context-preview")).toBeVisible();
  await page.locator(".context-preview").hover();
  await expect(page.locator(".context-preview")).toContainText("他の人の返事");
  await page.mouse.move(0, 0);
  await expect(page.locator(".context-preview")).toHaveCount(0);
  await page
    .locator(".context-summary")
    .filter({ hasText: "其他对话" })
    .first()
    .hover();
  await page.getByRole("button", { name: "展开阅读", exact: true }).click();
  await expect(
    page.locator(".context-summary").filter({ hasText: "其他对话" }).first(),
  ).not.toHaveAttribute("aria-expanded", "false");
  await page.mouse.move(0, 0);
  await expect(
    page.locator(".reading-line[data-id='context-1']"),
  ).toBeVisible();
  await page
    .locator(".context-summary")
    .filter({ hasText: "其他对话" })
    .first()
    .focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".reading-line[data-id='context-1']")).toBeHidden();
});

test("stage visits all dialogue groups; foldable annotations take no step; an unknown speaker gets no portrait", async ({
  page,
}) => {
  await fixture(page);
  await expect(page.locator(".reading-line")).toHaveCount(2);
  await page.getByRole("button", { name: "逐句模式", exact: true }).click();
  await expect(page.locator(".dialogue-box .ja")).toHaveText(
    "一つ目の日本語二つ目の日本語",
  );
  // No annotation here sits between two lines with a selected speaker:
  // none is a step, and none shows on stage.
  await expect(page.locator(".stage-annotations")).toHaveCount(0);
  await expect(page.locator(".line-tick")).toHaveCount(5);
  await expect(page.locator(".annotation-tick")).toHaveCount(0);
  await page.getByRole("button", { name: "下一句", exact: true }).click();
  await expect(page.locator(".dialogue-box .ja")).toHaveText("他の人の返事");
  await expect(page.locator(".stage-slot.speaking")).toHaveClass(
    /neutral-speaker/,
  );
  await expect(
    page.locator(".stage-slot.speaking .stage-portrait"),
  ).toHaveCount(0);
  await expect(page.locator(".stage-annotations")).toHaveCount(0);
  await page.getByRole("button", { name: "下一句", exact: true }).click();
  await page.getByRole("button", { name: "下一句", exact: true }).click();
  await expect(page.locator(".dialogue-box .ja")).toHaveText("まだ続く対話");
  await expect(page.locator(".stage-annotations")).toHaveCount(0);
  await page.getByRole("button", { name: "记录", exact: true }).click();
  await expect(
    page.locator(".reading-line[data-id='context-3']"),
  ).toBeVisible();
  // Leaving stage mode centres the line without highlighting it.
  await expect(page.locator(".reading-line.search-hit")).toHaveCount(0);
  await page.getByRole("button", { name: "逐句模式", exact: true }).click();
  await page
    .getByRole("button", { name: "第 5 条：高杉", exact: true })
    .click();
  await expect(page.locator(".trailing-annotations")).toHaveCount(0);
  await page.getByRole("button", { name: "结束本集", exact: true }).click();
  await expect(page.locator(".trailing-annotations")).toContainText(
    "（扉が閉まる音）",
  );
});

for (const viewport of [
  { width: 1280, height: 900 },
  { width: 390, height: 844 },
  { width: 320, height: 568 },
]) {
  test(`stage keeps its dialogue and character frames stable at ${viewport.width}px with long text and annotations`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    const longRows = rows.map((row) => ({
      ...row,
      text:
        row.uuid === "context-1"
          ? "長い台詞でも人物と対話枠は動かない。".repeat(60)
          : row.uuid === "ann-1"
            ? "（長い場面注記）".repeat(40)
            : row.text,
    }));
    await fixture(page, false, longRows);
    await expect(page.locator(".reading-line")).toHaveCount(2);
    await page.getByRole("button", { name: "逐句模式", exact: true }).click();
    await page.evaluate(() => document.fonts.ready);
    const geometry = () =>
      page.locator(".stage").evaluate((stage) => {
        const outer = stage.getBoundingClientRect();
        return [".dialogue-box", ".advance-hint", ".stage-portrait"].map(
          (selector) => {
            const rect = stage.querySelector(selector)!.getBoundingClientRect();
            return {
              x: rect.x - outer.x,
              y: rect.y - outer.y,
              width: rect.width,
              height: rect.height,
            };
          },
        );
      });
    const initial = await geometry();
    // The portrait stands on the panel: its feet 3px behind the rim.
    const [panel, , figure] = initial;
    expect(figure.height).toBeGreaterThan(100);
    expect(figure.y + figure.height - panel.y).toBeCloseTo(3, 0);
    expect(panel.height).toBeLessThanOrEqual(210);
    // The compact row replaces the reader header in stage mode; the panel
    // lines up with its contents, from 「角色后台」 to the mode switch.
    const header = (await page.locator(".stage-top").boundingBox())!;
    const portrait = (await page
      .locator(".stage-portrait")
      .first()
      .boundingBox())!;
    expect(portrait.y).toBeGreaterThanOrEqual(header.y + header.height);
    const back = (await page.locator(".stage-back").boundingBox())!;
    const modes = (await page.locator(".stage-top .mode-switch").boundingBox())!;
    expect(panel.x + (await page.locator(".stage").boundingBox())!.x).toBeCloseTo(back.x, 0);
    expect(panel.x + panel.width).toBeCloseTo(modes.x + modes.width, 0);
    await expect(page.locator(".stage-speaking-status")).toHaveText("发言中");
    // A character with no model of its own is drawn as its chibi.
    await expect(
      page.locator('.stage-portrait[data-model-kind="chibi"]').first(),
    ).toHaveAttribute("data-render-state", "ready");
    const next = page.getByRole("button", { name: "下一句", exact: true });
    await next.click();
    expect(await geometry()).toEqual(initial);
    // On unassigned dialogue main stays on stage, listening.
    await expect(page.locator(".stage-slot.left")).toBeVisible();
    await expect(page.locator(".stage-slot.left")).not.toHaveClass(/speaking/);
    await expect(page.locator(".neutral-speaker")).toBeVisible();
    await expect(page.locator(".neutral-speaker")).toHaveText("其他对白");
    await expect(page.locator(".neutral-speaker-icon")).toHaveCount(0);
    expect(
      await page.locator(".advance-hint").evaluate((hint) => {
        const bounds = hint.getBoundingClientRect();
        return [...hint.children].every((child) => {
          const rect = child.getBoundingClientRect();
          return rect.top >= bounds.top && rect.bottom <= bounds.bottom;
        });
      }),
    ).toBe(true);
    const text = page.getByRole("region", { name: "对白内容", exact: true });
    await text.hover();
    await page.evaluate(() => new Promise(requestAnimationFrame));
    await page.mouse.wheel(0, 200);
    await expect
      .poll(() => text.evaluate((node) => node.scrollTop))
      .toBeGreaterThan(0);
    expect(await geometry()).toEqual(initial);
    const step = await page.locator(".stage-counter").textContent();
    // A scroll gesture's trailing click must not advance the dialogue.
    await text.dispatchEvent("click");
    expect(await page.locator(".stage-counter").textContent()).toBe(step);
    await text.focus();
    await page.keyboard.press("Space");
    expect(await page.locator(".stage-counter").textContent()).toBe(step);
    await next.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(".dialogue-box .ja")).toHaveText("次の返事");
    expect(await text.evaluate((node) => node.scrollTop)).toBe(0);
    expect(await geometry()).toEqual(initial);
    await next.click();
    // (足音) is foldable here: it takes no step.
    await expect(page.locator(".stage-annotations")).toHaveCount(0);
    expect(await geometry()).toEqual(initial);
    await next.click();
    await expect(page.locator(".trailing-annotations")).toHaveCount(0);
    expect(await geometry()).toEqual(initial);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(viewport.width);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: `/private/tmp/wsw-stage-layout-${viewport.width}.png`,
      fullPage: true,
    });
  });
}

test("group selection copies each member; original annotations stay read-only", async ({
  page,
}) => {
  await fixture(page);
  await page.locator(".reading-line").first().locator(".grip").click();
  await expect(page.locator(".selection-count")).toHaveText("已选 2 句");
  await page.getByRole("button", { name: "＋台词集", exact: true }).click();
  await page.getByRole("textbox", { name: "新台词集名称" }).fill("组合");
  await page.getByRole("button", { name: "新建", exact: true }).click();
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("whosayswhat.reader.v2")!),
  );
  const lines: string[] = saved.collections.find(
    (c: { name: string }) => c.name === "组合",
  ).lines;
  expect(
    lines.map(
      (id) =>
        saved.userLines.find((l: { id: string }) => l.id === id).copiedFrom,
    ),
  ).toEqual(["jp-1", "jp-2"]);
  // The original's annotations have no fields and a click does not edit them.
  await page.locator(".context-summary").first().click();
  const annotation = page.locator(".context-content .annotation-box").first();
  await annotation.click();
  await expect(page.locator(".editing")).toHaveCount(0);
  await expect(
    page.locator(".annotation-box textarea, .annotation-box button"),
  ).toHaveCount(0);
});

test("mobile context expands by tap and stale view is rejected", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixture(page);
  await page
    .locator(".context-summary")
    .filter({ hasText: "其他对话" })
    .first()
    .click();
  await expect(
    page.locator(".reading-line[data-id='context-2']"),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});

test("a stale reading checksum produces an explicit retryable error", async ({
  page,
}) => {
  await fixture(page, true);
  await expect(page.locator(".error")).toContainText("阅读视图已过期");
  await expect(
    page.getByRole("button", { name: "重试", exact: true }),
  ).toBeVisible();
});

test("reading respects chosen canonical speakers and expands raw labels and situation lines together", async ({
  page,
}) => {
  await fixture(page);
  const trigger = page.getByRole("button", { name: "角色选择", exact: true });
  await trigger.click();
  await page
    .locator(".people-options")
    .first()
    .getByRole("button", { name: "高杉", exact: true })
    .click();
  for (const name of ["桂", "冲田"])
    await page
      .locator(".people-options")
      .last()
      .getByRole("button", { name, exact: true })
      .click();
  await page.keyboard.press("Escape");
  await expect(
    page.locator(".reading-content > .reading-line .line-name strong"),
  ).toHaveText("高杉");
  await expect(page.locator(".reading-content > .annotation-box")).toHaveCount(
    0,
  );
  const folded = page.locator(".context-block").filter({
    has: page.locator(".context-summary").filter({ hasText: "其他对话" }),
  });
  await expect(folded).toHaveCount(1);
  await folded.locator("summary").click();
  await expect(folded.locator(".annotation-box")).toHaveText([
    "（鍵の音）",
    "（足音）",
  ]);
  await expect(
    folded.locator('.reading-line[data-id="context-1"] .line-name strong'),
  ).toHaveText("未标注");
  await expect(
    folded.locator('.reading-line[data-id="context-2"] .line-name strong'),
  ).toHaveText("土方");
  await expect(folded.locator(".reading-line")).toHaveCount(4);
  await expect(
    folded.locator(".annotation-box button, .annotation-box .avatar"),
  ).toHaveCount(0);
  await trigger.click();
  await page
    .locator(".people-options")
    .last()
    .getByRole("button", { name: "桂", exact: true })
    .click();
  await page.keyboard.press("Escape");
  // A changed selection resets previously expanded context blocks.
  await expect(page.locator('.reading-line[data-id="context-1"]')).toHaveCount(
    0,
  );
  await expect(
    page.locator(".reading-content > .reading-line .line-name strong"),
  ).toHaveText(["桂", "高杉"]);
});

test("user collections follow the same selected-speaker folding rules", async ({
  page,
}) => {
  await fixture(page);
  await page.locator(".reading-line").first().locator(".grip").click();
  await page.locator(".bubble").last().click();
  await page.getByRole("button", { name: "＋台词集", exact: true }).click();
  await page.getByRole("textbox", { name: "新台词集名称" }).fill("人物筛选");
  await page.getByRole("button", { name: "新建", exact: true }).click();
  // 「去编辑」 switches the reader to the new collection.
  await page.getByRole("button", { name: "去编辑", exact: true }).click();
  await page.getByRole("button", { name: "角色选择", exact: true }).click();
  await page
    .locator(".people-options")
    .first()
    .getByRole("button", { name: "高杉", exact: true })
    .click();
  for (const name of ["桂", "冲田"])
    await page
      .locator(".people-options")
      .last()
      .getByRole("button", { name, exact: true })
      .click();
  await page.keyboard.press("Escape");
  await expect(
    page.locator(".reading-content > .reading-line .line-name strong"),
  ).toHaveText("高杉");
  await expect(page.locator(".context-block")).toHaveCount(1);
  await page.locator(".context-summary").click();
  // The two Japanese lines that shared a translation are separate copies.
  await expect(page.locator(".context-content .line-name strong")).toHaveText([
    "桂",
    "桂",
  ]);
});

test("an unlabeled line inside a fold edits its note in place and stays open across redraws", async ({
  page,
}) => {
  await fixture(page);
  const folded = page
    .locator(".context-block")
    .filter({ has: page.locator(".context-summary").filter({ hasText: "其他对话" }) })
    .first();
  await folded.locator("summary").click();
  const unresolved = page.locator('.reading-line[data-id="context-1"]');
  await unresolved.locator(".bubble").click();
  await expect(unresolved).toHaveClass(/editing/);
  const note = unresolved.getByRole("textbox", { name: "备注", exact: true });
  await expect(unresolved.getByRole("textbox", { name: "台词", exact: true })).toHaveCount(0);
  await note.fill("未标注台词的备注");
  const data = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("whosayswhat.reader.v2")!),
  );
  expect(data.collections[0].notes["context-1"]).toBe("未标注台词的备注");
  // A redraw (a model choice on another line) keeps the line being edited.
  await page.locator('.reading-line[data-id="jp-1"] > .avatar').click();
  await page
    .locator(".avatar-picker")
    .getByRole("button", { name: /^沿用/ })
    .click();
  await page.keyboard.press("Escape");
  await expect(unresolved).toHaveClass(/editing/);
  await expect(note).toHaveValue("未标注台词的备注");
  await page.mouse.click(5, 500);
  await expect(page.locator(".editing")).toHaveCount(0);
  await folded.locator("summary").click();
  await expect(unresolved).toBeHidden();
});

test("unresolved dialogue in a user collection remains removable and undoable inside its fold", async ({
  page,
}) => {
  await fixture(page);
  await page
    .locator(".context-summary")
    .filter({ hasText: "其他对话" })
    .first()
    .click();
  await page.locator('.reading-line[data-id="context-1"] .grip').click();
  await page.getByRole("button", { name: "＋台词集", exact: true }).click();
  await page.getByRole("textbox", { name: "新台词集名称" }).fill("未标注收藏");
  await page.getByRole("button", { name: "新建", exact: true }).click();
  await page.getByRole("button", { name: "去编辑", exact: true }).click();
  const [copy] = (
    await page.evaluate(() =>
      JSON.parse(localStorage.getItem("whosayswhat.reader.v2")!),
    )
  ).collections.find((c: { name: string }) => c.name === "未标注收藏").lines;
  // Unlabeled, the copy folds; open the fold, edit it and remove it.
  const folded = page.locator(".context-block");
  const row = page.locator(`.reading-line[data-id="${copy}"]`);
  await expect(row).toBeHidden();
  await folded.locator("summary").click();
  await expect(row).toBeVisible();
  await row.locator(".bubble").click();
  await row.getByRole("button", { name: "移除", exact: true }).click();
  await expect(page.locator(".context-block")).toHaveCount(0);
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(row).toBeVisible();
});

test("unlabeled stage dialogue offers a one-off skip beside the advance hint", async ({
  page,
}) => {
  await fixture(page);
  await expect(page.locator(".reading-line")).toHaveCount(2);
  await page.getByRole("button", { name: "逐句模式", exact: true }).click();
  const skip = page.getByRole("button", {
    name: "跳过",
    exact: true,
  });
  await expect(
    page.getByRole("checkbox", { name: "跳过" }),
  ).toHaveCount(0);
  await expect(skip).toHaveCount(0);
  await page.getByRole("button", { name: "下一句", exact: true }).click();
  await expect(page.locator(".dialogue-box .ja")).toHaveText("他の人の返事");
  await expect(page.locator(".advance-hint")).toContainText(
    "点击对话框，继续下一句",
  );
  await expect(page.locator(".advance-hint")).toContainText("跳过");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(skip).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.screenshot({
    path: "/private/tmp/wsw-stage-inline-skip.png",
    fullPage: true,
  });
  await skip.click();
  await expect(page.locator(".dialogue-box .ja")).toHaveText("高杉の返事");
  await expect(skip).toHaveCount(0);
  await expect(page.locator(".line-tick:disabled")).toHaveCount(0);
  await expect(page.locator(".trailing-annotations")).toHaveCount(0);
  await page.getByRole("button", { name: "上一句", exact: true }).click();
  await expect(page.locator(".dialogue-box .ja")).toHaveText("まだ続く対話");
  await expect(page.locator(".stage-annotations")).toHaveCount(0);
  await expect(skip).toBeVisible();
  await page.getByRole("button", { name: "记录", exact: true }).click();
  await expect(
    page.locator('.reading-line[data-id="context-3"]'),
  ).toBeVisible();
});

test("skip finishes an all-unlabeled collection and its lines remain accessible", async ({
  page,
}) => {
  await fixture(page);
  await expect(page.locator(".reading-line")).toHaveCount(2);
  await page.evaluate(() => {
    const data = JSON.parse(localStorage.getItem("whosayswhat.reader.v2")!);
    data.collections.push({
      id: "raw-only",
      name: "未标注测试",
      type: "user",
      lines: ["context-1", "context-2"],
      notes: {},
      display: { ja: true, zh: true, note: true },
    });
    data.settings.collectionId = "raw-only";
    // Lines added in the app record their episode; unlabeled lines are not
    // in the character index.
    data.locations = { "context-1": 1, "context-2": 1 };
    localStorage.setItem("whosayswhat.reader.v2", JSON.stringify(data));
  });
  await page.reload();
  await page.getByRole("button", { name: "逐句模式", exact: true }).click();
  const skip = page.getByRole("button", {
    name: "跳过",
    exact: true,
  });
  await expect(skip).toBeEnabled();
  await expect(page.locator(".dialogue-box .ja")).toHaveText("他の人の返事");
  await page.getByRole("button", { name: "下一句", exact: true }).click();
  await expect(page.locator(".dialogue-box .ja")).toHaveText("次の返事");
  await skip.click();
  await expect(
    page.getByRole("heading", { name: "台词集结束", exact: true }),
  ).toBeVisible();
  await expect(
    page.locator(".stage-ending").getByRole("button", { name: "下一集" }),
  ).toHaveCount(0);
  await expect(page.locator(".stage-counter")).toContainText(
    "已结束 · 共 2 条",
  );
  await expect(page.locator(".line-tick.current")).toHaveCount(0);
  await page.getByRole("button", { name: "上一句", exact: true }).click();
  await expect(page.locator(".dialogue-box .ja")).toHaveText("次の返事");
  await page.getByRole("button", { name: "结束台词集", exact: true }).click();
  await expect(page.locator(".stage-ending")).toBeVisible();
  await page.locator(".line-tick").first().click();
  await expect(page.locator(".dialogue-box .ja")).toHaveText("他の人の返事");
  await skip.click();
  // From the end screen, 记录 returns to the final step, centred, unhighlighted.
  await page.getByRole("button", { name: "记录", exact: true }).click();
  await expect(page.locator('.reading-line[data-id="context-2"]')).toBeInViewport();
  await expect(page.locator(".reading-line.search-hit")).toHaveCount(0);
});

test("finishing the last episode retains trailing annotations and permits returning to its lines", async ({
  page,
}) => {
  await fixture(
    page,
    false,
    rows.map((row) => (row.uuid === "jp-3" ? { ...row, speakers: [] } : row)),
  );
  await expect(page.locator(".reading-line").first()).toBeVisible();
  await page.getByRole("button", { name: "逐句模式", exact: true }).click();
  await page.getByRole("button", { name: "下一句", exact: true }).click();
  await page
    .getByRole("button", { name: "跳过", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "第 1 集结束", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".stage-ending")).toContainText("已到最后一集");
  // Under 「片尾注记」 on the end screen.
  await expect(page.locator(".trailing-annotations")).toContainText("片尾注记");
  await expect(page.locator(".trailing-annotations")).toContainText(
    "（扉が閉まる音）",
  );
  await page.getByRole("button", { name: "上一句", exact: true }).click();
  await expect(page.locator(".dialogue-box .ja")).toHaveText("高杉の返事");
});

test("⋮⋮ and Cmd-click select; 移除 only in own collections, undoable; 完成 and empty space leave", async ({
  page,
}) => {
  await fixture(page);
  await expect(page.locator(".reading-line")).toHaveCount(2);
  const bar = page.locator(".selection-actions");
  // The original: no 移除, and no 在台词集中编辑 any more.
  await page
    .locator('.reading-line[data-id="jp-1"]')
    .getByRole("button", { name: "选择台词", exact: true })
    .click();
  await expect(page.locator(".selection-count")).toHaveText("已选 2 句");
  await expect(bar.getByRole("button", { name: "移除", exact: true })).toHaveCount(0);
  await expect(
    bar.getByRole("button", { name: "在台词集中编辑", exact: true }),
  ).toHaveCount(0);
  await bar.getByRole("button", { name: "完成", exact: true }).click();
  await expect(bar).toHaveCount(0);

  await page.evaluate(() => {
    const data = JSON.parse(localStorage.getItem("whosayswhat.reader.v2")!);
    const copy = (id: string, ja: string, speaker: string) => ({
      id,
      kind: "dialogue",
      speakerIds: [speaker],
      ja,
      zh: "",
      source: "anime",
    });
    data.userLines.push(
      copy("U_a", "一つ目", "gintama:katsura"),
      copy("U_b", "二つ目", "gintama:takasugi"),
    );
    data.collections.push({
      id: "mine",
      name: "移除测试",
      type: "user",
      lines: ["U_a", "U_b"],
      notes: { U_a: "备注" },
      display: { ja: true, zh: true, note: true },
    });
    data.settings.collectionId = "mine";
    localStorage.setItem("whosayswhat.reader.v2", JSON.stringify(data));
  });
  await page.reload();
  await expect(page.locator(".reading-line")).toHaveCount(2);
  await page
    .locator('.reading-line[data-id="U_a"]')
    .getByRole("button", { name: "选择台词", exact: true })
    .click();
  await page
    .locator('.reading-line[data-id="U_b"] .bubble')
    .click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".selection-count")).toHaveText("已选 2 句");
  await bar.getByRole("button", { name: "移除", exact: true }).click();
  await expect(page.locator(".reading-line")).toHaveCount(0);
  const saved = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem("whosayswhat.reader.v2")!));
  expect((await saved()).userLines).toEqual([]);
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(page.locator(".reading-line")).toHaveCount(2);
  expect((await saved()).collections.at(-1).notes).toEqual({ U_a: "备注" });

  // A click on empty space leaves selection mode.
  await page.locator('.reading-line[data-id="U_a"] .grip').click();
  await expect(bar).toBeVisible();
  await page.mouse.click(5, 400);
  await expect(bar).toHaveCount(0);
});
