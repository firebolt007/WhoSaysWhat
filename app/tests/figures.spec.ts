import { expect, test } from "./fixtures";
import {
  RULES,
  silent,
  speechLength,
  update,
  places,
  REPEAT,
  areas,
  avoidAround,
  clearOf,
  enterFigure,
  exitFigure,
  pinFigure,
  sharedWidth,
  spotFor,
  unpinFigure,
  cardWidth,
  cutAt,
  FIGURE,
  footprints,
  furniture,
  halfScale,
  halfSlots,
  ROOM,
  figureScale,
  keepInside,
  placeFigure,
  poseOf,
  stepFigure,
  type Can,
  type FigureState,
  type Reaction,
  type ReactionRow,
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

test("whole bodies stand on the floor, their heads below the door's rail", () => {
  const { floor } = areas(stage);
  expect(floor.top).toBeCloseTo(stage.height * ROOM.rail);
  expect(floor.bottom).toBeCloseTo(stage.height * ROOM.front);
  // A taller figure stands nearer the front.
  expect(areas(stage, 100).floor.top).toBeCloseTo(stage.height * ROOM.rail + 100);
  expect(areas(stage, 9999).floor.top).toBe(floor.bottom);
  const placed = placeFigure(floor, sequence(0.5));
  expect(placed.x).toBeCloseTo((floor.left + floor.right) / 2);
  expect(placed.activity).toBe("idle");
});

test("the screen and the table are always in the room, with a foot line and a footprint", () => {
  const room = { width: 1440, height: 840 };
  const phone = { width: 390, height: 844 };
  for (const stage of [room, phone])
    expect(furniture(stage).map((p) => p.kind)).toEqual(["screen", "table"]);
  const [screen, table] = furniture(room);
  expect(screen).toMatchObject({ left: -0.046 * 1440, top: 0.795 * 840, cover: "half" });
  expect(screen!.foot).toBeCloseTo((0.795 + 0.164) * 840);
  expect(screen!.footprint).toEqual({
    left: screen!.left,
    right: screen!.left + screen!.width,
    top: screen!.top,
    bottom: screen!.foot,
  });
  expect(table!.left).toBeCloseTo(0.746 * 1440);
  expect(table!.foot).toBeCloseTo((0.748 + 0.08) * 840);
  // Portrait: the table moves in and grows.
  expect(furniture(phone)[1]!.left).toBeCloseTo(0.64 * 390);
  expect(footprints(room)).toEqual([screen!.footprint, table!.footprint]);
});

test("a free walk never ends where the furniture would hide the feet", () => {
  for (const stage of [
    { width: 1440, height: 840 },
    { width: 390, height: 844 },
  ]) {
    const { floor } = areas(stage);
    const pieces = footprints(stage);
    const hidden = ({ x, y }: { x: number; y: number }) =>
      pieces.some((f) => f.left < x && x < f.right && f.top <= y && y <= f.bottom);
    const avoid = avoidAround(spotFor(stage, floor), stage);
    const idle: FigureState = {
      x: stage.width / 2,
      y: floor.bottom,
      facing: 1,
      activity: "idle",
      elapsed: 0,
      length: 10,
    };
    let behind = 0;
    for (let i = 0; i <= 20; i++)
      for (let j = 0; j <= 20; j++) {
        const [ry, rx] = [i / 20, j / 20];
        const placed = placeFigure(floor, sequence(ry, rx, 0.5), pieces);
        expect(hidden(placed)).toBe(false);
        const walk = stepFigure(idle, 20, floor, sequence(0.1, ry, rx), avoid, pieces);
        expect(walk.activity).toBe("walk");
        expect(hidden(walk.to!)).toBe(false);
        // Some targets are behind a piece: its foot line hides nothing there.
        if (pieces.some((f) => walk.to!.y < f.top && f.left <= walk.to!.x && walk.to!.x <= f.right))
          behind++;
      }
    expect(behind).toBeGreaterThan(0);
  }
});

test("half bodies: the screen first, then the table, alternating; each its share", () => {
  const room = { width: 1440, height: 840 };
  const [screen, table] = furniture(room);
  expect(halfSlots(room, 0)).toEqual([]);
  expect(halfSlots(room, 2).map((s) => s.piece.kind)).toEqual(["screen", "table"]);
  expect(halfSlots(room, 4).map((s) => s.piece.kind)).toEqual([
    "screen",
    "table",
    "screen",
    "table",
  ]);

  const one = halfSlots(room, 1);
  expect(one[0]!.piece.kind).toBe("screen");
  // At most 12.54% of the room's width.
  expect(one[0]!.width).toBeCloseTo(0.1254 * 1440);
  const three = halfSlots(room, 3);
  expect(three.map((s) => s.piece.kind)).toEqual(["screen", "table", "screen"]);
  // Two share the screen's walk: side by side, each within 90% of its half.
  const [a, , c] = three;
  expect(a!.area.right).toBeLessThanOrEqual(c!.area.left);
  const walk = screen!.to - screen!.from;
  expect(a!.width).toBeLessThanOrEqual((walk / 2) * 0.9 + 1e-9);
  // Each fits its slot; the cut is behind the solid parts.
  for (const slot of three) {
    expect(slot.area.left - slot.width / 2).toBeGreaterThanOrEqual(slot.piece.from - 1e-9);
    expect(slot.area.right + slot.width / 2).toBeLessThanOrEqual(slot.piece.to + 1e-9);
    expect(slot.area.top).toBeGreaterThan(slot.piece.top);
  }
  expect(three[1]!.area.top).toBeCloseTo(table!.top + table!.height * 0.18);
});

test("behind the screen, the cut follows the sloping leaf: lower further left", () => {
  const [screen] = furniture({ width: 1440, height: 840 });
  const left = cutAt(screen!, screen!.from + 100, 100);
  const right = cutAt(screen!, screen!.to - 100, 100);
  expect(left).toBeGreaterThan(right);
  // 9 units under the leaf's edge, which runs from y 52 at x 94 to 0 at 394.
  const atHinge = screen!.left + (94 / 400) * screen!.width + 50;
  expect(cutAt(screen!, atHinge, 100)).toBeCloseTo(screen!.top + (61 / 170) * screen!.height);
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
  // Far enough, it arrives and moves on (0.3 → an idle: walk's row is idle 55 · sit 30 · walk 15).
  const arrived = stepFigure(step, 60_000, floor, sequence(0.3, 0.5));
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
  const coming = pinFigure(start, spot);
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

/** A model that can do everything a click may ask (figures/reactions.ts `Can`). */
const can: Can = { expressions: ["wink"], picture: false, motions: true, switch: true, faces: true };
const click = { type: "click", can } as const;

test("a click: the reaction table decides, never while leaving, gone or carried; the scene gets what happened", () => {
  // The rules on rows of their own (the real table is set by hand).
  const rows: ReactionRow[] = [{ on: "click", while: "any", does: [{ weight: 1, line: true }] }];
  for (const activity of ["idle", "walk", "sleep", "doze", "stay", "enter"] as const) {
    const next = update({ body: standing({ activity }), voice: silent() }, click, context({ reactions: rows }));
    expect(next.effects).toEqual([{ react: { line: true } }]);
    expect(next.body.activity).toBe(activity);
  }
  for (const activity of ["exit", "gone", "carried"] as const) {
    const next = update({ body: standing({ activity }), voice: silent() }, click, context({ reactions: rows }));
    expect(next.effects).toEqual([]);
  }
});

test("a click's own parts: a face for its time, a hop where hops are allowed, an activity once the last has got out", () => {
  const clickWith = (reaction: Reaction, body: FigureState, over = {}) =>
    update(
      { body, voice: silent() },
      click,
      context({ reactions: [{ on: "click", while: "any", does: [reaction] }], ...over }),
    );
  // A face: a passing face word for its time (the scene is told, for its hook).
  const faced = clickWith({ weight: 1, face: "surprised" }, standing());
  expect(faced.voice).toMatchObject({ face: RULES.expression, faceName: "surprised" });
  expect(faced.effects).toEqual([{ react: { face: "surprised" } }]);
  // A hop: standing, it hops; sitting, or with reduced motion, it is left out.
  const hopped = clickWith({ weight: 1, flourish: "hop", line: true }, standing());
  expect(hopped.body.flourish).toEqual({ kind: "hop", elapsed: 0 });
  expect(hopped.effects).toEqual([{ react: { flourish: "hop", line: true } }]);
  const seated = clickWith({ weight: 1, flourish: "hop", line: true }, standing({ activity: "sit" }));
  expect(seated.body.flourish).toBeUndefined();
  expect(seated.effects).toEqual([{ react: { line: true } }]);
  expect(clickWith({ weight: 1, flourish: "hop" }, standing(), { still: true }).effects).toEqual([]);
  // An activity: a sleeper gets up first (its out), then stands.
  const asleep = standing({ activity: "sleep", elapsed: 1000, length: 30000 });
  const woken = clickWith({ weight: 1, activity: "idle", face: "surprised" }, asleep);
  expect(woken.body).toMatchObject({ activity: "sleep", pending: { type: "start", activity: "idle" } });
  expect(woken.effects).toEqual([{ react: { activity: "idle", face: "surprised" } }]);
  expect(update(woken, { type: "tick", dt: 1000 }, context()).body.activity).toBe("idle");
  // With reduced motion, at once.
  expect(clickWith({ weight: 1, activity: "idle" }, asleep, { still: true }).body.activity).toBe("idle");
  // Never while pinned beside the card, nor an activity that needs a place.
  const pinned = clickWith({ weight: 1, activity: "walk" }, standing({ activity: "stay", pinned: true }));
  expect(pinned.body.activity).toBe("stay");
  expect(pinned.effects).toEqual([]);
  expect(clickWith({ weight: 1, activity: "table" }, standing()).body.activity).toBe("idle");
});

test("quick clicks: counted while each comes within REPEAT.within of the last; the count picks the row", () => {
  const rows: ReactionRow[] = [
    { on: "click", while: "any", does: [{ weight: 1, face: "happy" }] },
    { on: "click", while: "any", clicks: 3, does: [{ weight: 1, face: "angry" }] },
  ];
  let figure = { body: standing(), voice: silent() };
  const press = () => (figure = update(figure, click, context({ reactions: rows })));
  const wait = (dt: number) => (figure = update(figure, { type: "tick", dt }, context({ still: true })));
  press();
  expect(figure.body.clicks?.count).toBe(1);
  expect(figure.voice.faceName).toBe("happy");
  wait(REPEAT.within / 2);
  press();
  wait(REPEAT.within / 2);
  press();
  expect(figure.body.clicks?.count).toBe(3);
  expect(figure.voice.faceName).toBe("angry");
  // Too late for the next: forgotten, and the count starts again.
  wait(REPEAT.within + 1);
  expect(figure.body.clicks).toBeUndefined();
  press();
  expect(figure.body.clicks?.count).toBe(1);
  expect(figure.voice.faceName).toBe("happy");
});

test("grab and put down: a grab row's face while carried; put down at a free place, its activity starts there; elsewhere, the plain put row", () => {
  const rows: ReactionRow[] = [
    { on: "grab", while: "any", does: [{ weight: 1, face: "surprised", activity: "walk" }] },
    { on: "put", while: "any", does: [{ weight: 1, face: "smug" }] },
    { on: "put", while: "any", at: "table", does: [{ weight: 1, activity: "table" }] },
  ];
  const all = places(stage);
  const left = all.find((place) => place.id === "table-left")!;
  const handled = (over = {}) => context({ reactions: rows, places: all, ...over });
  // Picked up: carried, with the grab row's face; its activity cannot start then.
  const grabbed = update({ body: standing(), voice: silent() }, { type: "grab", can }, handled());
  expect(grabbed.body.activity).toBe("carried");
  expect(grabbed.voice.faceName).toBe("surprised");
  expect(grabbed.effects).toEqual([{ react: { face: "surprised" } }]);
  const putAt = (x: number, y: number, over = {}) =>
    update({ ...grabbed, body: { ...grabbed.body, x, y } }, { type: "put", can }, handled(over));
  // Let go near a free place at the table: it starts `table` on its spot, holding it.
  const near = putAt(left.x + 20, left.y + 10);
  expect(near.body).toMatchObject({
    activity: "table",
    x: left.x,
    y: left.y,
    place: { id: left.id, activity: "table" },
  });
  expect(near.effects).toEqual([{ react: { activity: "table" } }]);
  // Away from every place: the plain put row (it stands, with its face).
  const away = putAt(100, zones.floor.bottom);
  expect(away.body.activity).toBe("idle");
  expect(away.voice.faceName).toBe("smug");
  // Its place taken (not offered), the other too far: the plain put row as well.
  const taken = putAt(left.x, left.y, { places: all.filter((place) => place.id !== left.id) });
  expect(taken.body.activity).toBe("idle");
  expect(taken.body.place).toBeUndefined();
  expect(taken.voice.faceName).toBe("smug");
});

test("hover: a hover row reacts; with none, or carried, nothing", () => {
  const hover = { type: "hover", can } as const;
  const rows: ReactionRow[] = [{ on: "hover", while: "any", does: [{ weight: 1, face: "happy" }] }];
  expect(update({ body: standing(), voice: silent() }, hover, context({ reactions: rows })).voice.faceName).toBe(
    "happy",
  );
  expect(update({ body: standing(), voice: silent() }, hover, context({ reactions: [] })).effects).toEqual([]);
  const carried = standing({ activity: "carried" });
  expect(update({ body: carried, voice: silent() }, hover, context({ reactions: rows })).effects).toEqual([]);
});

test("the voice and face count down with time, even when nothing may move", () => {
  const body = standing();
  let figure = update({ body, voice: silent() }, { type: "say", text: "こんにちは" }, context());
  expect(figure.voice.speaking).toBe(speechLength("こんにちは"));
  figure = update(figure, { type: "express" }, context());
  expect(figure.voice.face).toBe(RULES.expression);
  // Reduced motion: the body stays (only its time awake counts), the voice still runs out.
  const still = context({ still: true });
  const later = update(figure, { type: "tick", dt: RULES.expression }, still);
  expect(later.body).toEqual({ ...body, awake: RULES.expression });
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
  // Walking in from beyond the edge is left alone.
  const entering = standing({ x: -80, activity: "walk", to: { x: 300, y: 500 } });
  expect(update({ body: entering, voice: silent() }, { type: "resize" }, context()).body.x).toBe(-80);
  const line = { left: 100, right: 300, top: 650, bottom: 650 };
  const moved = update({ body: standing(), voice: silent() }, { type: "reframe" }, context({ area: line }));
  expect(moved.body).toMatchObject({ y: 650, activity: "idle" });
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
  // No reaction while carried (a fixed rule of the reaction table), and
  // others' room-making leaves it alone.
  expect(step(click).effects).toEqual([]);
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

