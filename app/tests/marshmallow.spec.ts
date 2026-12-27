import { expect, test, type Page } from "./fixtures";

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

test("the cushion yields with the spring without moving the feet, shadow or hem", async ({ page }) => {
  await page.goto("/data/manifest.json");
  const { rest, up, down, reset } = await page.evaluate(async () => {
    const path = "/src/home/marshmallow.ts";
    const { Marshmallow } = await import(path);
    const base = new Marshmallow();
    const { height } = base.draw(30, 100, "neutral");
    base.setGait(0.25, 2);
    const front = base.front.getChildByLabel("front-cushion");
    const rear = base.back.getChildByLabel("rear-cushion");
    const fixed = [
      base.back.getChildByLabel("shadow"),
      base.front.getChildByLabel("left-foot"),
      base.front.getChildByLabel("right-foot"),
    ];
    const sample = () => {
      const top = front.toGlobal({ x: 0, y: -height });
      return {
        x: top.x, y: top.y, width: front.scale.x,
        rear: rear.toGlobal({ x: 0, y: -height }).x,
        hem: base.imageY,
        fixed: fixed.map(part => part.toGlobal({ x: 1, y: 1 })),
      };
    };
    const rest = sample();
    base.setSpring({ lean: 0.38, stretch: 0.14 });
    base.setFace("happy");
    const up = sample();
    base.setSpring({ lean: -0.38, stretch: -0.14 });
    const down = sample();
    base.setSpring(undefined);
    const reset = sample();
    base.destroy();
    return { rest, up, down, reset };
  });
  expect(up.x).toBeGreaterThan(0);
  expect(up.y).toBeLessThan(rest.y);
  expect(up.width).toBeLessThan(rest.width);
  expect(down.x).toBeLessThan(0);
  expect(down.y).toBeGreaterThan(rest.y);
  expect(down.y).toBeLessThan(rest.hem);
  expect(down.width).toBeGreaterThan(rest.width);
  for (const pose of [up, down]) {
    expect(pose.rear).toBeCloseTo(pose.x);
    expect(pose.hem).toBe(rest.hem);
    expect(pose.fixed).toEqual(rest.fixed);
  }
  expect(reset).toEqual(rest);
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
      if (!base.front.destroyed) base.setSpring(spring, flip);
      const { x, y } = picture.toGlobal({ x: 50, y: 0 });
      const hem = [10, 70].map(x => picture.toGlobal({ x, y: 80 }).y);
      if (base.front.destroyed) return { x, y, hem };
      const floor = base.front.toGlobal({ x: 0, y: 0 }).y;
      // The larger patch of daylight stays on the left when the portrait turns.
      const cushion = base.front.getChildByLabel("front-cushion");
      const litSide = cushion.toGlobal({ x: -12, y: -6 }).x;
      const bend = cushion.toGlobal({ x: 0, y: -6 }).x;
      return { x, y, hem, floor, litSide, bend };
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
  expect(result.right.bend).toBeGreaterThan(0);
  expect(result.left).toEqual(result.right);
  expect(result.rest).toMatchObject({ x: 0, y: -45 });
  expect(result.off).toMatchObject({ x: 0, y: -40, hem: [0, 0] });
});

async function showPicture(page: Page, base = true) {
  await page.goto("/data/manifest.json");
  await page.evaluate(async (base) => {
    const styles = "/src/style.css";
    const libraryPath = "/src/avatar/library.ts";
    const scenePath = "/src/home/scene.ts";
    const sceneryPath = "/src/home/scenery.ts";
    await import(styles);
    const { AvatarLibrary } = await import(libraryPath);
    const { BackstageScene } = await import(scenePath);
    const { scenery } = await import(sceneryPath);
    const library = await AvatarLibrary.open(new URL("/avatars/", location.href));
    const model = library.get("site:takasugi:portrait");
    const scene = new BackstageScene(library, {
      canFloat: () => true,
      float: async (id: string) => {
        document.body.dataset.floated = id;
        return false;
      },
      drawQuote: async () => undefined,
    });
    document.body.replaceChildren(scenery());
    scene.mount(document.body);
    Math.random = () => 0.7; // Stay idle between gestures.
    scene.update([{
      id: model.characterId, name: "高杉", color: "#333", model, models: [model.id],
      noBaseModelIds: base ? [] : [model.id],
    }]);
  }, base);
  const actor = page.locator(".backstage-figure");
  await expect(actor).toHaveAttribute("data-render-state", "ready");
  return actor;
}

