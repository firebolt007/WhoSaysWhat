import { expect, test } from "./fixtures";
import {
  RULES,
  silent,
  speechLength,
  update,
  areas,
  avoidAround,
  clearOf,
  enterFigure,
  exitFigure,
  pickReaction,
  pinFigure,
  sharedWidth,
  spotFor,
  unpinFigure,
  cardWidth,
  canWalkBetween,
  depthAt,
  findPath,
  groundAt,
  nearestFreePoint,
  walkArea,
  FIGURE,
  furniture,
  halfScale,
  halfSlots,
  ROOM,
  figureScale,
  keepInside,
  placeFigure,
  poseOf,
  stepFigure,
  type FigureState,
} from "../src/figures";

const stage = { width: 1000, height: 600 };
// A fixed sequence instead of Math.random.
const sequence = (...values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length]!;
};

test("sizing: a shared width at 112%, kept inside the height band", () => {
  const target = stage.width * FIGURE.width.share * ROOM.scale; // 95.2
  const maxHeight = stage.height * FIGURE.height.maxShare * ROOM.scale; // 134.4
  // A chibi-like drawing gets the shared width.
  expect(200 * figureScale({ width: 200, height: 160 }, stage)).toBeCloseTo(target);
  // A tall, slim figure would tower: it is shrunk to the band's top.
  const tall = figureScale({ width: 100, height: 400 }, stage);
  expect(400 * tall).toBeCloseTo(maxHeight);
  expect(100 * tall).toBeLessThan(target);
  // A wide, low drawing grows, but no wider than the margin allows.
  const wide = figureScale({ width: 300, height: 60 }, stage);
  expect(300 * wide).toBeCloseTo(target * (1 + FIGURE.width.margin));
});

test("whole bodies stand on the floor, their feet at or below the door's rail", () => {
  const { floor } = areas(stage);
  expect(floor.top).toBeCloseTo(stage.height * ROOM.rail);
  expect(floor.bottom).toBeCloseTo(stage.height * ROOM.front);
  const placed = placeFigure(floor, sequence(0.5));
  expect(placed.x).toBeCloseTo((floor.left + floor.right) / 2);
  expect(placed.activity).toBe("idle");
});

const compositions = [{ width: 1440, height: 840 }, { width: 390, height: 844 }];

test("the frame and table legs determine depth, excluding painted shadows", () => {
  for (const stage of compositions) {
    const pieces = furniture(stage);
    expect(pieces.map(p => p.kind)).toEqual(["screen", "table"]);
    const [screen, table] = pieces;
    expect(screen!.top).toBeCloseTo(stage.height * (stage.width === 390 ? 0.67 : 0.628));
    expect(screen!.foot).toBeCloseTo(screen!.top + screen!.height * 238 / 252);
    expect(table!.foot).toBeCloseTo(table!.top + table!.height * 102 / 120);
    const floor = walkArea(areas(stage).floor, pieces, 18);
    for (const [u, v] of [[0, 215], [114, 238], [291.5, 213.5], [469, 189]]) {
      const x = screen!.left + u * screen!.width / 480;
      const y = screen!.top + v * screen!.height / 252;
      expect(groundAt(screen!, x)).toBeCloseTo(y);
      expect(depthAt(pieces, {x, y: y - 1})).toBeLessThan(screen!.foot);
      expect(depthAt(pieces, {x, y: y + 1})).toBeGreaterThan(screen!.foot);
      // A foot centre off to one side can still overlap the rail.
      const touching = { x: x + 17, y: y - 4 };
      expect(canWalkBetween(floor, touching, touching)).toBe(false);
    }
    const x = table!.left + table!.width / 2;
    const close = { x, y: table!.foot + 5 };
    expect(nearestFreePoint(floor, close)).toEqual(close);
    expect(nearestFreePoint(floor, { x, y: table!.foot + 2 })).toMatchObject(close);
    expect(groundAt(table!, x)).toBeCloseTo(table!.foot);
    expect(canWalkBetween(floor, { x, y: table!.top }, { x, y: floor.bottom })).toBe(false);
  }
});

