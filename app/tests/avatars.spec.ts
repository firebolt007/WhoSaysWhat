import { test, expect, type Page, type Locator } from "./fixtures";
import { readFile } from "node:fs/promises";
import { setOf, statesIn } from "../src/image/states";

const saved = (page: Page) =>
  page.evaluate(() =>
    JSON.parse(localStorage.getItem("whosayswhat.reader.v2")!),
  );
async function open(page: Page) {
  await page.goto("/#/read");
  // Pages from a new context are not covered by fixtures.ts: wait here.
  await page.waitForFunction(() => document.documentElement.dataset.ready === "true");
  // These tests are about models, written against a cast of everyone.
  await page.evaluate(() => {
    const key = "whosayswhat.reader.v2";
    const data = JSON.parse(localStorage.getItem(key)!);
    data.settings.main = "gintama:katsura";
    data.settings.cast = [
      data.settings.main,
      "gintama:okita",
      "gintama:sakamoto",
      "gintama:takasugi",
    ];
    localStorage.setItem(key, JSON.stringify(data));
  });
  await page.reload();
  await expect(page.locator(".reading-line").first()).toBeVisible();
}
async function linePicker(row: Locator) {
  // Keep the avatar below the sticky reader header before clicking it.
  await row.evaluate((node) => node.scrollIntoView({ block: "center" }));
  // The avatar opens the line's model picker.
  await row.locator(":scope > .avatar").click();
}
async function upload(
  page: Page,
  file = "untitled-pixi-live2d-engine/pngtuber/tests/fixtures/layered-package.zip",
) {
  await page
    .locator(".avatar-picker")
    .getByRole("button", { name: "上传模型", exact: true })
    .click();
  await page.getByLabel("模型文件", { exact: true }).setInputFiles(file);
  await page.getByRole("button", { name: "导入并使用", exact: true }).click();
  await expect(page.locator(".modal")).toHaveCount(0);
}

test("reader imports native model states, remembers each model state, and shows the line's model", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await open(page);
  const first = page.locator(".reading-line").first();
  const uuid = (await first.getAttribute("data-id"))!;
  await linePicker(first);
  await upload(page);
  const data = await saved(page);
  const character = Object.keys(data.collections[0].avatars.lines[uuid])[0];
  const modelId = data.collections[0].avatars.lines[uuid][character].modelId;
  await linePicker(first);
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
  await linePicker(first);
  await upload(
    page,
    "app/public/models/layered-demo/layers/67f7b418c23281a77805e39e.png",
  );
  await linePicker(first);
  // Every model has a picture from its import (the PNGTuber and the image),
  // the site's 立绘0 from its file, and the chibi (Q版) its own; the site's
  // pngtuber0 has none.
  await expect(
    page.locator(".avatar-model-options .avatar-choice img"),
  ).toHaveCount(4);
  // An image offers its owner's states (image/states.ts), and no 动作.
  await expect(
    page.locator(".avatar-state-options .avatar-choice"),
  ).toHaveCount(statesIn(setOf(character)).length + 1);
  await expect(
    page.locator(".avatar-motion-options .avatar-choice"),
  ).toHaveCount(0);
  // The models, then 「沿用」 and 「上传模型」; the emoji are named in their tips.
  const tiles = page.locator(".avatar-model-options .avatar-choice");
  await expect(tiles.nth(-2)).toHaveAttribute("aria-label", /^沿用/);
  await expect(tiles.last()).toHaveAttribute("aria-label", "上传模型");
  await expect(page.locator(".avatar-picker-hint, .avatar-bulk")).toHaveCount(0);
  const happyTip = page.locator('.avatar-state-options [data-tip="开心"]');
  await expect(happyTip).toHaveAttribute("aria-label", /开心/);
  await expect(happyTip).toHaveText("😊");
  const imageId = (await saved(page)).collections[0].avatars.lines[uuid][
    character
  ].modelId;
  const happy = page
    .locator(".avatar-state-options")
    .getByRole("button", { name: /开心/ });
  await happy.hover();
  expect(
    (await saved(page)).collections[0].avatars.lines[uuid][character]
      .stateByModel[imageId],
  ).toBeUndefined();
  await happy.click();
  expect(
    (await saved(page)).collections[0].avatars.lines[uuid][character]
      .stateByModel[imageId],
  ).toBe("happy");
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(first).toBeVisible();
  await linePicker(first);
  await expect(
    page
      .locator(".avatar-state-options")
      .getByRole("button", { name: /开心/ }),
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
  await linePicker(first);
  await expect(
    page.locator(".avatar-state-options .avatar-choice").last(),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.locator(".avatar-state-options .avatar-choice").last(),
  ).toHaveAttribute("aria-label", label!);
  await page.keyboard.press("Escape");
  // The avatar shows the line's model.
  await expect(
    page.locator(".reading-line .avatar .avatar-thumbnail").first(),
  ).toHaveAttribute("data-model-id", modelId);
  expect(errors).toEqual([]);
});

