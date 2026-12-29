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

test("group chibis stack the members in order and follow edits to either member", async ({ page }) => {
  await page.goto("/data/manifest.json");
  const sample = await page.evaluate(async () => {
    const source = "/src/avatar/library.ts";
    const adapter = "/src/chibi/adapter.ts";
    const { AvatarLibrary } = await import(source);
    const { chibiAdapter, chibiLookOf } = await import(adapter);
    const library = await AvatarLibrary.open(new URL("/avatars/", location.href));
    const users = new Map([
      ["ch_a", { id: "ch_a", color: "#bc4333" }],
      ["ch_b", { id: "ch_b", color: "#4177ac" }],
    ]);
    const ids = ["ch_a", "ch_b"];
    library.useCharacters((id: string) => users.get(id), (id: string) => id === "group_1" ? ids : undefined);
    const first = library.defaultFor("group_1");
    const pair = await chibiLookOf(await library.package(first.id));
    users.get("ch_b")!.color = "#467646";
    const recoloured = library.get("chibi", "group_1");
    ids.push("ch_c");
    const missing = library.defaultFor("group_1");
    users.set("ch_c", { id: "ch_c", color: "#713d87", chibi: { base: "elizabeth", outfit: "katsura" } });
    const model = library.defaultFor("group_1");
    const data = await library.package(model.id);
    const design = await chibiLookOf(data);
    let advance: ((tick: { deltaMS: number }) => void) | undefined;
    const ticker = {
      add(fn: typeof advance) { advance = fn; },
      remove(fn: typeof advance) { if (fn === advance) advance = undefined; },
    };
    const avatar = await chibiAdapter.create(data, { ticker });
    const layers = avatar.view.children;
    const offsets = () => layers.map((part: { x: number; y: number }) => [part.x, part.y]);
    const shapes = layers.map((member: import("pixi.js").Container) => {
      const [body, head] = member.children;
      return { tilt: head!.rotation, hem: body!.getLocalBounds().bottom };
    });
    const paths = "/src/avatar/picture.ts";
    const renderer = await (await import(paths)).pictureRenderer();
    // Scan through the seam from inside the upper belly to inside the lower
    // body. The room must never show through, even at a breathing extreme.
    const frame = renderer.screen.clone();
    frame.y = -200;
    frame.width = 400;
    frame.height = 330;
    const glued = () => {
      const { pixels, width } = renderer.extract.pixels({ target: avatar.view, frame, resolution: 1 });
      for (const lower of layers.slice(0, -1)) {
        for (const dx of [160, 200, 240]) {
          const x = Math.round(lower.x + dx);
          for (let dy = 24; dy < 72; dy++) {
            const y = Math.round(lower.y - frame.y + dy);
            if (pixels[4 * (y * width + x) + 3] < 128) return false;
          }
        }
      }
      return true;
    };
    const rest = offsets();
    const touching = [glued()];
    advance!({ deltaMS: 800 });
    const moving = offsets();
    touching.push(glued());
    advance!({ deltaMS: 1600 });
    touching.push(glued());
    avatar.setReducedMotion(true);
    advance!({ deltaMS: 500 });
    const still = offsets();
    avatar.destroy();
    library.dispose();
    return {
      pair: pair.members, members: design.members, changed: first.id !== recoloured.id,
      missing: !missing, rest, moving, still, shapes, touching, disposed: !advance && avatar.view.destroyed,
    };
  });
  expect(sample.pair.map((member: { color: string }) => member.color)).toEqual(["#bc4333", "#4177ac"]);
  expect(sample.members).toEqual([
    { base: "stick", color: "#bc4333" },
    { base: "stick", color: "#467646" },
    { base: "elizabeth", outfit: "katsura", color: "#713d87" },
  ]);
  expect(sample).toMatchObject({ changed: true, missing: true, disposed: true });
  expect(sample.rest).toHaveLength(3);
  expect(sample.touching).toEqual([true, true, true]);
  // Only the bottom member lies flat. The upper robes and feet hang down.
  expect(sample.shapes[0].tilt).toBe(0);
  expect(sample.shapes[0].hem).toBeLessThanOrEqual(121);
  for (let i = 1; i < sample.rest.length; i++) {
    expect(sample.shapes[i].tilt).toBeLessThan(0);
    expect(sample.shapes[i].hem).toBeGreaterThan(135);
    expect(sample.rest[i][1]).toBeLessThan(sample.rest[i - 1][1]);
    expect(sample.rest[i][0]).toBeGreaterThan(sample.rest[i - 1][0]);
  }
  expect(sample.moving[0]).toEqual(sample.rest[0]);
  expect(sample.moving[1][1]).toBeLessThan(sample.rest[1][1]);
  expect(sample.still).toEqual(sample.rest);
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
      const [body, head] = view.children[0].children;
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

test("the adapter alternates feet, reuses drawings and keeps a closed face through a blink", async ({ page }) => {
  await page.goto("/data/manifest.json");
  const results = await page.evaluate(async () => {
    const path = "/src/chibi/adapter.ts";
    const { chibiAdapter, chibiPackage } = await import(path);
    const samples = [];
    for (const base of ["stick", "elizabeth"]) {
      let tick: (frame: { deltaMS: number }) => void;
      const ticker = { add(fn: typeof tick) { tick = fn; }, remove() {} };
      const model = await chibiAdapter.create(chibiPackage({ base, color: "#2f8f83" }), { ticker });
      const active = () => model.view.children.find((part: { visible: boolean }) => part.visible);
      const pose = { flip: 1, lean: 0, squash: 1, phase: "loop", progress: 0, face: "neutral" };
      const stand = active();
      const leg = stand.children[0].children[0];
      const y = leg.y;
      const stride = (gait: number, flip = 1) => {
        model.setPose({ ...pose, pose: "walk", gait, flip, stepRise: 0.02 });
        return Math.sign(leg.y - y);
      };
      const steps = [stride(0.25), stride(0.75), stride(0.25, -1)];
      const resting = model.setPose({ ...pose, pose: "stand" });
      const feetReset = leg.y === y && leg.rotation === 0;
      const sit = { ...pose, pose: "sit", face: "sleepy", nod: true };
      const seated = model.setPose(sit);
      const sitting = active();
      const head = sitting.children[1];
      tick!({ deltaMS: 2600 });
      const closed = head.children.every((part: { scale: { y: number } }) => part.scale.y === 1);
      const nod = head.rotation > 0;
      const lying = model.setPose({ ...pose, pose: "lie", face: "sleepy" });
      const prone = active();
      model.setPose(sit);
      model.setReducedMotion(true);
      tick!({ deltaMS: 1000 });
      const still = head.rotation === 0 && head.y === head.pivot.y && sitting.children[0].scale.y === 1;
      const reused = active() === sitting && !prone.visible && !stand.visible;
      model.destroy();
      samples.push({
        steps, feetReset, closed, nod, still, reused, faces: model.faces.length,
        fits: resting.height > seated.height && seated.height > lying.height && lying.width > resting.width,
        disposed: [stand, sitting, prone].every(part => part.destroyed),
      });
    }
    return samples;
  });
  for (const sample of results) expect(sample).toEqual({
    steps: [-1, 1, 1], feetReset: true, closed: true, nod: true, still: true,
    reused: true, faces: 8, fits: true, disposed: true,
  });
});

test("the standing and knee-hug drawings share eight faces and return to neutral", async ({ page }) => {
  await page.goto("/data/manifest.json");
  const samples = await page.evaluate(async () => {
    const drawing = "/src/chibi/draw.ts";
    const picture = "/src/avatar/picture.ts";
    const { drawChibi } = await import(drawing);
    const renderer = await (await import(picture)).pictureRenderer();
    const results = [];
    for (const outfit of ["stick", "plain", "katsura", "takasugi"]) {
      const base = outfit === "stick" ? "stick" : "elizabeth";
      for (const pose of ["stand", "sit", "lie"]) {
        const parts = drawChibi({ base, outfit, color: "#2f8f83" }, pose);
        const { frame, view, eyes, back } = parts;
        const region = renderer.screen.clone();
        region.width = frame.width;
        region.height = frame.height;
        const render = (face: string) => {
          parts.setFace(face);
          const b = view.getLocalBounds();
          if (b.x < 0 || b.y < 0 || b.x + b.width > frame.width || b.y + b.height > frame.height)
            throw new Error(`${outfit} ${pose} ${face} exceeds its frame`);
          return renderer.extract.canvas({ target: view, frame: region }).toDataURL();
        };
        const first = render("neutral");
        const images = ["neutral", "happy", "surprised", "sleepy", "angry", "serious", "touched", "smug"].map(render);
        const restored = render("neutral") === first;
        let support = false;
        if (back) {
          const { pixels, width } = renderer.extract.pixels({ target: view, frame: region });
          const alpha = (y: number) => pixels[4 * (y * width + back.x) + 3];
          support = alpha(back.y - 2) === 0 && alpha(back.y + 2) > 0;
        }
        results.push({
          outfit, pose, restored, support, eyes: eyes.children.length,
          faces: new Set(images).size, gap: frame.height - view.getLocalBounds().maxY,
        });
        view.destroy({ children: true });
      }
    }
    return results;
  });
  for (const sample of samples) {
    const profile = sample.pose === "lie";
    expect(sample).toMatchObject({
      faces: profile ? 2 : 8, eyes: profile || sample.outfit === "takasugi" ? 1 : 2,
      restored: true, support: profile,
    });
    expect(sample.gap).toBeLessThan(3);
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

test("the back gradient uses the owner's colour and restores the original pixels", async ({ page }) => {
  await page.goto("/data/manifest.json");
  const sample = await page.evaluate(async () => {
    const scenePath = "/src/avatar/scene.ts";
    const chibiPath = "/src/chibi/adapter.ts";
    const { AvatarScene } = await import(scenePath);
    const { chibiPackage } = await import(chibiPath);
    const host = document.createElement("div");
    host.style.cssText = "width:400px;height:300px";
    document.body.replaceChildren(host);
    const scene = await AvatarScene.create(host, { placement: "free" });
    const data = chibiPackage({ base: "elizabeth", outfit: "takasugi", color: "#775584" });
    await scene.setModel("one", data);
    scene.pause();
    const figure = scene.figure("one");
    figure.position.set(200, 260);
    scene.fit("one", 1, scene.drawing("one").height);
    const canvas = new OffscreenCanvas(400, 300);
    const ctx = canvas.getContext("2d")!;
    function draw(view: string, color: string) {
      scene.pose("one", {
        view, pose: "stand", phase: "loop", progress: 0, face: "neutral",
        flip: 1, squash: 1, lift: 0, lean: 0, fade: 1,
      }, color);
      scene.app.render();
      ctx.clearRect(0, 0, 400, 300);
      ctx.drawImage(host.querySelector("canvas")!, 0, 0, 400, 300);
      const pixel = (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data);
      return { top: pixel(200, 60), bottom: pixel(200, 232), outside: pixel(10, 100) };
    }
    const front = draw("front", "#775584");
    const purple = draw("back", "#775584");
    const green = draw("back", "#2f8f83");
    const again = draw("front", "#2f8f83");
    scene.dispose();
    return { front, purple, green, again };
  });
  expect(sample.purple.top[0]).toBeGreaterThan(sample.green.top[0] + 30);
  expect(sample.purple.bottom[0]).toBeLessThan(sample.purple.top[0]);
  expect(sample.green.bottom[0]).toBeCloseTo(sample.purple.bottom[0], -1);
  expect(sample.purple.top[3]).toBe(255);
  expect(sample.purple.outside[3]).toBe(0);
  expect(sample.again).toEqual(sample.front);
});

test("prone hit area, shadow, speech and sleep marks follow the head at both phone edges", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/data/manifest.json");
  const sample = await page.evaluate(async () => {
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
    const actor = document.querySelector<HTMLElement>(".backstage-figure")!;
    const box = () => actor.querySelector(".backstage-body")!.getBoundingClientRect();
    const samples = [];
    for (const facing of [1, -1]) {
      const x = facing === 1 ? 34 : 356;
      Object.assign(p.state, { x, y: 792, activity: "sleep", elapsed: 2000, length: 6000, facing });
      scene.apply(owner.id);
      const b = box();
      const markX = scene.marks.get(owner.id).symbol.x;
      const shadow = p.shadow.scale.x;
      scene.say(figure, { ja: "ちょっと休憩。", zh: "休息一下。" });
      scene.apply(owner.id);
      const bubble = actor.querySelector(".backstage-bubble")!.getBoundingClientRect();
      const tag = actor.querySelector(".backstage-tag")!.getBoundingClientRect();
      const cleared = !scene.marks.get(owner.id)?.symbol.shown;
      scene.dispatch(owner.id, { type: "tick", dt: p.voice.speaking });
      p.state.activity = "idle";
      scene.apply(owner.id);
      const upright = box();
      samples.push({
        inBounds: [b, bubble, tag].every(r => r.left >= -0.1 && r.right <= innerWidth + 0.1),
        head: markX * facing < 0 && (tag.left + tag.width / 2 - b.left - b.width / 2) * facing < 0,
        ground: Math.abs(b.bottom - upright.bottom) < 0.1 && p.state.x === x,
        wider: b.width > upright.width && b.height < upright.height && shadow > p.shadow.scale.x,
        cleared: cleared && !scene.marks.get(owner.id)?.symbol.shown,
      });
    }
    scene.dispose();
    return samples;
  });
  for (const result of sample) expect(result).toEqual({
    inBounds: true, head: true, ground: true, wider: true, cleared: true,
  });
});

test("a chibi offers the faces it draws as 表情, and shows the one chosen until the backstage gives its own", async ({ page }) => {
  await page.goto("/data/manifest.json");
  const result = await page.evaluate(async () => {
    const path = "/src/chibi/adapter.ts";
    const { chibiAdapter, chibiPackage } = await import(path);
    const look = { base: "stick", color: "#2f8f83" };
    const stackLook = { members: [look, { base: "elizabeth", color: "#2f8f83" }] };
    const options = (await chibiAdapter.choices(chibiPackage(look))).expressions;
    const stackOptions = (await chibiAdapter.choices(chibiPackage(stackLook))).expressions;
    const ticker = { add() {}, remove() {} };
    const model = await chibiAdapter.create(chibiPackage(look), { ticker });
    // What the head shows: the size of every part that is visible.
    const face = () => {
      const head = model.view.children[0].children[1];
      return JSON.stringify(head.children.map((part: { visible: boolean; getLocalBounds(): { width: number; height: number } }) => {
        if (!part.visible) return null;
        const { width, height } = part.getLocalBounds();
        return [Math.round(width * 10), Math.round(height * 10)];
      }));
    };
    const pose = { flip: 1, lean: 0, squash: 1, phase: "loop", progress: 0, pose: "stand" };
    const neutral = face();
    model.setExpression("smug");
    const smug = face();
    model.setPose({ ...pose, face: "surprised" });
    const posed = face();
    model.setPose(pose);
    const back = face();
    model.setExpression(null);
    const reset = face();
    let unknown = "";
    try { model.setExpression("speechless"); } catch (error) { unknown = String(error); }
    const stack = await chibiAdapter.create(chibiPackage(stackLook), { ticker });
    stack.setExpression("sleepy");
    let stackUnknown = "";
    try { stack.setExpression("happy"); } catch (error) { stackUnknown = String(error); }
    return {
      options: options.map((option: { id: string; label: string; emoji: string }) => `${option.id}:${option.label}:${option.emoji}`),
      stackOptions: stackOptions.map((option: { id: string }) => option.id),
      chosen: smug !== neutral,
      backstageWins: posed !== smug && posed !== neutral,
      returns: back === smug,
      reset: reset === neutral,
      unknown,
      stackUnknown,
    };
  });
  // Named and ordered like the picture states (image/states.ts), then 犯困.
  expect(result.options).toEqual([
    "happy:开心:😊",
    "surprised:惊讶:😮",
    "angry:生气:😠",
    "touched:感动:🥹",
    "smug:得意:😏",
    "serious:认真:🧐",
    "sleepy:犯困:😪",
  ]);
  expect(result.stackOptions).toEqual(["sleepy"]);
  expect(result).toMatchObject({ chosen: true, backstageWins: true, returns: true, reset: true });
  expect(result.unknown).toContain("Unknown chibi expression");
  expect(result.stackUnknown).toContain("Unknown chibi expression");
});

test("a character override builds once per drawing, animates, rests and reuses the same view", async ({ page }) => {
  await page.goto("/data/manifest.json");
  const result = await page.evaluate(async () => {
    const source = "/src/chibi/adapter.ts";
    const registry = "/src/chibi/drawings.ts";
    const figures = "/src/figures/index.ts";
    const { chibiAdapter, chibiPackage } = await import(source);
    const { DRAWINGS } = await import(registry);
    const { CHARACTER_STYLES, styleOf, poseOf, silent } = await import(figures);
    const original = DRAWINGS.sit;
    let builds = 0;
    const frames: number[] = [];
    DRAWINGS.sit = (look: unknown) => {
      builds++;
      return { ...original(look), animate: (pose?: { progress: number }) => frames.push(pose?.progress ?? -1) };
    };
    CHARACTER_STYLES.test = { activities: { idle: { drawing: "sit", period: 1000 } } };
    const ticker = { add() {}, remove() {} };
    const model = await chibiAdapter.create(chibiPackage({ base: "stick", color: "#bc4333" }), { ticker });
    function show(characterId: string, elapsed: number) {
      const pose = poseOf(
        { activity: "idle", elapsed, length: 5000, facing: 1 }, silent(),
        { caps: model, styles: styleOf({ characterId }) }, false,
      );
      model.setPose(pose);
      return model.view.children.findIndex((child: { visible: boolean }) => child.visible);
    }
    const selected = [show("other", 0), show("test", 250), show("other", 0), show("test", 500)];
    model.setReducedMotion(true);
    const count = model.view.children.length;
    model.destroy();
    return { selected, builds, frames, count };
  });
  expect(result).toEqual({ selected: [0, 1, 0, 1], builds: 1, frames: [0.25, 0.5, -1], count: 2 });
});