test("initial positions and walks can end behind both pieces while leaving the book clear", () => {
  for (const stage of compositions) {
    const pieces = furniture(stage);
    const floor = walkArea(areas(stage).floor, pieces, 26);
    const book = pieces[0]!.reserve!;
    const behind = [new Set<string>(), new Set<string>()];
    const avoid = avoidAround(spotFor(stage, floor), stage);
    const idle = standing({ x: stage.width / 2, y: floor.bottom, length: 10 });
    for (let i = 0; i <= 16; i++)
      for (let j = 0; j <= 16; j++) {
        const [ry, rx] = [i / 16, j / 16];
        const placed = placeFigure(floor, sequence(ry, rx, 0.5));
        const walk = stepFigure(idle, 20, floor, sequence(0.1, ry, rx), avoid);
        expect(walk.activity).toBe("walk");
        const stops = [placed, walk.waypoints?.at(-1) ?? walk.to!];
        for (const [index, at] of stops.entries()) {
          expect(canWalkBetween(floor, at, at)).toBe(true);
          expect(book.left < at.x && at.x < book.right && book.top <= at.y && at.y <= book.bottom)
            .toBe(false);
          for (const piece of pieces) {
            if (piece.left < at.x && at.x < piece.left + piece.width &&
                piece.top < at.y && at.y < groundAt(piece, at.x))
              behind[index]!.add(piece.kind);
          }
        }
      }
    for (const seen of behind) expect(seen).toEqual(new Set(["screen", "table"]));
  }
});

test("a figure can stay behind the paper and must round the end to reach its card", () => {
  for (const stage of compositions) {
    const pieces = furniture(stage);
    const [screen] = pieces;
    const floor = walkArea(areas(stage).floor, pieces, 24);
    const x = stage.width * 0.15;
    const from = standing({ x, y: floor.top });
    const target = { x, y: floor.bottom };
    expect(nearestFreePoint(floor, from)).toEqual({ x, y: from.y });
    expect(canWalkBetween(floor, from, target)).toBe(false);
    const route = findPath(floor, from, target)!;
    expect(Math.max(...route.map(p => p.x))).toBeGreaterThanOrEqual(screen!.ground[1]![1]!.x + 24);
    let at = from;
    for (const to of route) {
      expect(canWalkBetween(floor, at, to)).toBe(true);
      at = { ...at, ...to };
    }
    const ctx = context({ area: floor });
    const pinned = update({ body: from, voice: silent() }, { type: "pin", spot: target }, ctx);
    expect(pinned.body.to).toEqual(route[0]);
    expect(pinned.body.waypoints).toEqual(route.slice(1));
    expect(stepFigure(pinned.body, 60000, floor, Math.random)).toMatchObject({
      ...target, activity: "stay", waypoints: undefined,
    });
    const carried = standing({ x, y: groundAt(screen!, x), activity: "carried" });
    for (const type of ["put", "resize", "reframe"] as const) {
      const body = type === "put" ? carried : standing({ x, y: carried.y });
      const result = update({ body, voice: silent() }, { type }, ctx).body;
      expect(canWalkBetween(floor, result, result)).toBe(true);
      expect(result).toMatchObject(nearestFreePoint(floor, carried));
    }
  }
});

test("a drop behind the hinge needs clear feet even when walking out is impossible", () => {
  const stage = compositions[0]!;
  const pieces = furniture(stage);
  const area = walkArea({ ...areas(stage).floor, top: stage.height * ROOM.rail + 155 }, pieces, 20);
  const pocket = { x: area.left, y: area.top };
  const front = { x: area.left, y: area.bottom };
  expect(canWalkBetween(area, pocket, pocket)).toBe(true);
  expect(findPath(area, pocket, front)).toBeUndefined();
  const body = standing({ ...pocket, activity: "carried" });
  expect(update({ body, voice: silent() }, { type: "put" }, context({ area })).body).toMatchObject(pocket);
  const free = nearestFreePoint(area, pocket, true);
  expect(free.y).toBeGreaterThan(groundAt(pieces[0]!, free.x));
  expect(findPath(area, free, front)).toBeDefined();
});

