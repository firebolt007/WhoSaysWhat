import { expect, test } from "./fixtures";
import { focusOpenings } from "../src/figures/focus-notes";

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
    const bubble = () => document.querySelector(".backstage-bubble")?.textContent ?? null;
    const { x, y } = p.state;
    const ok = scene.startFocus(id, "bookreading", "one");
    const locked = scene.actorsLayer.inert;
    const duplicate = scene.startFocus(id, "letterwriting", "another");
    const tick = (dt: number) => {
      scene.dispatch(id, { type: "tick", dt });
      scene.apply(id);
    };
    tick(500);
    const opening = { text: bubble(), stationary: p.state.x === x && p.state.y === y, activity: p.state.activity };
    tick(p.voice.speaking);
    const departing = bubble();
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
    const interrupted = p.state.focus === undefined && !bubble() && p.voice.speaking === 0;
    scene.dispose();
    library.dispose();
    return { ok, locked, duplicate, opening, departing, unlocked, reading, turning, held, released, again, interrupted };
  });
  expect(result).toMatchObject({
    ok: true, locked: true, duplicate: false, unlocked: true, held: "one", released: "idle", again: true, interrupted: true,
    opening: { text: focusOpenings.bookreading, stationary: true, activity: "idle" }, departing: null,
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
  expect(file.suggestedFilename()).toBe("reading-book.ts");
  const { readFile } = await import("node:fs/promises");
  const saved = await readFile(await file.path(), "utf8");
  expect(saved).toContain("export const readingBookArt: Artwork = {");
  const layers = (text: string, path: RegExp) => [...text.matchAll(path)].map(match => match.slice(1));
  expect(layers(saved, /id: "([^"]+)".* d: "([^"]+)"/g))
    .toEqual(layers(changed, /id="([^"]+)".* d="([^"]+)"/g));
  expect(saved).toContain('id: "turning-page", fill: "' + color + '"');
});

test("the music editor plays both artworks together and exports the edited wing", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, "showSaveFilePicker", { value: undefined }));
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/takasugi-sit.html?art=shamisen");
  await page.locator("#layers").selectOption("cover");
  await page.locator("#fill").fill("#123456");
  await page.locator("#arts").getByRole("link", { name: "弹琴的翅膀" }).click();
  await expect(page.locator("#arts [aria-current]")).toHaveText("弹琴的翅膀");
  const preview = page.locator("#reader canvas");
  const rest = await preview.screenshot();
  await page.locator("#progress").fill("11");
  expect((await preview.screenshot()).equals(rest)).toBe(false);
  await page.locator("#progress").fill("100");
  expect((await preview.screenshot()).equals(rest)).toBe(true);
  // Drag the first point of the plucking wing.
  const canvas = (await page.locator("#overlay").boundingBox())!;
  const at = (x: number, y: number) => [canvas.x + x * canvas.width / 200, canvas.y + y * canvas.height / 180] as const;
  await page.mouse.move(...at(33, 119));
  await page.mouse.down();
  await page.mouse.move(...at(28, 112));
  await page.mouse.up();
  expect((await preview.screenshot()).equals(rest)).toBe(false);
  const downloading = page.waitForEvent("download");
  await page.locator("#save").click();
  const file = await downloading;
  expect(file.suggestedFilename()).toBe("shamisen-wings.ts");
  const { readFile } = await import("node:fs/promises");
  const saved = await readFile(await file.path(), "utf8");
  expect(saved).toContain("export const shamisenWingsArt: Artwork = {");
  expect(saved).toMatch(/id: "pluck", fill: "#eff5f5", d: "M2[78](\.\d)? 11[12]/);
  // The instrument keeps its own draft.
  expect(await page.evaluate(() => localStorage.getItem("shamisen.draft"))).toContain("#123456");
  expect(errors).toEqual([]);
});

