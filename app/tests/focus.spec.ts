import { expect, test } from "./fixtures";

test("the scene directs one companion to read, keeps the drawing through a turn and releases it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/data/manifest.json");
  const result = await page.evaluate(async () => {
    const css = "/src/style.css";
    const lib = "/src/avatar/library.ts";
    const scenePath = "/src/home/scene.ts";
    await import(css);
    const { AvatarLibrary } = await import(lib);
    const { BackstageScene } = await import(scenePath);
    const library = await AvatarLibrary.open(new URL("/avatars/", location.href));
    const owner = { id: "ch_me", name: "青川", color: "#2f8f83" };
    library.useCharacters(() => owner);
    const scene = new BackstageScene(library, { canFloat: () => false });
    document.body.replaceChildren();
    scene.mount(document.body);
    const figure = { ...owner, model: library.get("chibi", owner.id), models: ["chibi"] };
    scene.update([figure]);
    await scene.queue;
    scene.scene.pause();
    const p = scene.placed.get(owner.id);
    const id = owner.id;
    const ok = scene.startFocus(id, "bookreading", "one");
    const locked = scene.actorsLayer.inert;
    const duplicate = scene.startFocus(id, "letterwriting", "another");
    const tick = (dt: number) => {
      scene.dispatch(id, { type: "tick", dt });
      scene.apply(id);
    };
    tick(60000);
    tick(400);
    const reading = { ...p.pose };
    tick(10800);
    const turning = { ...p.pose };
    scene.interruptFocus("old");
    const held = p.state.focus?.sessionId;
    scene.endFocus("one");
    tick(450);
    const released = p.state.activity;
    const unlocked = !scene.actorsLayer.inert;
    const again = scene.startFocus(id, "bookreading", "two");
    scene.interruptFocus("two");
    const interrupted = p.state.focus === undefined;
    scene.dispose();
    library.dispose();
    return { ok, locked, duplicate, unlocked, reading, turning, held, released, again, interrupted };
  });
  expect(result).toMatchObject({
    ok: true, locked: true, duplicate: false, unlocked: true, held: "one", released: "idle", again: true, interrupted: true,
    reading: { drawing: "bookreading", phase: "loop", progress: 0 },
    turning: { drawing: "bookreading", phase: "loop", progress: 0.9 },
  });
});

test("the two seated readings share a book while Takasugi rests with his own raised knee", async ({ page }) => {
  await page.goto("/data/manifest.json");
  const frames = await page.evaluate(async () => {
    const registry = "/src/chibi/drawings.ts";
    const figures = "/src/figures/index.ts";
    const { DRAWINGS } = await import(registry);
    const { rowOf, styleOf } = await import(figures);
    const styles = styleOf({ characterId: "gintama:takasugi" });
    const look = { base: "elizabeth", outfit: "takasugi", color: "#674587" };
    const rest = DRAWINGS[rowOf("sit", { styles }).drawing](look);
    const leaning = rest.parts.head.parent.rotation;
    rest.parts.view.destroy({ children: true });
    const readers = [look, { base: "stick", color: "#427782" }].map(look => {
      const reading = DRAWINGS[rowOf("bookreading", { styles }).drawing](look);
      const book = reading.parts.view.children.at(-1);
      const leaf = book.getChildByLabel("turning-page");
      const at = (progress?: number) => {
        reading.animate(progress === undefined ? undefined : { phase: "loop", progress });
        return [leaf.visible, book.rotation, book.y];
      };
      const frames = [at(0), at(0.9), at(0.99), at(0.9), at()];
      reading.parts.view.destroy({ children: true });
      return frames;
    });
    return { leaning, readers };
  });
  expect(frames.leaning).toBeLessThan(0);
  for (const [rest, lift, settled, repeated, reduced] of frames.readers) {
    expect(rest[0]).toBe(false);
    expect(lift[0]).toBe(true);
    expect(lift[2]).toBeLessThan(rest[2]);
    expect(settled).toEqual(rest);
    expect(repeated).toEqual(lift);
    expect(reduced).toEqual(rest);
  }
});

test("the book editor keeps its own draft and exports the edited turning page", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, "showSaveFilePicker", { value: undefined }));
  await page.goto("/takasugi-sit.html?art=book");
  const layer = page.locator("#layers");
  await layer.selectOption("turning-page");
  await page.locator("#progress").fill("55");
  const fill = page.locator("#fill");
  const color = await fill.inputValue() === "#123456" ? "#654321" : "#123456";
  await fill.fill(color);
  const draft = () => page.evaluate(() => JSON.parse(localStorage.getItem("reading-book.draft")!).art);
  const tinted = await draft();
  await page.locator("#redraw").click();
  const canvas = await page.locator("#overlay").boundingBox();
  if (!canvas) throw new Error("Missing artwork canvas");
  const move = (x: number, y: number) => page.mouse.move(
    canvas.x + (x + 50) * canvas.width / 100, canvas.y + (y + 45) * canvas.height / 90,
  );
  await move(0, -9);
  await page.mouse.down();
  await move(31, -25);
  await move(32, 7);
  await move(0, 13);
  await move(0, -9);
  await page.mouse.up();
  const changed = await draft();
  expect(changed).not.toEqual(tinted);
  expect(changed).toContain("31 -25");
  expect(changed).toContain('id="turning-page" fill="' + color + '"');
  await page.locator("#undo").click();
  expect(await draft()).toEqual(tinted);
  await page.locator("#redo").click();
  await page.reload();
  await expect(page.locator("#status")).toContainText("已恢复");
  expect(await page.evaluate(() => localStorage.getItem("takasugi-sit.draft"))).toBeNull();
  const downloading = page.waitForEvent("download");
  await page.locator("#save").click();
  const file = await downloading;
  expect(file.suggestedFilename()).toBe("reading-book.svg");
  const { readFile } = await import("node:fs/promises");
  expect(await readFile(await file.path(), "utf8")).toEqual(changed);
});
