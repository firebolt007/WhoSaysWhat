import { expect, test } from "@playwright/test";
import {
  RULES,
  silent,
  speechLength,
  update,
  areas,
  avoidAround,
  clearOf,
  dropFigure,
  enterFigure,
  leaveFigure,
  pickReaction,
  pinFigure,
  sharedWidth,
  spotFor,
  unpinFigure,
  FIGURE,
  figureScale,
  keepInside,
  lean,
  lift,
  placeFigure,
  stepFigure,
  type FigureState,
} from "../src/figures";

const stage = { width: 1000, height: 600 };
// A fixed sequence instead of Math.random.
const sequence = (...values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length]!;
};

test("sizing: a shared width, kept inside the height band", () => {
  const target = stage.width * FIGURE.width.share; // 85
  const maxHeight = stage.height * FIGURE.height.maxShare; // 252
  // A chibi-like drawing gets the shared width.
  expect(200 * figureScale({ width: 200, height: 240 }, stage)).toBeCloseTo(target);
  // A tall, slim figure would tower: it is shrunk to the band's top.
  const tall = figureScale({ width: 100, height: 400 }, stage);
  expect(400 * tall).toBeCloseTo(maxHeight);
  expect(100 * tall).toBeLessThan(target);
  // A wide, low drawing grows, but no wider than the margin allows.
  const wide = figureScale({ width: 300, height: 60 }, stage);
  expect(300 * wide).toBeCloseTo(target * (1 + FIGURE.width.margin));
});

test("whole bodies roam the floor; half bodies keep to the line behind the obstacle", () => {
  const { floor, band, obstacle } = areas(stage);
  expect(band.top).toBe(band.bottom);
  expect(obstacle.top).toBeLessThan(band.top);
  expect(obstacle.bottom).toBeGreaterThan(band.top);
  expect(floor.top).toBeGreaterThan(obstacle.bottom);
  const placed = placeFigure(floor, sequence(0.5));
  expect(placed.x).toBeCloseTo((floor.left + floor.right) / 2);
  expect(placed.activity).toBe("idle");
  const kept = keepInside({ ...placed, x: -50, y: 9999 }, band);
  expect([kept.x, kept.y]).toEqual([band.left, band.top]);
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
  // Far enough, it arrives and moves on (0.6 → an idle).
  const arrived = stepFigure(step, 60_000, floor, sequence(0.6, 0.5));
  expect([arrived.x, arrived.y]).toEqual([walking.to!.x, walking.to!.y]);
  expect(arrived.activity).toBe("idle");
});

test("a hop lifts and lands; a sleeper leans", () => {
  const hop: FigureState = {
    x: 0,
    y: 0,
    facing: 1,
    activity: "hop",
    elapsed: FIGURE.hop.length / 2,
    length: FIGURE.hop.length,
  };
  expect(lift(hop)).toBeCloseTo(FIGURE.hop.height);
  expect(lift({ ...hop, elapsed: 0 })).toBeCloseTo(0);
  const sleep = { ...hop, activity: "sleep" as const, elapsed: 3000, length: 8000 };
  expect(lean(sleep)).toBeCloseTo(FIGURE.lean);
  expect(lean({ ...sleep, facing: -1 })).toBeCloseTo(-FIGURE.lean);
  expect(lift(sleep)).toBe(0);
});

test("arriving figures walk in from a side; leaving ones walk off by the nearer side and are gone", () => {
  const { floor } = areas(stage);
  const entering = enterFigure(floor, stage, sequence(0.2, 0.5));
  expect(entering.x).toBe(-FIGURE.offstage);
  expect(entering.facing).toBe(1);
  expect(entering.activity).toBe("walk");
  expect(entering.to!.x).toBeGreaterThanOrEqual(floor.left);

  const standing = placeFigure(floor, sequence(0.9));
  const leaving = leaveFigure(standing, stage);
  expect(leaving.activity).toBe("leave");
  expect(leaving.to!.x).toBe(stage.width + FIGURE.offstage);
  expect(leaving.facing).toBe(1);
  // Faster than a walk, and nothing else follows: it is gone.
  const step = stepFigure(leaving, 1000, floor, Math.random);
  expect(step.x - leaving.x).toBeCloseTo(FIGURE.leaveSpeed);
  const gone = stepFigure(leaving, 60_000, floor, Math.random);
  expect(gone.activity).toBe("gone");
  expect(stepFigure(gone, 1000, floor, Math.random)).toEqual(gone);
});

