import { test, expect } from "@playwright/test";

const read = (page: import("@playwright/test").Page) =>
  page.evaluate(() =>
    JSON.parse(localStorage.getItem("whosayswhat.reader.v2")!),
  );

test("discard legacy raw pools, retain canonical contents and hide pools only from the editor list", async ({
  page,
}) => {
  await page.goto("/#/read");
  await expect(page.locator(".reading-line").first()).toBeVisible();
  const uuid = (await page
    .locator(".reading-line")
    .first()
    .getAttribute("data-id"))!;
  const saved = await read(page);
  const canonical = saved.collections.find(
    (collection: { type: string }) => collection.type === "pool",
  );
  canonical.lines = [uuid];
  canonical.notes[uuid] = "保留人物的台下台词";
  const raw = {
    ...structuredClone(canonical),
    id: "c_RAW_LABEL",
    owner: "RAW_LABEL",
    name: "RAW_LABEL的台下台词",
    lines: ["discarded-raw-uuid"],
    notes: { [uuid]: "discarded" },
  };
  saved.collections.push(raw);
  saved.collections.push({
    id: "keep-user",
    type: "user",
    name: "RAW_LABEL的笔记",
    lines: [uuid],
    notes: {},
    display: { ja: true, zh: true, note: true },
  });
  await page.evaluate(
    (data) =>
      localStorage.setItem("whosayswhat.reader.v2", JSON.stringify(data)),
    saved,
  );
  await page.reload();
  await expect(page.locator(".reading-line").first()).toBeVisible();
  const cleaned = await read(page);
  expect(
    cleaned.collections.some(
      (collection: { id: string }) => collection.id === raw.id,
    ),
  ).toBe(false);
  expect(
    cleaned.collections.find(
      (collection: { id: string }) => collection.id === canonical.id,
    ),
  ).toMatchObject({ lines: [uuid], notes: { [uuid]: "保留人物的台下台词" } });
  expect(
    cleaned.collections.some(
      (collection: { id: string }) => collection.id === "keep-user",
    ),
  ).toBe(true);
  await expect(
    page.getByRole("button", { name: "我的台词集 2", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "我的台词集 2", exact: true }).click();
  await page.getByRole("button", { name: "切换台词集", exact: true }).click();
  await expect(page.locator(".collection-menu")).not.toContainText("台下台词");
  await expect(page.locator(".collection-menu")).toContainText(
    "RAW_LABEL的笔记",
  );
  await page.keyboard.press("Escape");
  // Old backups must not merge a raw pool into an existing canonical pool by ID.
  const incoming = {
    ...cleaned,
    collections: [
      cleaned.collections.find(
        (collection: { type: string }) => collection.type === "orig",
      ),
      { ...raw, id: canonical.id },
    ],
  };
  await page
    .locator("#import-file")
    .setInputFiles({
      name: "old-backup.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(incoming)),
    });
  await page.getByRole("button", { name: "确认导入", exact: true }).click();
  const imported = await read(page);
  expect(
    imported.collections.find(
      (collection: { id: string }) => collection.id === canonical.id,
    ),
  ).toMatchObject({ lines: [uuid], notes: { [uuid]: "保留人物的台下台词" } });
  await page.getByRole("button", { name: "← 角色后台", exact: true }).click();
  await page.getByRole("button", { name: "开始！", exact: true }).click();
  await page.locator(".collection-title").click();
  await expect(page.locator(".collection-menu")).toContainText(canonical.name);
  await expect(page.locator(".collection-menu")).not.toContainText(raw.name);
});
