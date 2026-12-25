import { test, expect, type Page } from "./fixtures";
import { readFile, writeFile } from "node:fs/promises";
import { castKatsuraTakasugi } from "./cast";
import { setOf, stateIn } from "../src/image/states";

// These tests read with 桂 and 高杉 in the cast.
test.beforeEach(({ page }) => castKatsuraTakasugi(page));

test.use({ headless: false });
test.skip(
  Boolean(process.env.CI),
  "Requires native desktop PiP and window minimization",
);
const image =
  "app/public/models/layered-demo/layers/67f7b418c23281a77805e39e.png";
async function open(page: Page) {
  const png = await readFile(image);
  const layered = await readFile("untitled-pixi-live2d-engine/pngtuber/tests/fixtures/layered-package.zip");
  // Built-in defaults now come from the site character catalog.
  await page.route(
    (url) => url.pathname === "/characters.json",
    async (route) => {
      const json = await (await route.fetch()).json();
      const defaults: Record<string, string> = { "桂": "site:k-image", "高杉": "site:t-image" };
      for (const c of json.characters)
        c.defaultModelId = defaults[c.name] ?? "chibi";
      await route.fulfill({ json });
    },
  );
  await page.route("**/avatars/catalog.json", (route) =>
    route.fulfill({
      json: {
        models: [
          {
            id: "site:k-image",
            characterId: "gintama:katsura",
            name: "桂图片",
            kind: "image",
            file: "image.png",
          },
          {
            id: "site:k-png",
            characterId: "gintama:katsura",
            name: "桂分层模型",
            kind: "pngtuber",
            file: "layered.zip",
          },
          {
            id: "site:t-image",
            characterId: "gintama:takasugi",
            name: "高杉图片",
            kind: "image",
            file: "image.png",
          },
        ],
      },
    }),
  );
  await page.route("**/avatars/image.png", (route) =>
    route.fulfill({ contentType: "image/png", body: png }),
  );
  await page.route("**/avatars/layered.zip", (route) =>
    route.fulfill({ contentType: "application/zip", body: layered }),
  );
  await page.goto("/#/read");
  await expect(page.locator(".reading-line").first()).toBeVisible();
  await page.getByLabel("跳到集数", { exact: true }).selectOption("17");
  await page.getByRole("button", { name: "逐句模式", exact: true }).click();
  await expect(
    page.locator('.stage-portrait[data-render-state="ready"]'),
  ).toHaveCount(2);
}
const readerPreferences = (page: Page) =>
  page.evaluate(() =>
    JSON.parse(localStorage.getItem("whosayswhat.reader.v2")!).collections.map(
      (item: { avatars?: unknown }) => item.avatars ?? null,
    ),
  );
async function drag(page: Page) {
  const portrait = page.locator(".stage-slot.left .stage-portrait");
  const box = (await portrait.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 12, box.y + box.height / 2, {
    steps: 2,
  });
  await page.mouse.move(box.x + box.width + 55, box.y + box.height / 2, {
    steps: 4,
  });
  await page.mouse.up();
}
function pipState(page: Page) {
  return page.evaluate(() => {
    const pip = (
      window as Window & { documentPictureInPicture: { window: Window | null } }
    ).documentPictureInPicture.window;
    if (!pip || pip.closed) return null;
    const root = pip.document.querySelector<HTMLElement>(".floating-avatar");
    return {
      canvas: pip.document.querySelectorAll(".floating-viewport canvas").length,
      model: pip.document.querySelector<HTMLSelectElement>("select")?.value,
      state: root?.dataset.stateId,
      motion: root?.dataset.motionId,
      status: pip.document.querySelector(".floating-status")?.textContent,
      error: pip.document
        .querySelector(".floating-status")
        ?.getAttribute("data-error"),
    };
  });
}

