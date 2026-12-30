import { expect, test, type Page } from "./fixtures";
import { addPair } from "./backstage-figures";
import { castKatsuraTakasugi } from "./cast";

// A group's scripts (小组台词集, doc/FEAT_SCRIPT.md) on the page: the entries
// on the group card and the editor they open (home/script-editor.ts). What a
// script is in the saved data is in groups.spec.

const KEY = "whosayswhat.reader.v2";
type Said = [ja: string, zh: string, speaker: string];
/** The scripts as saved: name, lines and looks. */
const saved = (page: Page) =>
  page.evaluate((key) => {
    const data = JSON.parse(localStorage.getItem(key)!);
    return data.collections
      .filter((c: { script?: true }) => c.script)
      .map((c: { name: string; lines: string[]; avatars?: { lines: object } }) => ({
        name: c.name,
        lines: c.lines.map((id) => {
          const line = data.userLines.find((l: { id: string }) => l.id === id);
          return [line.ja, line.zh, line.speakerIds[0]];
        }),
        looks: c.lines.map((id) => (c.avatars?.lines as Record<string, unknown>)?.[id] ?? null),
      }));
  }, KEY) as Promise<{ name: string; lines: Said[]; looks: unknown[] }[]>;

/** The group 青禾 x 白露, its scripts as given, with its card open. */
async function openCard(
  page: Page,
  scripts: { name: string; lines: Said[] }[] = [],
  languages?: { ja: boolean; zh: boolean },
) {
  await addPair(page);
  await page.goto("/data/manifest.json");
  await page.evaluate(
    async ({ key, scripts, languages }) => {
      const [groups, lines] = ["/src/groups.ts", "/src/lines.ts"];
      const { createGroup, createScript } = await import(groups);
      const { insertCustom, setField } = await import(lines);
      const data = JSON.parse(localStorage.getItem(key)!);
      const pair = ["ch_green", "ch_white"];
      const group = createGroup(data, pair, pair, (id: string) => id);
      if (languages) data.settings.backstageLanguages = languages;
      for (const { name, lines } of scripts) {
        const script = createScript(data, group.id);
        script.name = name;
        for (const [ja, zh, speaker] of lines) {
          const line = insertCustom(data, script, undefined, [speaker]);
          setField(data, script, line.id, "ja", ja);
          setField(data, script, line.id, "zh", zh);
        }
      }
      localStorage.setItem(key, JSON.stringify(data));
    },
    { key: KEY, scripts, languages },
  );
  await page.goto("/");
  return reopen(page);
}
async function reopen(page: Page) {
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await page.locator(".roster-groups").click();
  await page.getByRole("button", { name: "打开青禾 x 白露的小组卡" }).click();
  const card = page.locator(".group-card");
  await expect(card).toBeVisible();
  return card;
}
// The app has started once, so there is saved data to add to.
test.beforeEach(({ page }) => castKatsuraTakasugi(page));

const editorOf = (page: Page) => page.getByRole("dialog", { name: "小组台词集" });
const TALK: Said[] = [
  ["雨だ", "下雨了", "ch_green"],
  ["傘は？", "伞呢？", "ch_white"],
  ["ない", "没有", "ch_green"],
];

test("＋ starts a script: Enter hands on to the other member, it saves while typing, empty lines go", async ({
  page,
}) => {
  const card = await openCard(page);
  await expect(card.getByText("写一段两个人的对话")).toBeVisible();
  await card.getByRole("button", { name: "新建小组台词集" }).click();
  const editor = editorOf(page);
  const rows = editor.locator(".script-line");
  const ja = (row: number) => rows.nth(row).getByRole("textbox", { name: "日文台词" });
  await expect(ja(0)).toBeFocused();
  // Enter in an empty line adds nothing.
  await page.keyboard.press("Enter");
  await expect(rows).toHaveCount(1);
  await page.keyboard.type("雨だ");
  await expect.poll(() => saved(page).then((s) => s[0]!.lines)).toEqual([["雨だ", "", "ch_green"]]);
  await page.keyboard.press("Enter");
  await expect(ja(1)).toBeFocused();
  await expect(rows.nth(1)).toHaveClass(/second/);
  // Shift+Enter is a new line of text: the field grows with it.
  const height = () => ja(1).evaluate((node) => node.getBoundingClientRect().height);
  const single = await height();
  await page.keyboard.type("傘は？");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("ないの？");
  expect(await height()).toBeGreaterThan(single * 1.8);
  await rows.nth(1).getByRole("textbox", { name: "中文翻译" }).fill("伞呢？");
  await page.keyboard.press("Enter");
  await expect(rows).toHaveCount(3);
  await editor.getByRole("button", { name: "完成" }).click();
  // Closed: the third, empty line is gone; the card counts two; focus is on the entry.
  await expect(editor).toHaveCount(0);
  const entry = card.getByRole("button", { name: "编辑「台词集 1」" });
  await expect(entry).toContainText("2 句");
  await expect(entry).toBeFocused();
  // It is not the off-stage list, and it is still there after a reload.
  await expect(card.locator(".card-line")).toHaveCount(0);
  await page.reload();
  await (await reopen(page)).getByRole("button", { name: "编辑「台词集 1」" }).click();
  await expect(ja(0)).toHaveValue("雨だ");
  await expect(ja(1)).toHaveValue("傘は？\nないの？");
  expect((await saved(page))[0]!.lines[1]).toEqual(["傘は？\nないの？", "伞呢？", "ch_white"]);
});

