import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

const saved = (page: Page) =>
  page.evaluate(() =>
    JSON.parse(localStorage.getItem("whosayswhat.reader.v1")!),
  );
async function open(page: Page) {
  await page.goto("/");
  await expect(page.locator(".reading-line").first()).toBeVisible();
}
async function editor(page: Page) {
  await page.getByRole("button", { name: /^我的台词集/ }).click();
  await expect(page.locator(".collection-editor")).toBeVisible();
}
async function upload(
  page: Page,
  file = "tests/fixtures/pngtuber/layered-package.zip",
) {
  await page
    .locator(".avatar-picker")
    .getByRole("button", { name: "上传模型", exact: true })
    .click();
  await page.getByLabel("模型文件", { exact: true }).setInputFiles(file);
  await page.getByRole("button", { name: "导入并使用", exact: true }).click();
  await expect(page.locator(".modal")).toHaveCount(0);
}

test("reader imports native model states, remembers each model state, and persists collection defaults", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await open(page);
  const first = page.locator(".reading-line").first();
  const uuid = (await first.getAttribute("data-id"))!;
  await first.locator(".line-area").hover();
  await first.getByRole("button", { name: "选择模型状态" }).click();
  await upload(page);
  const data = await saved(page);
  const character = Object.keys(data.collections[0].avatars.lines[uuid])[0];
  const modelId = data.collections[0].avatars.lines[uuid][character].modelId;
  await first.locator(".line-area").hover();
  await first.getByRole("button", { name: "选择模型状态" }).click();
  await expect(
    page.locator(".avatar-state-options .avatar-choice"),
  ).toHaveCount(2);
  await expect(page.locator(".avatar-state-options")).not.toContainText("难过");
  const stateButton = page
    .locator(".avatar-state-options .avatar-choice")
    .last();
  const label = await stateButton.getAttribute("aria-label");
  await stateButton.click();
  expect(
    (await saved(page)).collections[0].avatars.lines[uuid][character]
      .stateByModel[modelId],
  ).toBe("state:1");
  await page.keyboard.press("Escape");
  await first.locator(".line-area").hover();
  await first.getByRole("button", { name: "选择模型状态" }).click();
  await upload(
    page,
    "app/public/models/layered-demo/layers/67f7b418c23281a77805e39e.png",
  );
  await first.locator(".line-area").hover();
  await first.getByRole("button", { name: "选择模型状态" }).click();
  await expect(page.locator(".avatar-picker")).toContainText(
    "图片没有表情；可在动作中选择精灵动画",
  );
  await expect(
    page.locator(".avatar-model-options .avatar-choice img"),
  ).toHaveCount(1);
  await expect(
    page.locator(".avatar-state-options .avatar-choice"),
  ).toHaveCount(0);
  await expect(
    page.locator(".avatar-motion-options .avatar-choice"),
  ).toHaveCount(6);
  const float = page
    .locator(".avatar-motion-options")
    .getByRole("button", { name: /Float/ });
  await float.hover();
  expect(
    (await saved(page)).collections[0].avatars.lines[uuid][character]
      .motionByModel,
  ).toBeUndefined();
  await float.click();
  const imageId = (await saved(page)).collections[0].avatars.lines[uuid][
    character
  ].modelId;
  expect(
    (await saved(page)).collections[0].avatars.lines[uuid][character]
      .motionByModel[imageId],
  ).toBe("float");
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(first).toBeVisible();
  await first.locator(".line-area").hover();
  await first.getByRole("button", { name: "选择模型状态" }).click();
  await expect(
    page
      .locator(".avatar-motion-options")
      .getByRole("button", { name: /Float/ }),
  ).toHaveAttribute("aria-pressed", "true");
  await page
    .locator(".avatar-model-options")
    .getByRole("button", { name: "layered-package", exact: true })
    .click();
  await expect(
    page.locator(".avatar-state-options .avatar-choice").last(),
  ).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(page.locator(".reading-line").first()).toBeVisible();
  await page.locator(".reading-line").first().locator(".line-area").hover();
  await page
    .locator(".reading-line")
    .first()
    .getByRole("button", { name: "选择模型状态" })
    .click();
  await expect(
    page.locator(".avatar-state-options .avatar-choice").last(),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.locator(".avatar-state-options .avatar-choice").last(),
  ).toHaveAttribute("aria-label", label!);
  await page.keyboard.press("Escape");
  await editor(page);
  await page
    .getByRole("button", { name: `${character} 的默认模型`, exact: true })
    .click();
  await page
    .locator(".avatar-picker .avatar-choice")
    .filter({ hasText: "layered-package" })
    .click();
  await page.keyboard.press("Escape");
  expect((await saved(page)).collections[0].avatars.defaults[character]).toBe(
    modelId,
  );
  await page.getByRole("button", { name: "在阅读页查看", exact: true }).click();
  await expect(
    page.locator(".reading-line .avatar .avatar-thumbnail").first(),
  ).toHaveAttribute("data-model-id", modelId);
  expect(errors).toEqual([]);
});