test("drag floats one character independently; native close restores current reader settings", async ({
  page,
}) => {
  test.setTimeout(90000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await open(page);
  const before = await readerPreferences(page);
  await drag(page);
  await expect.poll(async () => (await pipState(page))?.canvas).toBe(1);
  await expect(page.locator(".stage-slot.left")).toHaveClass(/avatar-detached/);
  // The floating character's slot draws nothing; the listener stays (dimmed).
  await expect(page.locator(".stage-slot.right .stage-portrait")).toBeVisible();
  await expect(
    page.locator('.stage-slot.left .stage-portrait[data-render-state="ready"]:visible'),
  ).toHaveCount(0);
  expect(await page.locator("canvas").count()).toBe(1);
  expect((await pipState(page))?.model).toBe("site:k-image");
  const pipPage = page
    .context()
    .pages()
    .find((candidate) => candidate !== page);
  if (pipPage) {
    await pipPage.setViewportSize({ width: 300, height: 360 });
    await pipPage.locator(".floating-viewport").hover();
    await expect(pipPage.locator(".floating-tools")).toHaveCSS("opacity", "1");
    await pipPage.screenshot({ path: "/private/tmp/floating-window.png" });
  }
  await page.evaluate(() => {
    const pip = (
      window as Window & { documentPictureInPicture: { window: Window } }
    ).documentPictureInPicture.window;
    (pip.document.querySelector(".floating-viewport") as HTMLElement).click();
  });
  // An image's click picks one of its owner's states (image/states.ts).
  await expect.poll(async () => (await pipState(page))?.state).not.toBe("");
  // A state whose base motion is none leaves the picture still: pick one that
  // moves, so the minimized-window check measures actual rendered changes.
  const still = (id = "") =>
    stateIn(setOf("gintama:katsura"), id)?.motion === "none";
  for (
    let attempt = 0;
    still((await pipState(page))?.state) && attempt < 20;
    attempt++
  ) {
    const previous = (await pipState(page))?.state;
    await page.evaluate(() => {
      const pip = (
        window as Window & { documentPictureInPicture: { window: Window } }
      ).documentPictureInPicture.window;
      (pip.document.querySelector(".floating-viewport") as HTMLElement).click();
    });
    await expect
      .poll(async () => (await pipState(page))?.state)
      .not.toBe(previous);
  }
  const pixelHash = () =>
    page.evaluate(() => {
      const pip = (
        window as Window & { documentPictureInPicture: { window: Window } }
      ).documentPictureInPicture.window;
      const canvas = pip.document.querySelector(".floating-viewport canvas")!;
      const gl = canvas.getContext("webgl2")!;
      const pixels = new Uint8Array(canvas.width * canvas.height * 4);
      gl.readPixels(
        0,
        0,
        canvas.width,
        canvas.height,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        pixels,
      );
      let hash = 0;
      for (let i = 0; i < pixels.length; i += 13)
        hash = (Math.imul(hash, 31) + pixels[i]!) | 0;
      return hash;
    });
  const cdp = await page.context().newCDPSession(page);
  const { windowId } = await cdp.send("Browser.getWindowForTarget");
  try {
    await cdp.send("Browser.setWindowBounds", {
      windowId,
      bounds: { windowState: "minimized" },
    });
    await expect
      .poll(
        async () =>
          (await cdp.send("Browser.getWindowBounds", { windowId })).bounds
            .windowState,
      )
      .toBe("minimized");
    const first = await pixelHash();
    await expect.poll(pixelHash).not.toBe(first);
  } finally {
    await cdp.send("Browser.setWindowBounds", {
      windowId,
      bounds: { windowState: "normal" },
    });
    await page.bringToFront();
    await cdp.detach();
  }

  await page.evaluate(() => {
    const pip = (
      window as Window & { documentPictureInPicture: { window: Window } }
    ).documentPictureInPicture.window;
    const select = pip.document.querySelector("select")!;
    select.value = "site:k-png";
    select.dispatchEvent(new Event("change"));
  });
  await expect
    .poll(async () => (await pipState(page))?.status)
    .toBe("点击角色，随机表情或动作");
  await page.evaluate(() => {
    const pip = (
      window as Window & { documentPictureInPicture: { window: Window } }
    ).documentPictureInPicture.window;
    (pip.document.querySelector(".floating-viewport") as HTMLElement).click();
  });
  await expect.poll(async () => (await pipState(page))?.state).toBe("state:1");
  expect(await readerPreferences(page)).toEqual(before);
  await page.getByRole("button", { name: "下一句", exact: true }).click();
  expect((await pipState(page))?.model).toBe("site:k-png");
  expect((await pipState(page))?.state).toBe("state:1");
  expect(await readerPreferences(page)).toEqual(before);
  await page.screenshot({ path: "/private/tmp/floating-reader.png" });
  await page.evaluate(() =>
    (
      window as Window & { documentPictureInPicture: { window: Window } }
    ).documentPictureInPicture.window.close(),
  );
  await expect(page.locator(".stage-slot.left")).not.toHaveClass(
    /avatar-detached/,
  );
  await expect(
    page.locator('.stage-portrait[data-render-state="ready"]'),
  ).toHaveCount(2);
  expect(await readerPreferences(page)).toEqual(before);
  expect(errors).toEqual([]);
});

test("drag cancellation and rejected PiP leave the reader avatar and preferences intact", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, "documentPictureInPicture", {
      value: {
        requestWindow: () =>
          Promise.reject(
            new DOMException("Activation rejected", "NotAllowedError"),
          ),
      },
    }),
  );
  await open(page);
  const before = await readerPreferences(page);
  const box = (await page
    .locator(".stage-slot.left .stage-portrait")
    .boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 12, box.y + box.height / 2);
  await expect(page.locator(".avatar-drag-preview")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(page.locator(".avatar-drag-preview")).toHaveCount(0);
  await drag(page);
  await expect(page.locator("#toast")).toContainText("Activation rejected");
  await expect(
    page.locator('.stage-portrait[data-render-state="ready"]'),
  ).toHaveCount(2);
  await expect(page.locator(".avatar-detached")).toHaveCount(0);
  expect(await readerPreferences(page)).toEqual(before);
});

