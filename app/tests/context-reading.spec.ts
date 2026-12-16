import { expect, test, type Page } from "@playwright/test";
import { createHash } from "node:crypto";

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
const text = rows.map((row) => JSON.stringify(row)).join("\n") + "\n";
const view = {
  schema: "reading/1",
  schema_version: 1,
  episode: 1,
  lines_sha256: createHash("sha256").update(text).digest("hex"),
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
async function fixture(page: Page, stale = false) {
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
        ? { ...view, lines_sha256: "outdated" }
        : view,
    };
    if (path === "episodes/0001/lines.jsonl")
      return route.fulfill({ contentType: "application/x-ndjson", body: text });
    if (path === "character_index.jsonl")
      return route.fulfill({
        body: rows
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
  await page.goto("/");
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
  await expect(group.locator(".ja")).toHaveText(
    "一つ目の日本語\n二つ目の日本語",
  );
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

test("stage visits all dialogue groups and attaches annotations without attributing an unknown speaker", async ({
  page,
}) => {
  await fixture(page);
  await expect(page.locator(".reading-line")).toHaveCount(2);
  await page.getByRole("button", { name: "逐句模式", exact: true }).click();
  await expect(page.locator(".dialogue-box .ja")).toHaveText(
    "一つ目の日本語\n二つ目の日本語",
  );
  await expect(page.locator(".stage-annotations")).toHaveText("（鍵の音）");
  await expect(page.locator(".line-tick")).toHaveCount(5);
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
  await expect(page.locator(".stage-annotations")).toHaveText("（足音）");
  await page.getByRole("button", { name: "记录", exact: true }).click();
  await expect(
    page.locator(".reading-line[data-id='context-3']"),
  ).toBeVisible();
  await expect(page.locator(".reading-line.search-hit")).toHaveAttribute(
    "data-id",
    "context-3",
  );
  await page.getByRole("button", { name: "逐句模式", exact: true }).click();
  await page
    .getByRole("button", { name: "第 5 条对话：高杉", exact: true })
    .click();
  await expect(page.locator(".trailing-annotations")).toContainText(
    "（扉が閉まる音）",
  );
});

test("group selection stores member UUIDs; original annotations have no editor fields", async ({
  page,
}) => {
  await fixture(page);
  await page.locator(".bubble").first().click();
  await expect(page.locator(".selection-count")).toHaveText("已选 2 句");
  await page.getByRole("button", { name: "＋台词集", exact: true }).click();
  await page.getByRole("textbox", { name: "新台词集名称" }).fill("组合");
  await page.getByRole("button", { name: "新建", exact: true }).click();
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("whosayswhat.reader.v1")!),
  );
  expect(
    saved.collections.find((c: { name: string }) => c.name === "组合").lines,
  ).toEqual(["jp-1", "jp-2"]);
  await page.getByRole("button", { name: /^我的台词集/ }).click();
  await expect(page.locator(".editor-annotation")).toHaveCount(3);
  await expect(
    page.locator(".editor-annotation input, .editor-annotation button"),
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
  await page.locator(".bubble").first().click();
  await page.locator(".bubble").last().click();
  await page.getByRole("button", { name: "＋台词集", exact: true }).click();
  await page.getByRole("textbox", { name: "新台词集名称" }).fill("人物筛选");
  await page.getByRole("button", { name: "新建", exact: true }).click();
  await page.getByRole("button", { name: "去编辑", exact: true }).click();
  await expect(
    page.locator(".avatar-default-strip .avatar-default-chip"),
  ).toHaveCount(3);
  await page.getByRole("button", { name: "在阅读页查看", exact: true }).click();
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
  await expect(page.locator(".context-content .line-name strong")).toHaveText(
    "桂",
  );
});

test("editor folds unresolved dialogue with situation lines and preserves editing across redraws", async ({
  page,
}) => {
  await fixture(page);
  await page.getByRole("button", { name: /^我的台词集/ }).click();
  const folded = page
    .locator(".editor-context-block")
    .filter({
      has: page.locator(".context-summary").filter({ hasText: "未标注对话" }),
    });
  await expect(folded).toHaveCount(1);
  await expect(folded.locator("summary")).toContainText("3 句 · 1 条注记");
  const unresolved = folded.locator('.editor-row[data-id="context-1"]');
  await expect(unresolved).toBeHidden();
  await expect(page.locator('.editor-row[data-id="jp-1"]')).toBeVisible();
  await expect(page.locator('.editor-row[data-id="jp-3"]')).toBeVisible();
  await folded.locator("summary").click();
  await expect(unresolved).toBeVisible();
  await expect(folded.locator(".editor-annotation")).toHaveText("（足音）");
  await expect(
    folded.locator(".editor-annotation input, .editor-annotation button"),
  ).toHaveCount(0);
  const note = unresolved.getByRole("textbox", { name: "备注", exact: true });
  await note.fill("未标注台词的备注");
  await note.press("Enter");
  const data = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("whosayswhat.reader.v1")!),
  );
  expect(data.collections[0].notes["context-1"]).toBe("未标注台词的备注");
  await page
    .getByRole("button", { name: "桂 的默认模型", exact: true })
    .click();
  await page
    .locator(".avatar-picker")
    .getByRole("button", { name: "网站默认", exact: true })
    .click();
  await page.keyboard.press("Escape");
  await expect(unresolved).toBeVisible();
  await expect(note).toHaveValue("未标注台词的备注");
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
  await page.locator('.reading-line[data-id="context-1"] .bubble').click();
  await page.getByRole("button", { name: "＋台词集", exact: true }).click();
  await page.getByRole("textbox", { name: "新台词集名称" }).fill("未标注收藏");
  await page.getByRole("button", { name: "新建", exact: true }).click();
  await page.getByRole("button", { name: "去编辑", exact: true }).click();
  const folded = page.locator(".editor-context-block");
  const row = folded.locator('.editor-row[data-id="context-1"]');
  await expect(row).toBeHidden();
  await folded.locator("summary").click();
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "移除台词", exact: true }).click();
  await expect(page.locator(".editor-context-block")).toHaveCount(0);
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(row).toBeVisible();
  await expect(
    page.locator(".avatar-default-strip .avatar-default-chip"),
  ).toHaveCount(3);
});