test("a line changes place and speaker, or goes; the name is edited in the heading", async ({ page }) => {
  const card = await openCard(page, [{ name: "雨", lines: TALK }]);
  await card.getByRole("button", { name: "编辑「雨」" }).click();
  const editor = editorOf(page);
  const rows = editor.locator(".script-line");
  const lines = () => saved(page).then((s) => s[0]!.lines.map(([ja, , who]) => [ja, who]));
  // Only the line being edited shows its tools.
  await expect(editor.locator(".script-tools:visible")).toHaveCount(1);
  await rows.nth(2).getByRole("textbox", { name: "日文台词" }).click();
  await expect(rows.nth(2)).toHaveClass(/active/);
  await expect(rows.nth(2).getByRole("button", { name: "下移" })).toBeDisabled();
  // Up twice from the keyboard: focus stays on the button, then on one that works.
  await rows.nth(2).getByRole("button", { name: "上移" }).press("Enter");
  await expect(rows.nth(1).getByRole("button", { name: "上移" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect.poll(lines).toEqual([["ない", "ch_green"], ["雨だ", "ch_green"], ["傘は？", "ch_white"]]);
  await expect(rows.nth(0).getByRole("button", { name: "下移" })).toBeFocused();
  // The other member says it: the line changes sides.
  await rows.nth(0).getByRole("button", { name: "白露", exact: true }).click();
  await expect(rows.nth(0)).toHaveClass(/second/);
  await expect(rows.nth(0).getByRole("button", { name: "白露", exact: true })).toBeFocused();
  await rows.nth(0).getByRole("button", { name: "删除这句" }).click();
  await expect.poll(lines).toEqual([["雨だ", "ch_green"], ["傘は？", "ch_white"]]);
  // The name; left blank, the old one stays.
  const name = editor.getByRole("textbox", { name: "台词集名称" });
  await name.fill("  ");
  await name.press("Enter");
  await expect(name).toHaveValue("雨");
  await name.fill("雨の日");
  await page.keyboard.press("Escape");
  await expect(card.getByRole("button", { name: "编辑「雨の日」" })).toContainText("2 句");
});

test("deleting a script asks first; deleting the group counts its scripts", async ({ page }) => {
  const card = await openCard(page, [
    { name: "雨", lines: TALK },
    { name: "雪", lines: TALK.slice(0, 1) },
  ]);
  await card.getByRole("button", { name: "删除小组青禾 x 白露" }).click();
  await expect(page.getByRole("dialog", { name: "删除小组" })).toContainText(
    "0 句台下台词，2 个台词集（4 句）",
  );
  await page.keyboard.press("Escape");
  const editor = editorOf(page);
  await card.getByRole("button", { name: "编辑「雨」" }).click();
  await editor.getByRole("button", { name: "删除台词集" }).click();
  const confirm = page.getByRole("dialog", { name: "删除台词集" });
  await expect(confirm).toContainText("删除「雨」？");
  await expect(confirm).toContainText("3 句");
  // Back to the editor, nothing lost; closed, focus is on the entry again.
  await confirm.getByRole("button", { name: "返回编辑" }).click();
  await expect(editor.locator(".script-line")).toHaveCount(3);
  await page.keyboard.press("Escape");
  await expect(card.getByRole("button", { name: "编辑「雨」" })).toBeFocused();
  await card.getByRole("button", { name: "编辑「雨」" }).click();
  await editor.getByRole("button", { name: "删除台词集" }).click();
  await confirm.getByRole("button", { name: "删除台词集" }).click();
  await expect(card.locator(".script-entry")).toHaveCount(1);
  await expect.poll(() => saved(page).then((s) => s.map((x) => x.name))).toEqual(["雪"]);
});

test("the editor shows the backstage's languages; a line only in the other one still shows", async ({
  page,
}) => {
  const card = await openCard(
    page,
    [{ name: "雨", lines: [["雨だ", "下雨了", "ch_green"], ["傘は？", "", "ch_white"]] }],
    { ja: false, zh: true },
  );
  await card.getByRole("button", { name: "编辑「雨」" }).click();
  const rows = editorOf(page).locator(".script-line");
  await expect(rows.nth(0).getByRole("textbox")).toHaveCount(1);
  await expect(rows.nth(0).getByRole("textbox", { name: "中文翻译" })).toHaveValue("下雨了");
  await expect(rows.nth(1).getByRole("textbox")).toHaveCount(1);
  await expect(rows.nth(1).getByRole("textbox", { name: "日文台词" })).toHaveValue("傘は？");
  // The hidden Japanese is kept, and a new line is written in Chinese only.
  await rows.nth(0).getByRole("textbox").fill("下大雨了");
  await page.keyboard.press("Enter");
  await expect(rows.nth(1).getByRole("textbox")).toHaveCount(1);
  await expect(rows.nth(1).getByRole("textbox", { name: "中文翻译" })).toBeFocused();
  expect((await saved(page))[0]!.lines[0]).toEqual(["雨だ", "下大雨了", "ch_green"]);
});

test("a face opens the line's models and expressions; the same member's next lines carry them on", async ({
  page,
}) => {
  const card = await openCard(page, [{ name: "雨", lines: TALK }]);
  await card.getByRole("button", { name: "编辑「雨」" }).click();
  const editor = editorOf(page);
  const rows = editor.locator(".script-line");
  const mood = (row: number) => rows.nth(row).locator(".script-mood");
  await expect(editor.locator(".script-mood")).toHaveCount(0);
  await rows.nth(0).locator(".script-face").click();
  const picker = editor.locator(".script-picker");
  await expect(picker).toHaveCount(1);
  // Models and expressions only: no upload, deletion or motions here.
  await expect(picker.getByRole("button", { name: /^沿用/ })).toHaveAttribute("aria-pressed", "true");
  await expect(picker.getByRole("button", { name: /上传模型|删除此模型/ })).toHaveCount(0);
  await expect(picker.locator(".avatar-motion-options")).toHaveCount(0);
  const happy = picker.locator(".avatar-state-options .avatar-choice").nth(1);
  const label = (await happy.getAttribute("data-tip"))!;
  await happy.click();
  // The picker stays open with the choice pressed, and keeps the focus.
  await expect(happy).toHaveAttribute("aria-pressed", "true");
  await expect(happy).toBeFocused();
  await expect(rows.nth(0).locator(".script-face")).toHaveAttribute("aria-label", new RegExp(`，${label}$`));
  await expect(mood(0)).toBeVisible();
  await expect(mood(1)).toHaveCount(0);
  await expect(mood(2)).toBeVisible();
  // 默认 on the third line ends it there.
  await rows.nth(2).locator(".script-face").click();
  await expect(picker).toHaveCount(1);
  await picker.locator(".avatar-state-options .avatar-choice").first().click();
  await expect(mood(2)).toHaveCount(0);
  await expect(mood(0)).toBeVisible();
  // The line's own model, then 沿用 again.
  const chibi = picker.locator(".avatar-model-options .avatar-choice").first();
  await chibi.click();
  await expect(chibi).toHaveAttribute("aria-pressed", "true");
  await picker.getByRole("button", { name: /^沿用/ }).click();
  await expect(chibi).toHaveAttribute("aria-pressed", "false");
  // Editing another line closes the choices.
  await rows.nth(1).getByRole("textbox", { name: "日文台词" }).click();
  await expect(picker).toHaveCount(0);
  // Given to the other member, the first line's look goes with 青禾.
  await page.keyboard.press("Escape");
  await page.reload();
  await (await reopen(page)).getByRole("button", { name: "编辑「雨」" }).click();
  await expect(mood(0)).toBeVisible();
  await rows.nth(0).getByRole("button", { name: "白露", exact: true }).click();
  await expect(editor.locator(".script-mood")).toHaveCount(0);
});

test("on a phone the editor fits, and stays open when the window resizes", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  const card = await openCard(page, [{ name: "雨", lines: TALK }]);
  await card.getByRole("button", { name: "编辑「雨」" }).click();
  const editor = editorOf(page);
  await editor.locator(".script-face").first().click();
  for (const size of [
    { width: 390, height: 780 },
    { width: 320, height: 568 },
    { width: 844, height: 390 },
  ]) {
    await page.setViewportSize(size);
    await expect(editor).toBeVisible();
    const box = (await editor.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(size.width);
    expect(box.y + box.height).toBeLessThanOrEqual(size.height);
    const lines = editor.locator(".script-lines");
    expect(await lines.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(0);
    // Every field shows all its text at this width.
    expect(
      await lines.locator("textarea:visible").evaluateAll((all) =>
        all.every((node) => node.scrollHeight <= node.clientHeight + 1),
      ),
    ).toBe(true);
    await expect(editor.getByRole("button", { name: "完成" })).toBeInViewport();
  }
});
