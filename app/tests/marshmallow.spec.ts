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
