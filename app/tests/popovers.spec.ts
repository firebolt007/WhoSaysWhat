import { test, expect, type Page } from "@playwright/test";

async function open(page: Page) {
  await page.goto("/#/read");
  await expect(page.locator(".reading-line").first()).toBeVisible();
}

test("character panel updates selection and dialogue choices while open", async ({
  page,
}) => {
  await open(page);
  const trigger = page.getByRole("button", { name: "角色选择", exact: true });
  await trigger.click();
  const groups = page.locator(".people-panel .people-options");
  const main = groups.first();
  const oldName = (await main.locator('[aria-pressed="true"]').textContent())!;
  const next = main.locator('[aria-pressed="false"]').first();
  const nextName = (await next.textContent())!;
  await next.click();
  await expect(
    main.getByRole("button", { name: nextName, exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    main.getByRole("button", { name: oldName, exact: true }),
  ).toHaveAttribute("aria-pressed", "false");
  await expect(
    groups.last().getByRole("button", { name: nextName, exact: true }),
  ).toHaveCount(0);
  const other = groups
    .last()
    .getByRole("button", { name: oldName, exact: true });
  const previous = await other.getAttribute("aria-pressed");
  await other.click();
  await expect(other).toHaveAttribute(
    "aria-pressed",
    previous === "true" ? "false" : "true",
  );
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await trigger.click();
  await expect(
    main.getByRole("button", { name: nextName, exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
});

test("display settings retain their current trigger and keyboard focus after changes", async ({
  page,
}) => {
  await open(page);
  const trigger = page.getByRole("button", { name: "显示设置", exact: true });
  await trigger.click();
  const toggle = page.getByRole("switch", { name: "原文", exact: true });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
});

test("model picker follows its replacement trigger and closes with one click", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // The picker is ~510px tall: give it room beside its trigger, or it is
  // clamped on top of the avatar and the closing click cannot reach it.
  await page.setViewportSize({ width: 1280, height: 1100 });
  await open(page);
  const row = page.locator(".reading-line").first();
  await row.evaluate((node) => node.scrollIntoView({ block: "center" }));
  const trigger = row.locator(":scope > .avatar");
  await trigger.click();
  await page
    .locator(".avatar-picker")
    .getByRole("button", { name: "沿用", exact: true })
    .click();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await trigger.click();
  await expect(page.locator(".avatar-picker")).toBeVisible();
  await trigger.click();
  await expect(page.locator(".popover")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("editor lists all canonical characters even in empty collections and after speaker changes", async ({
  page,
}) => {
  await open(page);
  await page.getByRole("button", { name: /^我的台词集/ }).click();
  await page.getByRole("button", { name: "新建台词集", exact: true }).click();
  const catalog = await (
    await page.request.get("/data/characters.json")
  ).json();
  await expect(
    page.locator(".avatar-default-strip .avatar-default-chip"),
  ).toHaveCount(catalog.characters.length);
  await page
    .getByRole("button", { name: "＋ 写一句台词", exact: true })
    .click();
  const text = page.getByRole("textbox", { name: "台词", exact: true });
  await text.fill("测试人物切换");
  await text.press("Enter");
  const speaker = page.getByRole("combobox", { name: "说话角色", exact: true });
  const oldValue = await speaker.inputValue();
  const next = await speaker.locator("option").evaluateAll(
    (options, old) =>
      options
        .map((node) => ({
          value: (node as HTMLOptionElement).value,
          label: node.textContent!,
        }))
        .find((option) => option.value !== old)!,
    oldValue,
  );
  await speaker.selectOption(next.value);
  await expect(
    page.locator(".avatar-default-strip .avatar-default-chip"),
  ).toHaveCount(catalog.characters.length);
  await expect(page.locator(".editor-row > .avatar")).toHaveAttribute(
    "aria-label",
    `${next.label}：模型与状态`,
  );
  await expect(page.locator(".avatar-default-strip")).toContainText(next.label);
});

test("an explicit picker button switches an open popover without consuming the click", async ({
  page,
}) => {
  await open(page);
  await page.getByRole("button", { name: "角色选择", exact: true }).click();
  const row = page.locator(".reading-line").first();
  await row.evaluate((node) => node.scrollIntoView({ block: "center" }));
  await row.locator(":scope > .avatar").click();
  await expect(page.locator(".people-panel")).toHaveCount(0);
  await expect(page.locator(".avatar-picker")).toBeVisible();
});