test("stage shares one persistent canvas, previews without saving, and deletes imports", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await open(page);
  await page.getByLabel("跳到集数", { exact: true }).selectOption("17");
  await page.getByRole("button", { name: "演绎模式", exact: true }).click();
  const portrait = page.locator(".stage-slot.speaking .stage-portrait");
  await portrait.click();
  await page
    .locator(".avatar-rings")
    .getByRole("button", { name: "管理模型", exact: true })
    .click();
  await page.getByRole("button", { name: "上传模型", exact: true }).click();
  await page
    .getByLabel("模型文件", { exact: true })
    .setInputFiles("untitled-pixi-live2d-engine/pngtuber/tests/fixtures/layered-package.zip");
  await page.getByRole("button", { name: "导入并使用", exact: true }).click();
  await expect(page.locator(".modal")).toHaveCount(0);
  await expect(portrait).toHaveAttribute("data-render-state", "ready");
  await expect(page.locator(".avatar-canvas-layer canvas")).toHaveCount(1);
  await page.locator("canvas").evaluate((canvas) => {
    canvas.dataset.retained = "yes";
  });
  await portrait.click();
  const before = await saved(page);
  // The uploaded model (桂's site models come first) and one of its states.
  await page
    .locator('.avatar-ring-item.model[aria-label="layered-package"]')
    .hover();
  await page.locator(".avatar-ring-item.state").last().hover();
  expect((await saved(page)).collections).toEqual(before.collections);
  await page.keyboard.press("Escape");
  await expect(page.locator(".popover")).toHaveCount(0);
  // Closing the ring with an outside click must not advance the dialogue.
  await portrait.click();
  const step = await page.locator(".stage-top").textContent();
  await page.locator(".dialogue-box").click();
  expect(await page.locator(".stage-top").textContent()).toBe(step);
  // There is no bulk apply any more.
  await portrait.click();
  await page.getByRole("button", { name: "管理模型", exact: true }).click();
  await expect(page.getByRole("button", { name: "应用到本集", exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.locator("canvas")).toHaveAttribute("data-retained", "yes");
  await portrait.click();
  await page.getByRole("button", { name: "管理模型", exact: true }).click();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "删除此模型", exact: true }).click();
  await expect(page.locator("#toast")).toContainText("已删除模型");
  const after = await saved(page);
  const refs = Object.values(after.collections[0].avatars.lines) as Record<
    string,
    { modelId?: string; stateByModel: Record<string, string | null> }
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

test("site defaults retain both models, draw the listener dimmed beside the speaker, and keep mobile state rings within the viewport", async ({
  page,
}) => {
  const png = await readFile("untitled-pixi-live2d-engine/pngtuber/tests/fixtures/layered-package.zip");
  const image = await readFile(
    "app/public/models/layered-demo/layers/67f7b418c23281a77805e39e.png",
  );
  // Built-in defaults now come from the site character catalog.
  await page.route(
    (url) => url.pathname === "/characters.json",
    async (route) => {
      const json = await (await route.fetch()).json();
      const defaults: Record<string, string> = { "gintama:katsura": "site:katsura" };
      for (const c of json.characters)
        c.defaultModelId = defaults[c.id] ?? "chibi";
      await route.fulfill({ json });
    },
  );
  await page.route("**/avatars/catalog.json", (route) =>
    route.fulfill({
      json: {
        models: [
          {
            id: "site:katsura",
            characterId: "gintama:katsura",
            name: "网站图片",
            kind: "image",
            file: "image.png",
          },
          {
            id: "site:k-png",
            characterId: "gintama:katsura",
            name: "桂 PNGTuber",
            kind: "pngtuber",
            file: "model.zip",
          },
          {
            id: "site:takasugi",
            characterId: "gintama:takasugi",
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
  // The other character's default (set on the character card from step 6).
  await page.evaluate(() => {
    const key = "whosayswhat.reader.v2";
    const data = JSON.parse(localStorage.getItem(key)!);
    data.builtinOverrides = [
      { id: "gintama:takasugi", defaultModelId: "site:takasugi" },
    ];
    localStorage.setItem(key, JSON.stringify(data));
  });
  await page.reload();
  await page.getByLabel("跳到集数", { exact: true }).selectOption("17");
  await expect(page.locator(".episode-divider")).toContainText("第 17 集");
  const firstUuid = (await page
    .locator(".reading-line")
    .first()
    .getAttribute("data-id"))!;
  await page.getByRole("button", { name: "演绎模式", exact: true }).click();
  await expect(
    page.locator('.stage-portrait[data-render-state="ready"]'),
  ).toHaveCount(2);
  await expect(page.locator("canvas")).toHaveCount(1);
  expect(await page.locator("iframe").count()).toBe(0);
  const pixels = () =>
    page.locator("canvas").evaluate((canvas) => {
      const gl = canvas.getContext("webgl2")!;
      const data = new Uint8Array(canvas.width * canvas.height * 4);
      gl.readPixels(
        0,
        0,
        canvas.width,
        canvas.height,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        data,
      );
      const opaque = [0, 0];
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 250) continue;
        const side = (i / 4) % canvas.width < canvas.width / 2 ? 0 : 1;
        opaque[side]++;
      }
      return opaque;
    });
  // Both portraits are drawn; the listener's slot is visible, not speaking.
  await expect.poll(async () => (await pixels())[0]).toBeGreaterThan(1000);
  await expect.poll(async () => (await pixels())[1]).toBeGreaterThan(1000);
  await expect(page.locator(".stage-slot.right")).toBeVisible();
  await expect(page.locator(".stage-slot.right")).not.toHaveClass(/speaking/);
  const portrait = page.locator(".stage-slot.speaking .stage-portrait");
  await portrait.hover();
  await expect(page.locator(".avatar-rings")).toBeVisible();
  await expect(page.locator(".avatar-ring-popover")).toHaveCSS(
    "border-top-width",
    "0px",
  );
  await expect(
    page.locator(".avatar-picker-hint, .avatar-option-tabs, .avatar-bulk"),
  ).toHaveCount(0);
  // The line's model shows its options at once.
  await expect(page.locator(".avatar-ring-item.outer").first()).toBeVisible();
  const beforeExplore = await saved(page);
  await page.getByRole("button", { name: "桂 PNGTuber", exact: true }).hover();
  await expect(page.locator(".avatar-ring-item.state")).toHaveCount(2);
  expect((await saved(page)).collections).toEqual(beforeExplore.collections);
  // Leaving without clicking restores the saved image, including keyboard focus from earlier clicks.
  await page.mouse.move(0, 0);
  await expect(page.locator(".avatar-rings")).toHaveCount(0);
  await portrait.hover();
  await expect(page.locator(".avatar-rings")).toBeVisible();
  await page.getByRole("button", { name: "桂 PNGTuber", exact: true }).hover();
  // The outer arc changes from the saved model's options to the hovered one's.
  const state = page.locator('.avatar-ring-item.state[data-model-id="site:k-png"]').last();
  await expect(state).toBeVisible();
  const chosenState = await state.getAttribute("data-choice-id");
  await state.click();
  const chosen = (await saved(page)).collections[0].avatars.lines[firstUuid][
    "gintama:katsura"
  ];
  expect(chosen.modelId).toBe("site:k-png");
  expect(chosen.stateByModel["site:k-png"]).toBe(chosenState);
  await page.mouse.move(0, 0);
  await expect(page.locator(".avatar-rings")).toHaveCount(0);
  await page.screenshot({
    path: "/private/tmp/wsw-avatar-reader-desktop.png",
    animations: "disabled",
  });
  await page.getByRole("button", { name: "下一句", exact: true }).click();
  await expect.poll(async () => (await pixels())[1]).toBeGreaterThan(1000);
  await expect.poll(async () => (await pixels())[0]).toBeGreaterThan(1000);
  await expect(page.locator(".stage-slot.left")).not.toHaveClass(/speaking/);
  await page.getByRole("button", { name: "上一句", exact: true }).click();
  await expect(page.locator(".stage-slot.left")).toHaveClass(/speaking/);
  await page.getByRole("button", { name: "下一句", exact: true }).click();
  await page.locator(".stage-slot.speaking .stage-portrait").click();
  await page.locator(".avatar-ring-item.model").first().hover();
  await expect(page.locator(".avatar-ring-item.state")).toHaveCount(2);
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".stage-slot.speaking .stage-portrait").click();
  await expect(page.locator(".stage-slot.speaking .stage-portrait")).toHaveCSS(
    "outline-style",
    "none",
  );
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
  await linePicker(row);
  await upload(page);
  await linePicker(row);
  await page.locator(".avatar-state-options .avatar-choice").last().click();
  await page.keyboard.press("Escape");
  const original = (await saved(page)).collections[0];
  await page.getByRole("button", { name: "← 角色后台", exact: true }).click();
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "导出全部", exact: true }).click();
  const download = await pending;
  const backup = JSON.parse(await readFile((await download.path())!, "utf8"));
  expect(backup.collections[0].avatars).toEqual(original.avatars);
  const context = await browser.newContext();
  const other = await context.newPage();
  try {
    await open(other);
    await other.locator("#import-file").setInputFiles({
      name: "backup.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(backup)),
    });
    await other.getByRole("button", { name: "确认导入", exact: true }).click();
    const uuid = Object.keys(original.avatars.lines)[0];
    await other.locator(`.reading-line[data-id="${uuid}"] > .avatar`).click();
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
        motions: [{ id: "breath", label: "breath" }],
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
  await linePicker(row);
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
  await linePicker(row);
  await page
    .locator(".avatar-state-options")
    .getByRole("button", { name: /Dim/ })
    .click();
  await page
    .locator(".avatar-motion-options")
    .getByRole("button", { name: /breath/ })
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
    stateByModel: Record<string, string | null>;
    motionByModel: Record<string, string | null>;
  };
  expect(appearance.stateByModel[appearance.modelId]).toBe("dim");
  expect(appearance.motionByModel[appearance.modelId]).toBe("breath");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "演绎模式", exact: true }).click();
  await expect(
    page.locator(".stage-slot.speaking .stage-portrait"),
  ).toHaveAttribute("data-render-state", "ready");
  await page.locator(".stage-slot.speaking .stage-portrait").click();
  await page.locator(".avatar-ring-item.model").first().hover();
  await expect(page.locator(".avatar-option-tabs")).toHaveCount(0);
  await expect(
    page.locator('.avatar-ring-item.state[data-choice-id="dim"]'),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.locator('.avatar-ring-item.motion[data-choice-id="breath"]'),
  ).toHaveAttribute("aria-pressed", "true");
  await page.screenshot({
    path: "/private/tmp/wsw-avatar-dual-picker.png",
    animations: "disabled",
  });
});