test("only solid furniture can hide half bodies, each in its own slot", () => {
  const room = compositions[0]!;
  expect(halfSlots(room, 0)).toEqual([]);
  expect(halfSlots(room, 1)[0]!.width).toBeCloseTo(0.1254 * 1440);
  const slots = halfSlots(room, 3);
  for (const [i, slot] of slots.entries()) {
    expect(slot.piece.kind).toBe("table");
    const {from, to} = slot.piece.cover!;
    const share = (to - from) / slots.length;
    expect(slot.width).toBeLessThanOrEqual(share * 0.9 + 1e-9);
    expect(slot.area.left - slot.width / 2).toBeGreaterThanOrEqual(from + i * share - 1e-9);
    expect(slot.area.right + slot.width / 2).toBeLessThanOrEqual(from + (i + 1) * share + 1e-9);
    expect(slot.area.top).toBeCloseTo(slot.piece.top + slot.piece.height * 0.18);
  }
  // A half body's scale: within the slot's width and the height limit.
  expect(halfScale({ width: 100, height: 100 }, { width: 1440, height: 840 }, 50)).toBe(0.5);
  expect(
    100 * halfScale({ width: 100, height: 400 }, { width: 1440, height: 840 }, 500),
  ).toBeCloseTo((0.1747 * 840) / 4);
});

test("a figure walks to its target facing it, then picks what comes next", () => {
  const { floor } = areas(stage);
  const start: FigureState = {
    x: 300,
    y: 500,
    facing: 1,
    activity: "idle",
    elapsed: 0,
    length: 1000,
  };
  // The idle ends; 0.1 picks a walk, to the left (0.0 → floor.left).
  const walking = stepFigure(start, 1000, floor, sequence(0.1, 0, 0));
  expect(walking.activity).toBe("walk");
  expect(walking.facing).toBe(-1);
  const step = stepFigure(walking, 1000, floor, Math.random);
  expect(walking.x - step.x).toBeGreaterThan(0);
  expect(Math.hypot(walking.x - step.x, walking.y - step.y)).toBeCloseTo(FIGURE.speed);
  // Far enough, it arrives and moves on (0.7 → an idle).
  const arrived = stepFigure(step, 60_000, floor, sequence(0.7, 0.5));
  expect([arrived.x, arrived.y]).toEqual([walking.to!.x, walking.to!.y]);
  expect(arrived.activity).toBe("idle");
});

test("arriving figures appear in a puff where they stand; leaving ones disappear in place and are gone", () => {
  const { floor } = areas(stage);
  const standing = placeFigure(floor, sequence(0.4));
  const entering = enterFigure(standing);
  expect(entering).toMatchObject({ x: standing.x, y: standing.y, activity: "enter" });
  expect(entering.length).toBe(FIGURE.puff.length);
  // It never crosses the scene's edges, and goes about its life once there.
  const there = stepFigure(entering, FIGURE.puff.length, floor, sequence(0.7, 0.5));
  expect(there).toMatchObject({ x: standing.x, y: standing.y, activity: "idle" });

  const leaving = exitFigure(standing);
  expect(leaving).toMatchObject({ x: standing.x, y: standing.y, activity: "exit" });
  const step = stepFigure(leaving, 100, floor, Math.random);
  expect([step.x, step.y, step.activity]).toEqual([standing.x, standing.y, "exit"]);
  const gone = stepFigure(leaving, FIGURE.puff.length, floor, Math.random);
  expect(gone.activity).toBe("gone");
  expect(stepFigure(gone, 1000, floor, Math.random)).toEqual(gone);
  // Reduced motion: a short fade.
  expect(enterFigure(standing, true).length).toBe(FIGURE.puff.still);
  expect(exitFigure(standing, true).length).toBe(FIGURE.puff.still);
});

test("the card is as wide as style.css draws it, door strip included", () => {
  // Wide: 5.7cqw + clamp(340px, 27cqw, 430px).
  expect(cardWidth({ width: 1440, height: 840 })).toBeCloseTo(82.08 + 388.8);
  expect(cardWidth({ width: 1920, height: 1000 })).toBeCloseTo(109.44 + 430);
  // Portrait: 9.5cqw + 87cqw when that is narrower.
  expect(cardWidth({ width: 390, height: 844 })).toBeCloseTo(37.05 + 339.3);
});

