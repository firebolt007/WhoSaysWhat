import { expect, test } from "./fixtures";
import { classifyFraming, measureBottomEdge } from "../src/avatar/framing";

// A 20 × 20 frame; `paint(x0, y0, x1, y1)` fills a block, both ends included.
function frame(...blocks: [number, number, number, number][]) {
  const width = 20,
    height = 20;
  const data = new Uint8ClampedArray(width * height * 4);
  for (const [x0, y0, x1, y1] of blocks)
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) data[(y * width + x) * 4 + 3] = 255;
  return { data, width, height };
}

test("a whole body: a margin under the feet, or feet touching the edge", () => {
  // Head and body, then two feet, with empty rows below.
  expect(classifyFraming(frame([6, 1, 13, 14], [6, 15, 8, 16], [11, 15, 13, 16]))).toBe("full");
  // The same figure standing on the frame's bottom edge: two narrow feet.
  expect(classifyFraming(frame([6, 3, 13, 16], [6, 17, 7, 19], [12, 17, 13, 19]))).toBe("full");
});

test("half body: the drawing is cut straight across the bottom edge", () => {
  // A head on shoulders that run off the bottom of the frame.
  expect(classifyFraming(frame([7, 2, 12, 9], [3, 10, 16, 19]))).toBe("half");
  // A picture with its own background is cut the same way.
  expect(classifyFraming(frame([0, 0, 19, 19]))).toBe("half");
});

test("nothing drawn counts as a whole body", () => {
  expect(classifyFraming(frame())).toBe("full");
});

test("the base follows the hem, ignoring transparent margins and a sword tip", () => {
  const picture = frame([2, 4, 11, 16], [15, 11, 15, 19], [19, 19, 19, 19]);
  expect(measureBottomEdge(picture)).toEqual({ centerX: 0.35, width: 0.5, bottomY: 0.85 });
});

test("the base spans both feet, including the empty space between them", () => {
  const feet = frame([4, 2, 15, 14], [5, 15, 7, 18], [13, 15, 14, 18]);
  expect(measureBottomEdge(feet)).toEqual({ centerX: 0.5, width: 0.5, bottomY: 0.95 });
});

test("the lower sleeve and the hem both contribute, but the raised arm does not", () => {
  const picture = frame([0, 0, 17, 7], [5, 8, 12, 18], [14, 11, 16, 19]);
  // Two rows at the bottom of a 64-pixel-tall frame are in the same band.
  const data = new Uint8Array(20 * 64 * 4);
  data.set(picture.data);
  expect(measureBottomEdge({ data, width: 20, height: 64 })).toEqual({
    centerX: 0.55, width: 0.6, bottomY: 20 / 64,
  });
});

test("a narrow tip below a broad hem does not lower the contact point", () => {
  const picture = frame([1, 0, 14, 18], [17, 15, 18, 19]);
  const data = new Uint8Array(20 * 64 * 4);
  data.set(picture.data);
  expect(measureBottomEdge({ data, width: 20, height: 64 })).toEqual({
    centerX: 0.4, width: 0.7, bottomY: 19 / 64,
  });
});

test("a solid photo uses the whole edge, a transparent picture has no edge", () => {
  expect(measureBottomEdge(frame([0, 0, 19, 19]))).toEqual({ centerX: 0.5, width: 1, bottomY: 1 });
  expect(measureBottomEdge(frame())).toBeNull();
  expect(measureBottomEdge(frame([6, 9, 6, 10]))).toEqual({ centerX: 0.325, width: 0.05, bottomY: 0.55 });
});

test("an image keeps its first frame's edge across library opens and metadata repair", async ({ page }) => {
  await page.goto("/data/manifest.json");
  const result = await page.evaluate(async () => {
    const path = "/src/avatar/library.ts";
    const { AvatarLibrary } = await import(path);
    const base = new URL("/avatars/", location.href);
    const sheet = new OffscreenCanvas(512, 256);
    const ctx = sheet.getContext("2d")!;
    ctx.fillRect(32, 64, 128, 128);
    ctx.fillRect(256, 0, 256, 256);
    const file = new File([await sheet.convertToBlob()], "pair.png", { type: "image/png" });
    const library = await AvatarLibrary.open(base);
    const model = await library.import("gintama:katsura", file, {
      imageAnimation: { spritesheet: { columns: 2, rows: 1 } },
    });
    library.dispose();
    const reopened = await AvatarLibrary.open(base);
    const persisted = reopened.get(model.id).bottomEdge;
    reopened.dispose();

    // Keep the existing thumbnail and framing to exercise edge-only repair.
    const repositoryPath = "/src/avatar/repository.ts";
    const { AvatarRepository } = await import(repositoryPath);
    const repository = await AvatarRepository.open();
    const [record] = (await repository.read()).models;
    delete record.bottomEdge;
    await repository.updateMetadata(record);
    const repair = await AvatarLibrary.open(base);
    await repair.fillPictures();
    const [fixed] = (await repository.read()).models;
    repair.dispose();
    repository.close();
    return [model.bottomEdge, persisted, fixed.bottomEdge];
  });
  const edge = { centerX: 0.375, width: 0.5, bottomY: 0.75 };
  expect(result).toEqual([edge, edge, edge]);
});

test("turning off a picture's base keeps the visible hem on the floor without reloading", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/data/manifest.json");
  const result = await page.evaluate(async () => {
    const libraryPath = "/src/avatar/library.ts";
    const scenePath = "/src/home/scene.ts";
    const { AvatarLibrary } = await import(libraryPath);
    const { BackstageScene } = await import(scenePath);
    const library = await AvatarLibrary.open(new URL("/avatars/", location.href));
    const canvas = new OffscreenCanvas(100, 100);
    canvas.getContext("2d")!.fillRect(20, 0, 60, 80);
    const file = new File([await canvas.convertToBlob()], "hem.png", { type: "image/png" });
    const model = await library.import("gintama:takasugi", file);
    const scene = new BackstageScene(library, {});
    scene.mount(document.body);
    scene.host.style.cssText = "width:1000px;height:720px";
    const figure = { id: model.characterId, name: "高杉", color: "#333", model, models: [model.id] };
    const show = (noBaseModelIds?: string[]) => scene.update([{ ...figure, noBaseModelIds }]);
    show();
    // A preference changed during loading should apply to the first frame.
    show([model.id]);
    const actor = document.querySelector<HTMLElement>(".backstage-figure")!;
    while (!actor.dataset.renderState || actor.dataset.renderState === "loading")
      await new Promise(requestAnimationFrame);
    const snapshot = () => ({
      state: actor.dataset.renderState,
      ratio: parseFloat(actor.style.height) / parseFloat(actor.style.width),
    });
    const off = snapshot();
    show(["another-image"]);
    const on = snapshot();
    show([model.id]);
    const offAgain = snapshot();
    show();
    const defaultOn = snapshot();
    scene.dispose();
    library.dispose();
    return { off, on, offAgain, defaultOn };
  });
  expect(result.off.state).toBe("ready");
  expect(result.off.ratio).toBeCloseTo(0.8);
  expect(result.on.state).toBe("ready");
  expect(result.on.ratio).toBeCloseTo(0.8 + 0.12 - 0.02);
  expect(result.offAgain).toEqual(result.off);
  expect(result.defaultOn).toEqual(result.on);
});