test("a later line shows its inherited state and can explicitly reset it to default", async ({
  page,
}) => {
  await open(page);
  const first = page.locator(".reading-line").first();
  const uuid = (await first.getAttribute("data-id"))!;
  const speaker = (await first
    .locator("button.avatar")
    .getAttribute("aria-label"))!;
  await linePicker(first);
  await upload(page);
  await linePicker(first);
  await page.locator(".avatar-state-options .avatar-choice").last().click();
  await page.keyboard.press("Escape");
  const initial = (await saved(page)).collections[0].avatars.lines[uuid];
  const character = Object.keys(initial)[0];
  const modelId = initial[character].modelId;
  const next = page
    .locator(".reading-line")
    .filter({ has: page.getByRole("button", { name: speaker, exact: true }) })
    .nth(1);
  const nextId = (await next.getAttribute("data-id"))!;
  await linePicker(next);
  await expect(
    page.locator(".avatar-state-options .avatar-choice").last(),
  ).toHaveAttribute("aria-pressed", "true");
  await page.locator(".avatar-state-options .avatar-choice").first().click();
  expect(
    (await saved(page)).collections[0].avatars.lines[nextId][character]
      .stateByModel[modelId],
  ).toBeNull();
  expect(
    (await saved(page)).collections[0].avatars.lines[uuid][character]
      .stateByModel[modelId],
  ).toBe("state:1");
  await page.keyboard.press("Escape");
  await linePicker(next);
  await expect(
    page.locator(".avatar-state-options .avatar-choice").first(),
  ).toHaveAttribute("aria-pressed", "true");
});