test("Takasugi plays right-handed over his own feet, whichever way he walked", async ({ page }) => {
  await page.goto("/data/manifest.json");
  const runs = await page.evaluate(async () => {
    const css = "/src/style.css";
    const lib = "/src/avatar/library.ts";
    const scenePath = "/src/home/scene.ts";
    await import(css);
    const { AvatarLibrary } = await import(lib);
    const { BackstageScene } = await import(scenePath);
    const registry = "/src/chibi/drawings.ts";
    const { DRAWINGS } = await import(registry);
    const library = await AvatarLibrary.open(new URL("/avatars/", location.href));
    const owner = {
      id: "gintama:takasugi", name: "高杉", color: "#62537e", chibi: { base: "elizabeth", outfit: "takasugi" },
    };
    library.useCharacters(() => owner);
    const scene = new BackstageScene(library, { canFloat: () => false });
    document.body.replaceChildren();
    scene.mount(document.body);
    const { id } = owner;
    scene.update([{ ...owner, model: library.get("chibi", id), models: ["chibi"] }]);
    await scene.queue;
    scene.scene.pause();
    const p = scene.placed.get(id);
    const tick = (dt: number) => {
      scene.dispatch(id, { type: "tick", dt });
      scene.apply(id);
    };
    const runs = [-1, 1].map((facing, i) => {
      // Start on the far side, so he walks in facing this way.
      const { left, right } = p.floor;
      p.state = { ...p.state, activity: "idle", x: facing < 0 ? right - 20 : left + 20 };
      const ok = scene.startFocus(id, "musicplaying", "music" + i);
      tick(p.voice.speaking);
      const walking = p.state.facing;
      while (p.state.activity === "walk") tick(50);
      const landing = p.pose.flip;
      tick(400);
      tick(400);
      const playing = { ...p.pose };
      const view = scene.scene.figure(id).getChildByLabel("sitting-body", true).parent.parent;
      const sitting = DRAWINGS.takasugiSit(owner.chibi).parts.view;
      const { x, width } = sitting.getLocalBounds();
      const shift = view.pivot.x - (x + width / 2);
      sitting.destroy({ children: true });
      scene.interruptFocus("music" + i);
      return { ok, walking, landing, playing, shift };
    });
    scene.dispose();
    library.dispose();
    return runs;
  });
  for (const [i, run] of runs.entries()) {
    const facing = i ? 1 : -1;
    expect(run).toMatchObject({
      ok: true, walking: facing, landing: facing, playing: { flip: 1, drawing: "musicplaying", phase: "loop" },
    });
    // The neck reaches past his side without moving him from where he usually sits.
    expect(run.shift).toBeCloseTo(0, 1);
  }
});

test("the letter editor writes a column, slides the paper on and starts the next loop where it ended", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => Object.defineProperty(window, "showSaveFilePicker", { value: undefined }));
  await page.goto("/takasugi-sit.html?art=letter");
  const progress = page.locator("#progress");
  const shot = () => page.locator("#reader canvas").screenshot();
  await progress.fill("30");
  const writing = await shot();
  await progress.fill("0");
  const start = await shot();
  expect(writing.equals(start)).toBe(false);
  await progress.fill("100");
  expect((await shot()).equals(start)).toBe(true);
  await page.locator("#character").selectOption("takasugi");
  expect((await shot()).equals(start)).toBe(false);
  const loop = await page.evaluate(async () => {
    const source = "/src/chibi/letterwriting.ts";
    const { letterwriting } = await import(source);
    const { desk, animate } = letterwriting({ base: "elizabeth", outfit: "katsura", color: "#427782" });
    const at = (progress: number) => {
      animate({ phase: "loop", progress });
      const [sheet, hold, write] = desk.art.children;
      const columns = sheet.children.find((child: { mask: unknown }) => child.mask);
      const inked = columns.children.filter((column: { alpha: number }) => column.alpha > 0.99)
        .map((column: { x: number }) => Math.round((column.x + columns.x) * 10) / 10);
      return { inked, hold: Math.round(hold.x * 10) / 10 + 0, write: Math.round(write.y) };
    };
    return { start: at(0), end: at(0.9999) };
  });
  // The finished column ends where the previous one starts. The oldest has left the paper.
  expect(loop.end.inked.slice(1)).toEqual(loop.start.inked);
  expect(loop.end).toMatchObject({ hold: loop.start.hold, write: loop.start.write });
  const downloading = page.waitForEvent("download");
  await page.locator("#save").click();
  expect((await downloading).suggestedFilename()).toBe("letter.ts");
  expect(errors).toEqual([]);
});

