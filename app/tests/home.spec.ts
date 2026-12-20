import { expect, test } from "@playwright/test";

test("home shows the cast; 开始！ opens the reader in text mode; back and brand return home", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("#nav .nav-link.active")).toHaveText("角色后台");
  const chips = page.locator(".cast-chip");
  await expect(chips.first()).toHaveClass(/main/);
  await expect(chips.first()).toContainText("主视角");
  await expect(page.getByRole("button", { name: "选择台词集" })).toHaveText("原作台词 ▾");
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

test("the first visit casts 桂 as main and 高杉; the strip and the list edit the cast", async ({
  page,
}) => {
  await page.goto("/");
  const chips = page.locator(".cast-chip");
  await expect(chips).toHaveText([/桂/, /高杉/]);
  await expect(chips.first()).toContainText("主视角");

  await page.getByRole("button", { name: "让高杉当主视角" }).click();
  await expect(chips).toHaveText([/高杉/, /桂/]);
  await expect(chips.first()).toContainText("主视角");

  await page.getByRole("button", { name: "请冲田上场" }).click();
  await expect(chips).toHaveText([/高杉/, /桂/, /冲田/]);
  await expect(page.getByRole("button", { name: "让冲田下场" })).toHaveCount(2);

  await page.locator(".cast-chip.main").getByRole("button", { name: "让高杉下场" }).click();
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
  await expect(picker).toHaveText("冲田日记 ▾");
  await expect(chips).toHaveText([/桂/, /高杉/, /冲田/]);
  await expect(chips.last()).toHaveClass(/added/);

  await page.locator(".cast-chip.added").getByRole("button", { name: "让冲田下场" }).click();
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
  await page.getByRole("button", { name: "让冲田当主视角" }).click();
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
  await expect(picker).toHaveText("未命名台词集 ▾");
});

test("import and export all sit in the home header, not in the reader", async ({
  page,
}) => {
  await page.goto("/");
  const nav = page.locator("#nav");
  await expect(nav).toContainText("我的台词集 · 保存在这个浏览器里");
  await expect(nav.getByRole("button", { name: "导入", exact: true })).toBeVisible();
  const pending = page.waitForEvent("download");
  await nav.getByRole("button", { name: "导出全部", exact: true }).click();
  expect((await pending).suggestedFilename()).toBe("whosayswhat-backup.json");

  await page.getByRole("button", { name: "开始！", exact: true }).click();
  await expect(page.locator(".reading-line").first()).toBeVisible();
  // The reader has no 「我的台词集」 link and no backup controls.
  await expect(page.locator("#nav")).not.toContainText("我的台词集");
  await expect(page.getByRole("button", { name: "导出全部", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "导入", exact: true })).toHaveCount(0);
});