test("the open card's figure walks beside the card briskly and stays; unpinned, it carries on", () => {
  const { floor } = areas(stage);
  const spot = spotFor(stage, floor);
  // Beside the card at the right with a gap, at the front.
  expect(spot.x).toBeLessThan(stage.width - cardWidth(stage));
  expect(spot.y).toBe(floor.bottom);
  const start = placeFigure(floor, sequence(0.1));
  const coming = pinFigure(start, spot, floor);
  const step = stepFigure(coming, 1000, floor, Math.random);
  expect(Math.hypot(step.x - start.x, step.y - start.y)).toBeCloseTo(FIGURE.brisk);
  const there = stepFigure(coming, 60_000, floor, Math.random);
  expect(there).toMatchObject({ ...spot, activity: "stay" });
  expect(stepFigure(there, 60_000, floor, Math.random)).toEqual(there);
  const free = unpinFigure(there);
  expect(free).toMatchObject({ pinned: false, activity: "idle" });
});

test("others clear the pinned spot, and their walks avoid it", () => {
  const { floor } = areas(stage);
  const spot = spotFor(stage, floor);
  const avoid = avoidAround(spot, stage);
  expect(avoid.radius).toBeCloseTo(sharedWidth(stage) * FIGURE.clearance);
  const near = { ...placeFigure(floor, Math.random), x: spot.x + 10 };
  for (const r of [0, 0.3, 0.6, 0.99]) {
    const cleared = clearOf(near, avoid, floor, sequence(r));
    expect(cleared.activity).toBe("walk");
    expect(cleared.clearing).toBe(true);
    expect(Math.abs(cleared.to!.x - spot.x)).toBeGreaterThanOrEqual(avoid.radius);
  }
  const far = { ...near, x: spot.x - avoid.radius * 2 };
  expect(clearOf(far, avoid, floor, Math.random)).toEqual(far);
  // An ordinary walk picked while the spot is kept clear lands outside it.
  const idle = { ...far, activity: "idle" as const, elapsed: 0, length: 10 };
  for (const r of [0.05, 0.5, 0.95]) {
    const walk = stepFigure(idle, 20, floor, sequence(0.1, r, 0.5), avoid);
    expect(walk.activity).toBe("walk");
    expect(Math.abs(walk.to!.x - spot.x)).toBeGreaterThanOrEqual(avoid.radius);
  }
});

test("a new character appears in a puff beside its card and stays", () => {
  const { floor } = areas(stage);
  const spot = spotFor(stage, floor);
  const entering = enterFigure({ ...placeFigure(floor, Math.random), ...spot, pinned: true });
  const fade = (state: FigureState) =>
    poseOf(state, silent(), { stride: 40, height: 100 }, false).fade;
  expect(fade(entering)).toBe(0);
  expect(fade({ ...entering, elapsed: FIGURE.puff.length / 2 })).toBeCloseTo(0.5);
  const landed = stepFigure(entering, FIGURE.puff.length, floor, Math.random);
  expect(landed.activity).toBe("stay");
  expect(fade(landed)).toBe(1);
  expect([landed.x, landed.y]).toEqual([spot.x, spot.y]);
});

test("a click's reaction: a line always; expressions, motions or a switch when possible", () => {
  const none = { expression: false, motion: false, switch: false };
  for (const r of [0, 0.5, 0.99]) expect(pickReaction(none, sequence(r))).toBe("line");
  const all = { expression: true, motion: true, switch: true };
  expect([0, 0.3, 0.6, 0.9].map((r) => pickReaction(all, sequence(r)))).toEqual([
    "line",
    "expression",
    "motion",
    "switch",
  ]);
});

// ---- The state machine --------------------------------------------------

const zones = areas(stage);
const context = (over: Partial<Parameters<typeof update>[2]> = {}) => ({
  area: zones.floor,
  canWalk: true,
  canSpring: false,
  random: sequence(0.5),
  still: false,
  ...over,
});
const standing = (over: Partial<FigureState> = {}): FigureState => ({
  x: 300,
  y: 500,
  facing: 1,
  activity: "idle",
  elapsed: 0,
  length: 5000,
  ...over,
});

test("pictures without a base redistribute free walks across the other activities", () => {
  const body = standing({ length: 1 });
  const picks: Record<string, number> = {};
  for (let i = 0; i < 38; i++) {
    const ctx = context({ canWalk: false, random: sequence((i + 0.5) / 38, 0.5) });
    const { activity } = update({ body, voice: silent() }, { type: "tick", dt: 1 }, ctx).body;
    picks[activity] = (picks[activity] ?? 0) + 1;
  }
  expect(picks).toEqual({ idle: 31, sleep: 4, doze: 3 });
});