test("the portrait pulls in place, only dragging the base can drop onto the lantern", async ({ page }) => {
  const actor = await showPicture(page);
  const handle = actor.locator(".backstage-base");
  const lamp = page.locator(".lamp-target");
  await expect(handle).toBeVisible();
  const box = (await actor.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 25, y - 10);
  await expect(actor).toHaveAttribute("data-pulling", "");
  await expect(actor.locator(".backstage-tag")).toBeHidden();
  await page.mouse.move(x, box.y + box.height + 30);
  await expect(lamp).toBeHidden();
  expect(await actor.boundingBox()).toEqual(box);
  await page.mouse.up();
  await expect(actor).not.toHaveAttribute("data-pulling");
  await expect(actor).not.toHaveAttribute("data-reaction");

  const bottom = (await handle.boundingBox())!;
  expect(bottom.height).toBeGreaterThanOrEqual(24);
  await page.mouse.move(x, bottom.y + 3);
  await page.mouse.down();
  await page.mouse.move(x - 60, y);
  await expect(actor).toHaveAttribute("data-carried", "");
  // The grab has its own face. Only a second reaction would indicate a click.
  await expect(actor).toHaveAttribute("data-reaction", /^face:(surprised|speechless)$/);
  await actor.evaluate((node) => node.removeAttribute("data-reaction"));
  await expect(lamp).toBeVisible();
  const target = (await lamp.boundingBox())!;
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2);
  await expect(lamp).toHaveClass(/ready/);
  await page.mouse.up();
  await expect(page.locator("body")).toHaveAttribute("data-floated", "gintama:takasugi");
  await expect(actor).not.toHaveAttribute("data-reaction");
  await actor.locator(".backstage-body").press("Enter");
  await expect(actor).toHaveAttribute("data-reaction", /\w+/);
});

test("Escape cancels a pull and reduced motion restores whole-picture carrying", async ({ page }) => {
  const actor = await showPicture(page);
  await expect(actor).toHaveAttribute("data-pullable", "");
  const box = (await actor.boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 25, y);
  await expect(actor).toHaveAttribute("data-pulling", "");
  await page.keyboard.press("Escape");
  await expect(actor).not.toHaveAttribute("data-pulling");
  await page.mouse.move(x, y);
  await page.mouse.up();
  await expect(actor).not.toHaveAttribute("data-reaction");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(actor.locator(".backstage-base")).toBeHidden();
  await page.mouse.down();
  await page.mouse.move(x - 60, y);
  await expect(actor).toHaveAttribute("data-carried", "");
  await page.mouse.up();
  await expect.poll(async () => (await actor.boundingBox())!.x).toBeCloseTo(box.x - 60, 0);
});

test("without a base the portrait still moves, and a short press still clicks", async ({ page }) => {
  const actor = await showPicture(page, false);
  const box = (await actor.boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 60, y);
  await expect(actor).toHaveAttribute("data-carried", "");
  // The grab has its own face. Only a second reaction would indicate a click.
  await expect(actor).toHaveAttribute("data-reaction", /^face:(surprised|speechless)$/);
  await actor.evaluate((node) => node.removeAttribute("data-reaction"));
  await page.mouse.up();
  await expect.poll(async () => (await actor.boundingBox())!.x).toBeCloseTo(box.x - 60, 0);
  await expect(actor).not.toHaveAttribute("data-reaction");
  await actor.locator(".backstage-body").click();
  await expect(actor).toHaveAttribute("data-reaction", /\w+/);
});