test("floating window imports a real Live2D model without changing the reader model", async ({
  page,
  context,
}) => {
  test.skip(!process.env.AVATAR_LIVE2D, "Requires a local Live2D archive");
  test.setTimeout(120000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  context.on("page", (other) =>
    other.on("pageerror", (error) => errors.push(error.message)),
  );
  await open(page);
  const before = await readerPreferences(page);
  await drag(page);
  await expect.poll(async () => (await pipState(page))?.canvas).toBe(1);
  await expect(page.locator(".stage-slot.left")).toHaveClass(/avatar-detached/);
  const pip = context.pages().find((other) => other !== page)!;
  await pip.setViewportSize({ width: 300, height: 420 });
  await pip
    .getByLabel("上传悬浮模型")
    .setInputFiles(process.env.AVATAR_LIVE2D!);
  await expect
    .poll(async () => (await pipState(page))?.model, { timeout: 90000 })
    .toMatch(/^[a-f0-9-]{36}$/);
  await expect(pip.locator(".floating-viewport canvas")).toHaveCount(1);
  await expect
    .poll(() =>
      pip.locator(".floating-viewport canvas").evaluate((canvas) => {
        const gl = canvas.getContext("webgl2")!;
        const pixels = new Uint8Array(canvas.width * canvas.height * 4);
        gl.readPixels(
          0,
          0,
          canvas.width,
          canvas.height,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          pixels,
        );
        let count = 0;
        for (let i = 3; i < pixels.length; i += 4) if (pixels[i]! > 0) count++;
        return count;
      }),
    )
    .toBeGreaterThan(1000);
  await pip.locator(".floating-viewport").click();
  await expect.poll(async () => (await pipState(page))?.state).not.toBe("");
  await expect(pip.locator(".floating-tools")).toHaveCSS("opacity", "1");
  await pip.screenshot({ path: "/private/tmp/floating-live2d.png" });
  expect(await readerPreferences(page)).toEqual(before);
  await pip.close();
  await expect(page.locator(".stage-slot.left")).not.toHaveClass(
    /avatar-detached/,
  );
  await expect(
    page.locator('.stage-portrait[data-render-state="ready"]'),
  ).toHaveCount(2);
  expect(await readerPreferences(page)).toEqual(before);
  expect(errors).toEqual([]);
});

test("「透明」 explains screen sharing first; a refused share keeps the solid background", async ({
  page,
}) => {
  // A refused share, without a real picker waiting for a person.
  await page.addInitScript(() => {
    navigator.mediaDevices.getDisplayMedia = () =>
      Promise.reject(new DOMException("Permission denied", "NotAllowedError"));
  });
  await open(page);
  await drag(page);
  await expect.poll(async () => (await pipState(page))?.canvas).toBe(1);
  const pip = page
    .context()
    .pages()
    .find((candidate) => candidate !== page)!;
  await pip.locator(".floating-viewport").hover();
  await pip.getByRole("button", { name: "透明", exact: true }).click();
  const explain = pip.getByRole("dialog", { name: "透明背景" });
  await expect(explain).toContainText("共享整个屏幕");
  await pip.screenshot({ path: "/private/tmp/floating-transparent.png" });
  await explain.getByRole("button", { name: "取消" }).click();
  await expect(explain).toBeHidden();
  await pip.locator(".floating-viewport").hover();
  await pip.getByRole("button", { name: "透明", exact: true }).click();
  await explain.getByRole("button", { name: "共享屏幕" }).click();
  await expect(pip.locator(".floating-status")).toHaveText("没有共享屏幕");
  await expect(pip.getByRole("button", { name: "停止共享" })).toBeHidden();
  // The window stays open on its solid background.
  expect((await pipState(page))?.canvas).toBe(1);
});

test("a backstage figure dropped on the lantern floats; the veranda and roster show it; closing brings it back", async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const okita = page.locator('.backstage-figure[data-id="gintama:okita"]');
  await expect(okita).toHaveAttribute("data-render-state", "ready");
  // Figures stand where they were placed at random and may overlap: press
  // on a point of 冲田 that no other figure covers.
  const grab = await okita.evaluate((root) => {
    const body = root.querySelector(".backstage-body")!;
    const r = body.getBoundingClientRect();
    for (let fy = 0.5; fy > 0.05; fy -= 0.1)
      for (const fx of [0.5, 0.3, 0.7, 0.15, 0.85]) {
        const x = r.left + r.width * fx,
          y = r.top + r.height * fy;
        if (document.elementFromPoint(x, y) === body) return { x, y };
      }
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  const lamp = await page.evaluate(() => {
    const r = document.querySelector("#paper-lantern")!.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await page.mouse.move(grab.x, grab.y);
  await page.mouse.down();
  await page.mouse.move(grab.x + 20, grab.y, { steps: 2 });
  // While carried, the lantern has its ring; over it, 「松开以悬浮」.
  const ring = page.locator(".lamp-target");
  await expect(ring).toBeVisible();
  await expect(ring).not.toHaveClass(/ready/);
  await page.mouse.move(lamp.x, lamp.y, { steps: 8 });
  await expect(ring).toHaveClass(/ready/);
  await expect(ring).toContainText("松开以悬浮");
  await page.mouse.up();
  await expect(ring).toBeHidden();
  await expect.poll(async () => (await pipState(page))?.canvas).toBe(1);
  // Floating: gone from the veranda at once, marked in the roster.
  await expect(okita).toHaveCount(0);
  await page.getByRole("button", { name: "人物栏", exact: true }).click();
  await expect(
    page.locator(".roster-row").filter({ hasText: "冲田" }),
  ).toContainText("浮窗中");
  // Closing the window brings 冲田 back to the veranda.
  await page.evaluate(() =>
    (
      window as Window & { documentPictureInPicture: { window: Window | null } }
    ).documentPictureInPicture.window?.close(),
  );
  await expect(okita).toHaveCount(1);
  await expect(
    page.locator(".roster-row").filter({ hasText: "冲田" }),
  ).not.toContainText("浮窗中");
});