test("only pictures on a base trade part of idle for a bounce", () => {
  const start = { body: standing({ length: 1 }), voice: silent() };
  const picks = (canSpring: boolean) => {
    const counts: Record<string, number> = {};
    for (let i = 0; i < 100; i++) {
      const ctx = context({ canSpring, random: sequence((i + 0.5) / 100, 0.5) });
      const { activity } = update(start, { type: "tick", dt: 1 }, ctx).body;
      counts[activity] = (counts[activity] ?? 0) + 1;
    }
    return counts;
  };
  expect(picks(true)).toEqual({ walk: 62, idle: 23, bounce: 8, sleep: 4, doze: 3 });
  expect(picks(false)).toEqual({ walk: 62, idle: 31, sleep: 4, doze: 3 });
});

test("an airborne bounce can be interrupted and ends immediately if the picture loses its spring", () => {
  const ctx = context({ canSpring: true, random: sequence(0.9) });
  const start = { body: standing({ length: 1 }), voice: silent() };
  const tick = { type: "tick", dt: 1 } as const;
  const bounce = update(update(start, tick, ctx), { type: "tick", dt: 300 }, ctx);
  expect(bounce.body.activity).toBe("bounce");
  expect(bounce.body.spring).toBeDefined();
  expect(update(bounce, { type: "grab" }, ctx).body.activity).toBe("carried");
  const pin = { type: "pin", spot: { x: 450, y: 550 } } as const;
  const pinned = update(bounce, pin, ctx);
  expect(pinned.body.activity).toBe("walk");
  expect(update(pinned, { type: "tick", dt: 3000 }, ctx).body.activity).toBe("stay");
  expect(update(bounce, { type: "exit" }, ctx).body.activity).toBe("exit");
  for (const result of [
    update(bounce, { type: "resize" }, context({ canWalk: false, held: true })),
    update(bounce, { type: "resize", modelChanged: true }, ctx),
    update(bounce, tick, { ...ctx, still: true }),
  ]) {
    expect(result.body.activity).toBe("idle");
    expect(result.body.spring).toBeUndefined();
  }
  const entering = { ...start, body: enterFigure(start.body, true) };
  const still = update(entering, { type: "tick", dt: FIGURE.puff.still }, { ...ctx, still: true });
  expect(still.body.activity).toBe("idle");
  expect(still.body.spring).toBeUndefined();
});

test("removing a base stops a free walk at once and restoring it allows new walks", () => {
  const body = standing({ activity: "walk", length: 0, travelled: 65, to: { x: 700, y: 530 } });
  const off = context({ canWalk: false, held: true });
  const stopped = update({ body, voice: silent() }, { type: "resize" }, off);
  expect(stopped.body).toMatchObject({ activity: "idle", travelled: 0, x: body.x, y: body.y });
  expect(stopped.body.to).toBeUndefined();
  const on = context({ canWalk: true, canSpring: true, random: sequence(0.1, 0.5) });
  expect(update(stopped, { type: "tick", dt: stopped.body.length }, on).body.activity).toBe("walk");
});

test("a stationary picture still comes to its card, makes room and can be dragged", () => {
  const ctx = context({ canWalk: false, random: sequence(0.1, 0.5) });
  const start = { body: standing(), voice: silent() };
  const spot = { x: 450, y: 550 };
  const arrive = { type: "tick", dt: 20_000 } as const;
  const pinned = update(start, { type: "pin", spot }, ctx);
  expect(update(pinned, arrive, ctx).body).toMatchObject({ ...spot, activity: "stay" });
  const clear = update(start, { type: "clear", avoid: { x: 300, radius: 90 } }, ctx);
  expect(clear.body.clearing).toBe(true);
  expect(update(clear, arrive, ctx).body).toMatchObject({ ...clear.body.to, activity: "idle" });
  const held = update(start, { type: "grab" }, ctx);
  const moved = update(held, { type: "carry", ...spot }, ctx);
  expect(update(moved, { type: "put" }, ctx).body).toMatchObject({ ...spot, activity: "idle" });
});

