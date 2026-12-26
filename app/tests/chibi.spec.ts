import { expect, test } from "./fixtures";
import {
  CHIBI,
  chibiId,
  chibiLook,
  chibiOwner,
  isChibiId,
  storedModelId,
} from "../src/chibi/id";

test("each character's chibi has its own in-memory ID; saved data spells every one 「chibi」", () => {
  const katsura = chibiLook({ color: "#2f556b", chibi: { base: "elizabeth" } });
  const sakura = chibiLook({ color: "#d94932" });
  expect(sakura).toEqual({ base: "stick", color: "#d94932" });
  const a = chibiId("gintama:katsura", katsura);
  const b = chibiId("ch_1", sakura);
  expect(a).not.toBe(b);
  expect(chibiId("gintama:katsura", katsura)).toBe(a);
  // A new colour is a new ID, so every cache and canvas redraws.
  expect(chibiId("ch_1", { ...sakura, color: "#5d9b4a" })).not.toBe(b);
  // Owners with colons are read back whole.
  expect(chibiOwner(a)).toBe("gintama:katsura");
  expect(chibiOwner(b)).toBe("ch_1");
  expect(isChibiId(a) && isChibiId(CHIBI)).toBe(true);
  expect(isChibiId("site:katsura:portrait")).toBe(false);
  expect(storedModelId(a)).toBe("chibi");
  expect(storedModelId("site:katsura:portrait")).toBe("site:katsura:portrait");
});

test("the three Elizabeth looks and the robe fit the frame and keep their moving parts", async ({ page }) => {
  await page.goto("/data/manifest.json");
  const samples = await page.evaluate(async () => {
    const path = "/src/chibi/adapter.ts";
    const { chibiAdapter, chibiPackage } = await import(path);
    const samples = [];
    for (const outfit of ["plain", "katsura", "takasugi", "stick"]) {
      const look = { base: outfit === "stick" ? "stick" : "elizabeth", outfit, color: "#2f8f83" };
      let step: (frame: { deltaMS: number }) => void;
      const ticker = {
        add(fn: typeof step) { step = fn; },
        remove(fn: typeof step) { if (fn !== step) throw new Error("Wrong ticker callback"); },
      };
      const avatar = await chibiAdapter.create(chibiPackage(look), { ticker });
      const { view, width, height } = avatar;
      const [body, head] = view.children;
      const bounds = view.getLocalBounds();
      const { x, y, width: w, height: h } = bounds;
      avatar.setSpeaking(true);
      step!({ deltaMS: 75 });
      const speaking = head.y < 0 && body.scale.y > 1;
      step!({ deltaMS: 2525 });
      const blinking = head.children.some((part: { scale: { y: number } }) => part.scale.y < 0.2);
      avatar.setReducedMotion(true);
      step!({ deltaMS: 50 });
      const still = head.y === 0 && body.scale.y === 1 &&
        head.children.every((part: { scale: { y: number } }) => part.scale.y === 1);
      avatar.destroy();
      samples.push({
        outfit, inside: x >= 0 && x + w <= width && y >= 5 && y + h <= height,
        floorGap: height - (y + h), speaking, blinking, still, destroyed: head.destroyed && body.destroyed,
      });
    }
    return samples;
  });
  for (const sample of samples) {
    expect(sample).toMatchObject({ inside: true, speaking: true, blinking: true, still: true, destroyed: true });
    expect(sample.floorGap).toBeLessThan(3);
  }
});

test("one colour dyes the robe from light to shade without changing the face or Elizabeth", async ({ page }) => {
  await page.goto("/data/manifest.json");
  const samples = await page.evaluate(async () => {
    const drawing = "/src/chibi/draw.ts";
    const picture = "/src/avatar/picture.ts";
    const thumbnail = "/src/chibi/thumbnail.ts";
    const { drawChibi, RIG } = await import(drawing);
    const { pictureRenderer } = await import(picture);
    const { chibiPicture } = await import(thumbnail);
    const renderer = await pictureRenderer();
    const frame = renderer.screen.clone();
    frame.width = RIG.width;
    frame.height = RIG.height;
    const robe = (color: string) => {
      const { view } = drawChibi({ base: "stick", color });
      const { pixels, width } = renderer.extract.pixels({ target: view, frame });
      const rgb = (x: number, y: number) => {
        const start = (y * width + x) * 4;
        return Array.from(pixels.slice(start, start + 3)) as number[];
      };
      const sample = { face: rgb(100, 84), light: rgb(90, 146), middle: rgb(100, 197), dark: rgb(120, 213) };
      view.destroy({ children: true });
      return sample;
    };
    const teal = "#2f8f83", pink = "#e06a8c";
    const elizabeth = (color: string, outfit?: string) => chibiPicture({ base: "elizabeth", color, outfit });
    const plain = await elizabeth(teal);
    const katsura = await elizabeth(teal, "katsura");
    const takasugi = await elizabeth(teal, "takasugi");
    return {
      teal: robe(teal), pink: robe(pink),
      unique: new Set([plain, katsura, takasugi]).size,
      fixed: katsura === await elizabeth(pink, "katsura"),
      fallback: plain === await elizabeth(teal, "unknown"),
    };
  });
  expect(samples).toMatchObject({ unique: 3, fixed: true, fallback: true });
  expect(samples.teal.face).toEqual(samples.pink.face);
  for (const [robe, dye] of [[samples.teal, [47, 143, 131]], [samples.pink, [224, 106, 140]]] as const) {
    for (const [i, channel] of dye.entries()) {
      expect(Math.abs(robe.middle[i] - channel)).toBeLessThan(6);
      expect(robe.light[i]).toBeGreaterThan(robe.middle[i]);
      expect(robe.dark[i]).toBeLessThan(robe.middle[i]);
    }
  }
});