test("stage shares one persistent canvas, previews without saving, applies bulk models with undo, and deletes imports", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await open(page);
  await page.getByLabel("跳到集数", { exact: true }).selectOption("17");
  await page.getByRole("button", { name: "逐句模式", exact: true }).click();
  const portrait = page.locator(".stage-slot.speaking .stage-portrait");
  await portrait.click();
  await page
    .locator(".avatar-rings")
    .getByRole("button", { name: "上传模型", exact: true })
    .click();
  await page
    .getByLabel("模型文件", { exact: true })
    .setInputFiles("tests/fixtures/pngtuber/layered-package.zip");
  await page.getByRole("button", { name: "导入并使用", exact: true }).click();
  await expect(page.locator(".modal")).toHaveCount(0);
  await expect(portrait).toHaveAttribute("data-render-state", "ready");
  await expect(page.locator(".avatar-canvas-layer canvas")).toHaveCount(1);
  await page.locator("canvas").evaluate((canvas) => {
    canvas.dataset.retained = "yes";
  });
  await portrait.click();
  const before = await saved(page);
  await page.locator(".avatar-ring-item.state").last().hover();
  expect((await saved(page)).collections).toEqual(before.collections);
  await page.keyboard.press("Escape");
  await expect(page.locator(".popover")).toHaveCount(0);
  // Closing the ring with an outside click must not advance the dialogue.
  await portrait.click();
  const step = await page.locator(".stage-top").textContent();
  await page.locator(".dialogue-box").click();
  expect(await page.locator(".stage-top").textContent()).toBe(step);
  await portrait.click();
  await page.getByRole("button", { name: "应用到本集", exact: true }).click();
  expect(
    Object.keys((await saved(page)).collections[0].avatars.lines).length,
  ).toBeGreaterThan(Object.keys(before.collections[0].avatars.lines).length);
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  expect((await saved(page)).collections).toEqual(before.collections);
  await expect(page.locator("canvas")).toHaveAttribute("data-retained", "yes");
  await portrait.click();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "删除此模型", exact: true }).click();
  await expect(page.locator("#toast")).toContainText("已删除模型");
  const after = await saved(page);
  const refs = Object.values(after.collections[0].avatars.lines) as Record<
    string,
    { modelId?: string; stateByModel: Record<string, string> }
  >[];
  expect(
    refs.every((line) =>
      Object.values(line).every(
        (state) => !state.modelId && !Object.keys(state.stateByModel).length,
      ),
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
});

test("site defaults render two avatars in one scene and mobile state rings stay within the viewport", async ({
  page,
}) => {
  const png = await readFile("tests/fixtures/pngtuber/layered-package.zip");
  const image = await readFile(
    "app/public/models/layered-demo/layers/67f7b418c23281a77805e39e.png",
  );
  await page.route("**/avatars/catalog.json", (route) =>
    route.fulfill({
      json: {
        models: [
          {
            id: "site:katsura",
            characterId: "桂",
            name: "网站图片",
            kind: "image",
            file: "image.png",
            default: true,
          },
          {
            id: "site:takasugi",
            characterId: "高杉",
            name: "网站 PNGTuber",
            kind: "pngtuber",
            file: "model.zip",
          },
        ],
      },
    }),
  );
  await page.route("**/avatars/image.png", (route) =>
    route.fulfill({ contentType: "image/png", body: image }),
  );
  await page.route("**/avatars/model.zip", (route) =>
    route.fulfill({ contentType: "application/zip", body: png }),
  );
  await open(page);
  await page.getByLabel("跳到集数", { exact: true }).selectOption("17");
  // Pick a default for the other character in the original collection.
  await editor(page);
  await page
    .getByRole("button", { name: "高杉 的默认模型", exact: true })
    .click();
  await page
    .getByRole("button", { name: "网站 PNGTuber", exact: true })
    .click();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "在阅读页查看", exact: true }).click();
  await page.getByRole("button", { name: "逐句模式", exact: true }).click();
  await expect(
    page.locator('.stage-portrait[data-render-state="ready"]'),
  ).toHaveCount(2);
  await expect(page.locator("canvas")).toHaveCount(1);
  expect(await page.locator("iframe").count()).toBe(0);
  await page.screenshot({
    path: "/private/tmp/wsw-avatar-reader-desktop.png",
    animations: "disabled",
  });
  await page.getByRole("button", { name: "下一句", exact: true }).click();
  await page.locator(".stage-slot.speaking .stage-portrait").click();
  await expect(page.locator(".avatar-ring-item.state")).toHaveCount(2);
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".stage-slot.speaking .stage-portrait").click();
  const bounds = await page.locator(".avatar-ring-popover").boundingBox();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(390);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.screenshot({
    path: "/private/tmp/wsw-avatar-reader-mobile.png",
    animations: "disabled",
  });
});