test("a click gets a reaction, except while leaving; a sleeper reacts in its sleep", () => {
  const click = { type: "click" } as const;
  for (const activity of ["idle", "walk", "sleep", "doze", "stay", "enter"] as const) {
    const next = update({ body: standing({ activity }), voice: silent() }, click, context());
    expect(next.effects).toEqual(["react"]);
    expect(next.body.activity).toBe(activity);
  }
  for (const activity of RULES.deaf)
    expect(update({ body: standing({ activity }), voice: silent() }, click, context()).effects).toEqual([]);
});

test("the voice and face count down with time, even when nothing may move", () => {
  const body = standing();
  let figure = update({ body, voice: silent() }, { type: "say", text: "こんにちは" }, context());
  expect(figure.voice.speaking).toBe(speechLength("こんにちは"));
  figure = update(figure, { type: "express" }, context());
  expect(figure.voice.face).toBe(RULES.expression);
  // Reduced motion: the body stays, the voice still runs out.
  const still = context({ still: true });
  const held = update(figure, { type: "tick", dt: RULES.speech.max, holdSpeech: true }, still);
  expect(held.voice.speaking).toBe(figure.voice.speaking);
  expect(held.effects).toEqual(["resetFace"]);
  const later = update(figure, { type: "tick", dt: RULES.expression }, still);
  expect(later.body).toEqual(body);
  expect(later.effects).toEqual(["resetFace"]);
  const done = update(later, { type: "tick", dt: RULES.speech.max }, still);
  expect(done.effects).toEqual(["hush"]);
  expect(done.voice).toEqual(silent());
  // Nothing more to hush.
  expect(update(done, { type: "tick", dt: 100 }, still).effects).toEqual([]);
});

test("a figure pauses while it speaks, hovered or focused; walks to the card carry on", () => {
  const walking = standing({ activity: "walk", to: { x: 600, y: 500 }, length: 0 });
  const tick = { type: "tick", dt: 1000 } as const;
  expect(update({ body: walking, voice: silent() }, tick, context()).body.x).toBeGreaterThan(walking.x);
  const speaking = update({ body: walking, voice: silent() }, { type: "say", text: "あ" }, context());
  expect(update(speaking, tick, context()).body.x).toBe(walking.x);
  // Its voice still counts down.
  expect(update(speaking, tick, context()).voice.speaking).toBeLessThan(speaking.voice.speaking);
  expect(update({ body: walking, voice: silent() }, tick, context({ held: true })).body.x).toBe(walking.x);
  const toCard = { ...walking, pinned: true };
  expect(update({ body: toCard, voice: silent() }, tick, context({ held: true })).body.x).toBeGreaterThan(walking.x);
});

test("the card: pin brings the figure over (or puts it there without motion); unpin frees it", () => {
  const spot = spotFor(stage, zones.floor);
  const pinned = update({ body: standing(), voice: silent() }, { type: "pin", spot }, context());
  expect(pinned.body).toMatchObject({ pinned: true, activity: "walk", to: spot });
  const there = update({ body: standing(), voice: silent() }, { type: "pin", spot }, context({ still: true }));
  expect(there.body).toMatchObject({ ...spot, pinned: true, activity: "stay" });
  expect(update(there, { type: "unpin" }, context()).body).toMatchObject({
    pinned: false,
    activity: "idle",
  });
  // A leaving figure cannot be pinned.
  const leaving = standing({ activity: "exit" });
  expect(update({ body: leaving, voice: silent() }, { type: "pin", spot }, context()).body).toEqual(leaving);
});

test("leaving disappears in a puff, or fades without motion; a recall brings it back from where it got", () => {
  const exit = { type: "exit" } as const;
  const going = update({ body: standing(), voice: silent() }, exit, context());
  expect(going.body.activity).toBe("exit");
  expect(going.effects).toEqual(["poof"]);
  expect(update(going, { type: "tick", dt: 60_000 }, context()).effects).toEqual(["gone"]);
  // Reduced motion: no puff; a short fade, then gone.
  const fading = update({ body: standing(), voice: silent() }, exit, context({ still: true }));
  expect(fading.effects).toEqual([]);
  expect(update(fading, { type: "tick", dt: FIGURE.puff.still }, context({ still: true })).effects).toEqual(["gone"]);
  // Called back a quarter of the way out: it comes back from three quarters in.
  const partway = update(going, { type: "tick", dt: FIGURE.puff.length / 4 }, context());
  const back = update(partway, { type: "recall" }, context()).body;
  expect(back).toMatchObject({ activity: "enter", elapsed: (FIGURE.puff.length * 3) / 4 });
  // Pinned while appearing: it comes over once it has appeared.
  const appearing = { body: enterFigure(standing()), voice: silent() };
  const spot = { x: 800, y: 580 };
  const waiting = update(appearing, { type: "pin", spot }, context());
  expect(waiting.body).toMatchObject({ activity: "enter", pending: { type: "pin" } });
  const coming = update(waiting, { type: "tick", dt: FIGURE.puff.length }, context());
  expect(coming.body).toMatchObject({ activity: "walk", pinned: true, to: spot });
});