test("a picture ignores a saved 动作, and swapped out and back it still draws its state's background", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await open(page);
  const uuid = (await page
    .locator(".reading-line")
    .first()
    .getAttribute("data-id"))!;
  // 桂's first line on his site picture, 开心, with a 动作 saved while
  // pictures still listed them.
  await page.evaluate((uuid) => {
    const key = "whosayswhat.reader.v2";
    const data = JSON.parse(localStorage.getItem(key)!);
    const picture = "site:katsura:portrait";
    data.collections[0].avatars ??= { lines: {} };
    data.collections[0].avatars.lines[uuid] = {
      "gintama:katsura": {
        modelId: picture,
        stateByModel: { [picture]: "happy" },
        motionByModel: { [picture]: "breath" },
      },
    };
    localStorage.setItem(key, JSON.stringify(data));
  }, uuid);
  await page.reload();
  await page.getByRole("button", { name: "演绎模式", exact: true }).click();
  const portrait = page.locator(".stage-slot.speaking .stage-portrait");
  await expect(portrait).toHaveAttribute("data-character-id", "gintama:katsura");
  await expect(portrait).toHaveAttribute("data-render-state", "ready");
  await expect(portrait.locator(".avatar-load-error")).toHaveCount(0);
  // Let 开心's background appear, preview the chibi, and come back.
  await page.waitForTimeout(300);
  await portrait.click();
  await page.locator('.avatar-ring-item.model[aria-label="Q版"]').hover();
  await page.waitForTimeout(600);
  await page.keyboard.press("Escape");
  await expect(page.locator(".popover")).toHaveCount(0);
  await expect(portrait).toHaveAttribute("data-render-state", "ready");
  // 认真's aura is drawn from the picture: the new one, not the old.
  await portrait.click();
  await page.getByRole("button", { name: "管理模型", exact: true }).click();
  await page
    .locator(".avatar-state-options")
    .getByRole("button", { name: /认真/ })
    .click();
  await expect(portrait).toHaveAttribute("data-render-state", "ready");
  await page.waitForTimeout(300);
  expect(errors).toEqual([]);
});