test("collection backups preserve native state choices and report missing model files on another browser", async ({
  page,
  browser,
}) => {
  await open(page);
  const row = page.locator(".reading-line").first();
  await row.locator(".line-area").hover();
  await row.getByRole("button", { name: "选择模型状态" }).click();
  await upload(page);
  await row.locator(".line-area").hover();
  await row.getByRole("button", { name: "选择模型状态" }).click();
  await page.locator(".avatar-state-options .avatar-choice").last().click();
  await page.keyboard.press("Escape");
  const original = (await saved(page)).collections[0];
  await editor(page);
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "导出全部", exact: true }).click();
  const download = await pending;
  const backup = JSON.parse(await readFile((await download.path())!, "utf8"));
  expect(backup.collections[0].avatars).toEqual(original.avatars);
  const context = await browser.newContext();
  const other = await context.newPage();
  try {
    await open(other);
    await editor(other);
    await other.locator("#import-file").setInputFiles({
      name: "backup.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(backup)),
    });
    await other.getByRole("button", { name: "确认导入", exact: true }).click();
    const uuid = Object.keys(original.avatars.lines)[0];
    await other
      .locator(`.editor-row[data-id="${uuid}"]`)
      .getByRole("button", { name: /模型与状态/ })
      .click();
    await expect(other.locator(".avatar-picker")).toContainText(
      "部分模型不可用",
    );
    expect((await saved(other)).collections[0].avatars).toEqual(
      original.avatars,
    );
  } finally {
    await context.close();
  }
});

test("a registered format exposes expression and motion choices together without a picker branch", async ({
  page,
}) => {
  await open(page);
  await page.evaluate(async () => {
    const path = "/src/avatar/formats.ts";
    const { avatarFormats } = await import(path);
    avatarFormats.register({
      format: "test-avatar",
      extensions: [".avatar"],
      importModel: (file: File) =>
        Promise.resolve({
          kind: "test-avatar",
          entry: "portrait.png",
          files: [{ path: "portrait.png", blob: file }],
          emotions: [{ id: "dim", label: "Dim" }],
          warnings: [],
        }),
      choices: () => ({
        expressions: [{ id: "dim", label: "Dim" }],
        motions: [{ id: "float", label: "Float" }],
      }),
      create: async (
        data: import("../src/avatar/types").ModelPackage,
        context: import("untitled-pixi-live2d-engine/avatar").AvatarCreateContext,
      ) => {
        const instance = await avatarFormats.create(
          { ...data, kind: "image" },
          context,
        );
        return {
          ...instance,
          setExpression: (id: string | null) => {
            instance.view.alpha = id === "dim" ? 0.6 : 1;
          },
        };
      },
    });
  });
  const row = page.locator(".reading-line").first();
  const uuid = (await row.getAttribute("data-id"))!;
  await row.locator(".line-area").hover();
  await row.getByRole("button", { name: "选择模型状态" }).click();
  await page.getByRole("button", { name: "上传模型", exact: true }).click();
  await expect(page.getByLabel("模型文件", { exact: true })).toHaveAttribute(
    "accept",
    /\.avatar/,
  );
  await page.getByLabel("模型文件", { exact: true }).setInputFiles({
    name: "dual.avatar",
    mimeType: "image/png",
    buffer: await readFile(
      "app/public/models/layered-demo/layers/67f7b418c23281a77805e39e.png",
    ),
  });
  await page.getByRole("button", { name: "导入并使用", exact: true }).click();
  await expect(page.locator(".modal")).toHaveCount(0);
  await row.locator(".line-area").hover();
  await row.getByRole("button", { name: "选择模型状态" }).click();
  await page
    .locator(".avatar-state-options")
    .getByRole("button", { name: /Dim/ })
    .click();
  await page
    .locator(".avatar-motion-options")
    .getByRole("button", { name: /Float/ })
    .click();
  await expect(
    page.locator(".avatar-state-options .avatar-choice").last(),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.locator(".avatar-motion-options .avatar-choice").last(),
  ).toHaveAttribute("aria-pressed", "true");
  const characters = (await saved(page)).collections[0].avatars.lines[uuid];
  const appearance = Object.values(characters)[0] as {
    modelId: string;
    stateByModel: Record<string, string>;
    motionByModel: Record<string, string>;
  };
  expect(appearance.stateByModel[appearance.modelId]).toBe("dim");
  expect(appearance.motionByModel[appearance.modelId]).toBe("float");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "逐句模式", exact: true }).click();
  await expect(
    page.locator(".stage-slot.speaking .stage-portrait"),
  ).toHaveAttribute("data-render-state", "ready");
  await page.locator(".stage-slot.speaking .stage-portrait").click();
  await expect(page.locator(".avatar-option-tabs")).toContainText(
    "状态 / 表情",
  );
  await page
    .locator(".avatar-option-tabs")
    .getByRole("button", { name: "动作", exact: true })
    .click();
  await expect(page.locator(".avatar-ring-item.state").last()).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.screenshot({ path: "/private/tmp/wsw-avatar-dual-picker.png" });
});
