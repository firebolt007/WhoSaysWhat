import { expect, test } from "@playwright/test";

test("home shows the cast; 开始！ opens the reader in text mode; back and brand return home", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("#nav .nav-link.active")).toHaveText("角色后台");
  const chips = page.locator(".cast-chip");
  await expect(chips.first()).toHaveClass(/main/);
  await expect(chips.first()).toContainText("主视角");
  await expect(page.locator(".cast-collection")).toHaveText("原作台词");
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
