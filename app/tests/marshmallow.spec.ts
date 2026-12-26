import { expect, test } from "./fixtures";

test("the feet alternate with distance, keep contact and rest together after walking", async ({ page }) => {
  await page.goto("/data/manifest.json");
  const steps = await page.evaluate(async () => {
    const path = "/src/home/marshmallow.ts";
    const { Marshmallow } = await import(path);
    const base = new Marshmallow();
    base.draw(80, 100, "neutral");
    const left = base.front.getChildByLabel("left-foot");
    const right = base.front.getChildByLabel("right-foot");
    const feet = () => [left, right].map(({ x, y, rotation }) => ({ x, y, rotation }));
    const rest = feet();
    base.setGait(0, 0);
    const start = feet();
    base.setGait(0.25, 2);
    const first = feet();
    base.setFace("happy");
    const smiling = feet();
    base.setGait(0.75, 2);
    const second = feet();
    base.setGait(undefined, 8); // A hop lifts both feet with the base.
    const stopped = feet();
    base.destroy();
    return { rest, start, first, smiling, second, stopped, removed: left.destroyed && right.destroyed };
  });
  const [left, right] = steps.rest;
  expect(steps.start[0].x).toBeLessThan(left.x);
  expect(steps.first[0].y).toBeLessThan(left.y);
  expect(steps.first[1].y - 2).toBeCloseTo(right.y);
  expect(steps.smiling).toEqual(steps.first);
  expect(steps.second[1].y).toBeLessThan(right.y);
  expect(steps.second[0].y - 2).toBeCloseTo(left.y);
  expect(steps.stopped).toEqual(steps.rest);
  expect(steps.removed).toBe(true);
});

test("a spring moves the picture above its visible hem, even facing left", async ({ page }) => {
  await page.goto("/data/manifest.json");
  const result = await page.evaluate(async () => {
    const scenePath = "/src/avatar/scene.ts";
    const basePath = "/src/home/marshmallow.ts";
    const { AvatarScene } = await import(scenePath);
    const { Marshmallow } = await import(basePath);
    const scene = await AvatarScene.create(document.body, { placement: "free" });
    const canvas = new OffscreenCanvas(100, 100);
    canvas.getContext("2d")!.fillRect(10, 0, 60, 80);
    const blob = await canvas.convertToBlob();
    await scene.setModel("a", {
      kind: "image", entry: "a.png", files: [{ path: "a.png", blob }], emotions: [], warnings: [],
    });
    const base = new Marshmallow();
    base.draw(30, 50, "neutral");
    scene.fit("a", 0.5, 40 - base.imageY, base);
    const picture = base.front.parent.children[1];
    const sample = (flip: number, spring?: { lean: number; stretch: number }) => {
      scene.pose("a", { lift: 0, lean: 0, squash: 1, fade: 1, flip, spring });
      if (!base.front.destroyed) base.setFace("neutral", flip);
      const { x, y } = picture.toGlobal({ x: 50, y: 0 });
      const hem = [10, 70].map(x => picture.toGlobal({ x, y: 80 }).y);
      if (base.front.destroyed) return { x, y, hem };
      const floor = base.front.toGlobal({ x: 0, y: 0 }).y;
      // The larger patch of daylight stays on the left when the portrait turns.
      const litSide = base.front.children[0].toGlobal({ x: -12, y: -6 }).x;
      return { x, y, hem, floor, litSide };
    };
    const push = { lean: 0.2, stretch: 0.1 };
    const right = sample(1, push);
    const left = sample(-1, push);
    const rest = sample(1);
    sample(1, push);
    base.destroy();
    scene.fit("a", 0.5, 40);
    const off = sample(1);
    scene.dispose();
    return { right, left, rest, off };
  });
  expect(result.right.x).toBeGreaterThan(0);
  expect(result.right.y).toBeLessThan(result.rest.y);
  expect(result.right.hem).toEqual([-5, -5]);
  expect(result.right.floor).toBe(0);
  expect(result.right.litSide).toBeLessThan(0);
  expect(result.left).toEqual(result.right);
  expect(result.rest).toMatchObject({ x: 0, y: -45 });
  expect(result.off).toMatchObject({ x: 0, y: -40, hem: [0, 0] });
});