for (const [size, viewport] of Object.entries({ wide: { width: 1280, height: 800 }, phone: { width: 390, height: 844 } }))
  test(`the letter lies on the table at both seats and leaves with the writer (${size})`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("/data/manifest.json");
    const result = await page.evaluate(async () => {
      const css = "/src/style.css";
      const lib = "/src/avatar/library.ts";
      const scenePath = "/src/home/scene.ts";
      await import(css);
      const { AvatarLibrary } = await import(lib);
      const { BackstageScene } = await import(scenePath);
      const library = await AvatarLibrary.open(new URL("/avatars/", location.href));
      const owners = ["katsura", "takasugi"].map(outfit => ({
        id: "gintama:" + outfit, name: outfit, color: "#427782", chibi: { base: "elizabeth", outfit },
      }));
      library.useCharacters((id: string) => owners.find(owner => owner.id === id));
      const scene = new BackstageScene(library, { canFloat: () => false });
      document.body.replaceChildren();
      scene.mount(document.body);
      scene.update(owners.map(owner => ({ ...owner, model: library.get("chibi", owner.id), models: ["chibi"] })));
      await scene.queue;
      scene.scene.pause();
      const table = scene.furnishings.find((piece: { kind: string }) => piece.kind === "table");
      const [writer, other] = owners.map(owner => owner.id);
      const seats = ["table-left", "table-right"].map((seat, i) => {
        // The other figure takes the other seat, so each one is tried.
        const taken = scene.placed.get(other);
        taken.state = { ...taken.state, activity: "table", length: 1e9, place: { id: i ? "table-left" : "table-right", activity: "table" } };
        const ok = scene.startFocus(writer, "letterwriting", seat);
        for (const dt of [60000, 400, 400]) {
          scene.dispatch(writer, { type: "tick", dt });
          scene.apply(writer);
        }
        const p = scene.placed.get(writer);
        const layer = scene.tabletop;
        const edge = p.desk.toGlobal({ x: 100, y: 133 }).y;
        const seen = {
          ok, seat: p.state.place.id, face: p.pose.face, flip: p.pose.flip, attached: layer.renderLayerChildren.length,
          over: layer.zIndex > scene.pieces.get("table").sprite.zIndex,
          under: layer.zIndex < scene.pieces.get("table").sprite.zIndex + table.foot * 0.0001,
          gap: Math.abs(edge - table.top),
        };
        scene.interruptFocus(seat);
        scene.apply(writer);
        return { ...seen, left: layer.renderLayerChildren.length };
      });
      scene.dispose();
      library.dispose();
      return seats;
    });
    for (const [i, seat] of result.entries()) {
      expect(seat).toMatchObject({
        ok: true, seat: i ? "table-right" : "table-left", face: "neutral", flip: 1,
        attached: 1, over: true, under: true, left: 0,
      });
      expect(seat.gap).toBeLessThan(1);
    }
  });

test("both swords return to guard with the beak in front and the feet planted", async ({ page }) => {
  await page.goto("/data/manifest.json");
  const frames = await page.evaluate(async () => {
    const source = "/src/chibi/swordtraining.ts";
    const { swordtraining } = await import(source);
    return ["katsura", "takasugi"].map(outfit => {
      const { parts, animate } = swordtraining({ base: "elizabeth", outfit, color: "#427782" });
      const sword = parts.view.getChildByLabel("practice-sword");
      const at = (progress?: number) => {
        animate(progress === undefined ? undefined : { phase: "loop", progress });
        return { angle: sword.angle, feet: parts.legs.map((foot: { x: number }) => foot.x) };
      };
      const result = { beak: parts.mouth.x, guard: at(0), lift: at(.45), cut: at(.65), rest: at(), loop: at(1) };
      parts.view.destroy({ children: true });
      return result;
    });
  });
  for (const frame of frames) {
    expect(frame.beak).toBeGreaterThan(100);
    expect(frame.lift.angle).toBeCloseTo(-147);
    expect(frame.cut.angle).toBeCloseTo(13);
    expect(frame.lift.feet).toEqual(frame.guard.feet);
    expect(frame.cut.feet).toEqual(frame.guard.feet);
    expect(frame.rest).toEqual(frame.guard);
    expect(frame.loop).toEqual(frame.guard);
  }
});