test("the open card's figure walks beside the card briskly and stays; unpinned, it carries on", () => {
  const { floor } = areas(stage);
  const spot = spotFor(stage, floor);
  // Beside the card (420 px at the right) with a gap, at the front.
  expect(spot.x).toBeLessThan(stage.width - FIGURE.card.width);
  expect(spot.y).toBe(floor.bottom);
  const start = placeFigure(floor, sequence(0.1));
  const coming = pinFigure(start, spot);
  const step = stepFigure(coming, 1000, floor, Math.random);
  expect(Math.hypot(step.x - start.x, step.y - start.y)).toBeCloseTo(FIGURE.leaveSpeed);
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

test("a new character falls onto the spot with a bounce and stays", () => {
  const { floor } = areas(stage);
  const spot = spotFor(stage, floor);
  const drop = dropFigure(spot, stage);
  expect(lift(drop)).toBeGreaterThan(spot.y);
  const landed = stepFigure(drop, FIGURE.drop.length, floor, Math.random);
  expect(landed.activity).toBe("stay");
  expect(lift(landed)).toBe(0);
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

test("a click gets a reaction, except while leaving; a sleeper reacts in its sleep", () => {
  const click = { type: "click" } as const;
  for (const activity of ["idle", "walk", "hop", "sleep", "stay", "drop"] as const) {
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
  const later = update(figure, { type: "tick", dt: RULES.expression }, still);
  expect(later.body).toEqual(body);
  expect(later.effects).toEqual(["resetFace"]);
  const done = update(later, { type: "tick", dt: RULES.speech.max }, still);
  expect(done.effects).toEqual(["hush"]);
  expect(done.voice).toEqual(silent());
  // Nothing more to hush.
  expect(update(done, { type: "tick", dt: 100 }, still).effects).toEqual([]);
});

test("a figure keeps walking while it speaks (RULES.stillWhileSpeaking is off)", () => {
  const walking = standing({ activity: "walk", to: { x: 600, y: 500 }, length: 0 });
  const speaking = update({ body: walking, voice: silent() }, { type: "say", text: "あ" }, context());
  const moved = update(speaking, { type: "tick", dt: 1000 }, context());
  expect(moved.body.x).toBeGreaterThan(walking.x);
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
  const leaving = standing({ activity: "leave" });
  expect(update({ body: leaving, voice: silent() }, { type: "pin", spot }, context()).body).toEqual(leaving);
});

test("leaving walks off, or goes at once without motion; a recall turns it round", () => {
  const leave = { type: "leave", stage } as const;
  const going = update({ body: standing(), voice: silent() }, leave, context());
  expect(going.body.activity).toBe("leave");
  expect(going.effects).toEqual([]);
  expect(update(going, { type: "tick", dt: 60_000 }, context()).effects).toEqual(["gone"]);
  expect(update({ body: standing(), voice: silent() }, leave, context({ still: true })).effects).toEqual(["gone"]);
  expect(update(going, { type: "recall" }, context()).body.activity).toBe("idle");
});

test("a resize keeps standing figures inside; a new framing moves the figure to its area", () => {
  const outside = standing({ x: -500 });
  expect(update({ body: outside, voice: silent() }, { type: "resize" }, context()).body.x).toBe(zones.floor.left);
  // Walking in from beyond the edge is left alone.
  const entering = standing({ x: -80, activity: "walk", to: { x: 300, y: 500 } });
  expect(update({ body: entering, voice: silent() }, { type: "resize" }, context()).body.x).toBe(-80);
  const moved = update({ body: standing(), voice: silent() }, { type: "reframe" }, context({ area: zones.band }));
  expect(moved.body).toMatchObject({ y: zones.band.top, activity: "idle" });
});