test("a resize keeps standing figures inside; a new framing moves the figure to its area", () => {
  const outside = standing({ x: -500 });
  expect(update({ body: outside, voice: silent() }, { type: "resize" }, context()).body.x).toBe(zones.floor.left);
  // Walking figures also need a safe start for their new route.
  const entering = standing({ x: -80, activity: "walk", to: { x: 300, y: 500 } });
  expect(update({ body: entering, voice: silent() }, { type: "resize" }, context()).body.x).toBe(zones.floor.left);
  const line = { left: 100, right: 300, top: 650, bottom: 650 };
  const moved = update({ body: standing(), voice: silent() }, { type: "reframe" }, context({ area: line }));
  expect(moved.body).toMatchObject({ y: 650, activity: "idle" });
});

test("resizing a picture to a narrow screen keeps its position and destination proportional", () => {
  const body = standing({ x: 600, y: 450, activity: "walk", to: { x: 800, y: 500 } });
  const event = { type: "resize", scale: { x: 0.4, y: 1.2 } } as const;
  const area = { left: 40, right: 360, top: 500, bottom: 590 };
  const moved = update({ body, voice: silent() }, event, context({ area }));
  expect(moved.body).toMatchObject({ x: 240, y: 540, to: { x: 320, y: 590 } });
});

test("carrying: picked up, follows the pointer, put down inside its area or returned", () => {
  const floor = zones.floor;
  const tick = { type: "tick", dt: 1000 } as const;
  let figure = { body: standing({ x: 300, y: 500 }), voice: silent() };
  const step = (event: Parameters<typeof update>[1], over = {}) =>
    (figure = update(figure, event, context(over)));
  step({ type: "grab" });
  expect(figure.body).toMatchObject({ activity: "carried", home: { x: 300, y: 500 } });
  // Carried anywhere (up to the lantern); time passing does not move it.
  step({ type: "carry", x: 900, y: 40 });
  expect([figure.body.x, figure.body.y]).toEqual([900, 40]);
  step(tick);
  expect([figure.body.x, figure.body.y]).toEqual([900, 40]);
  // No reaction while carried, and others' room-making leaves it alone.
  expect(step({ type: "click" }).effects).toEqual([]);
  step({ type: "clear", avoid: { x: 900, radius: 500 } });
  expect(figure.body.activity).toBe("carried");
  // Put down: kept inside the floor, standing still for a moment.
  step({ type: "put" });
  expect(figure.body).toMatchObject({ activity: "idle", x: 900, y: floor.top });
  expect(figure.body.home).toBeUndefined();
  // Returned (Escape, or dropped on the lantern): back where it was.
  step({ type: "grab" });
  step({ type: "carry", x: 2000, y: 400 });
  step({ type: "return" });
  expect([figure.body.x, figure.body.y]).toEqual([900, floor.top]);
  // Only a figure going about its own life can be picked up.
  const leaving = { body: standing({ activity: "exit" }), voice: silent() };
  expect(update(leaving, { type: "grab" }, context()).body.activity).toBe("exit");
  const pinned = { body: standing({ pinned: true, activity: "stay" }), voice: silent() };
  expect(update(pinned, { type: "grab" }, context()).body.activity).toBe("stay");
  // A half body moves only along its line.
  const line = { left: 100, right: 300, top: 650, bottom: 650 };
  let half = { body: standing({ x: 200, y: 650 }), voice: silent() };
  half = update(half, { type: "grab" }, context({ area: line }));
  half = update(half, { type: "carry", x: 900, y: 40 }, context({ area: line }));
  expect([half.body.x, half.body.y]).toEqual([300, 650]);
});