test("a model that loads after failing drops its 加载失败 note", async ({
  page,
}) => {
  // 桂's site picture cannot be fetched at first.
  const file = "**/avatars/katsura/layer1.png";
  await page.route(file, (route) => route.abort());
  await open(page);
  await page.getByRole("button", { name: "演绎模式", exact: true }).click();
  const portrait = page.locator(".stage-slot.speaking .stage-portrait");
  await expect(portrait).toHaveAttribute("data-character-id", "gintama:katsura");
  await expect(portrait).toHaveAttribute("data-render-state", "error");
  await expect(portrait.locator(".avatar-load-error")).toHaveCount(1);
  // Previewing it again loads it into the same portrait.
  await page.unroute(file);
  await portrait.click();
  await page.locator('.avatar-ring-item.model[aria-label="立绘0"]').hover();
  await expect(portrait).toHaveAttribute("data-render-state", "ready");
  await expect(portrait.locator(".avatar-load-error")).toHaveCount(0);
});

test("a long row on the stage's arcs moves one item a step, wraps round and opens on the choice", async ({
  page,
}) => {
  await open(page);
  await page.getByRole("button", { name: "演绎模式", exact: true }).click();
  const portrait = page.locator(".stage-slot.speaking .stage-portrait");
  await expect(portrait).toHaveAttribute("data-render-state", "ready");
  await portrait.click();
  // 桂's picture: 「默认」 and all of his set's states, more than the arc holds.
  const all = ["默认", ...statesIn(setOf("gintama:katsura")).map(([id]) => id)];
  const shown = () =>
    page
      .locator(".avatar-ring-arc.state .avatar-ring-item.state")
      .evaluateAll((items) => items.map((item) => (item as HTMLElement).dataset.choiceId || "默认"));
  const first = await shown();
  expect(first.length).toBeGreaterThan(2);
  expect(first.length).toBeLessThan(all.length);
  const window = (offset: number) =>
    Array.from({ length: first.length }, (_, i) => all[(i + offset + all.length) % all.length]);
  expect(first).toEqual(window(0));
  const next = page.getByRole("button", { name: "下一个表情", exact: true });
  const previous = page.getByRole("button", { name: "上一个表情", exact: true });
  await next.click();
  expect(await shown()).toEqual(window(1));
  await previous.click();
  await previous.click();
  expect(await shown()).toEqual(window(-1));
  // The wheel: one step however many events come at once.
  const item = (await page.locator(".avatar-ring-arc.state .avatar-ring-item.state").nth(2).boundingBox())!;
  await page.mouse.move(item.x + item.width / 2, item.y + item.height / 2);
  await page.mouse.wheel(0, 100);
  await page.mouse.wheel(0, 100);
  await expect.poll(shown).toEqual(window(0));
  // The models, then 「沿用」 and 「管理模型」, which never scroll.
  const models = page.locator(".avatar-ring-arc.model .avatar-ring-item");
  await expect(models.nth(-2)).toHaveAttribute("aria-label", /^沿用/);
  await expect(models.last()).toHaveAttribute("aria-label", "管理模型");
  // A choice out of the first window is in view when the arcs open again.
  const last = all.at(-1)!;
  await previous.click();
  await page.locator(`.avatar-ring-item.state[data-choice-id="${last}"]`).click();
  await page.mouse.move(0, 0);
  await expect(page.locator(".avatar-rings")).toHaveCount(0);
  await portrait.click();
  await expect(page.locator(`.avatar-ring-item.state[data-choice-id="${last}"]`)).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("the chibi is every character's model: drawn on the stage, chosen on a line, saved as 「chibi」", async ({
  page,
}) => {
  await open(page);
  const first = page
    .locator(".reading-line")
    .filter({ has: page.locator(':scope > .avatar[aria-label^="桂"]') })
    .first();
  await linePicker(first);
  const chibi = page
    .locator(".avatar-model-options")
    .getByRole("button", { name: "Q版", exact: true });
  // Its picture is drawn by the site's code.
  await expect(chibi.locator("img")).toHaveCount(1);
  await chibi.click();
  await page.keyboard.press("Escape");
  const uuid = await first.getAttribute("data-id");
  expect(
    (await saved(page)).collections[0].avatars.lines[uuid!]["gintama:katsura"]
      .modelId,
  ).toBe("chibi");
  await page.getByRole("button", { name: "演绎模式", exact: true }).click();
  const portrait = page.locator(".stage-portrait").first();
  await expect(page.locator('.stage-portrait[data-model-kind="chibi"]')).not.toHaveCount(0);
  await expect(portrait).toHaveAttribute("data-render-state", "ready");
});

test("a line's chibi takes a 表情 from the faces it draws, saved under 「chibi」 and shown on the stage", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await open(page);
  const first = page.locator(".reading-line").first();
  const uuid = (await first.getAttribute("data-id"))!;
  await linePicker(first);
  await page
    .locator(".avatar-model-options")
    .getByRole("button", { name: "Q版", exact: true })
    .click();
  // 默认 and the seven faces; no 动作.
  const states = page.locator(".avatar-state-options .avatar-choice");
  await expect(states).toHaveCount(8);
  await expect(page.locator(".avatar-motion-options")).toHaveCount(0);
  await page
    .locator(".avatar-state-options")
    .getByRole("button", { name: /犯困/ })
    .click();
  const line = (await saved(page)).collections[0].avatars.lines[uuid][
    "gintama:katsura"
  ];
  expect(line).toMatchObject({ modelId: "chibi", stateByModel: { chibi: "sleepy" } });
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "演绎模式", exact: true }).click();
  const portrait = page.locator(".stage-slot.speaking .stage-portrait");
  await expect(portrait).toHaveAttribute("data-model-kind", "chibi");
  await expect(portrait).toHaveAttribute("data-render-state", "ready");
  await portrait.click();
  await page.getByRole("button", { name: "管理模型", exact: true }).click();
  await expect(
    page.locator(".avatar-state-options").getByRole("button", { name: /犯困/ }),
  ).toHaveAttribute("aria-pressed", "true");
  expect(errors).toEqual([]);
});
