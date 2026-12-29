import { expect, test } from "./fixtures";
import {
  BODY_STYLES,
  FIGURE,
  FLOURISH_MOTION,
  INTERRUPT_OUT,
  MOTION,
  marksOf,
  RULES,
  areas,
  poseOf,
  resolvePose,
  rowOf,
  silent,
  styled,
  styleOf,
  update,
  type Activity,
  type FigureState,
  type Voice,
} from "../src/figures";
import { POSE_FALLBACK, type Capabilities } from "../src/avatar/pose";

const stage = { width: 1000, height: 600 };
const { floor } = areas(stage);
const figure = { stride: 40, height: 100 };
const sequence = (...values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length]!;
};
const standing = (over: Partial<FigureState> = {}): FigureState => ({
  x: 300,
  y: 500,
  facing: 1,
  activity: "idle",
  elapsed: 0,
  length: 5000,
  ...over,
});
const context = (over: Partial<Parameters<typeof update>[2]> = {}) => ({
  area: floor,
  canWalk: true,
  canSpring: false,
  random: sequence(0.5),
  still: false,
  ...over,
});
const click = {
  type: "click",
  can: { expressions: [], picture: true, motions: false, switch: false, faces: true },
} as const;
const lineReaction = [{ on: "click", while: "any", does: [{ weight: 1, line: true }] }] as const;
const chibi: Capabilities = {
  poses: ["stand", "walk", "sit", "lie"],
  views: ["front"],
  faces: ["neutral", "happy", "surprised", "sleepy", "angry"],
};

test("every activity has a motion row; every pose reaches stand", () => {
  const activities = Object.keys(MOTION.character) as Activity[];
  for (const activity of [...RULES.free, "stay", "carried", "enter", "exit", "gone"] as Activity[])
    expect(activities).toContain(activity);
  for (const row of Object.values(MOTION.character)) {
    let pose: string | null = row.pose;
    for (let i = 0; pose !== "stand"; i++) {
      expect(i).toBeLessThan(5);
      pose = POSE_FALLBACK[pose as keyof typeof POSE_FALLBACK];
    }
  }
});

test("walking: the same distance gives the same step, whatever the speed", () => {
  const walk = (travelled: number) =>
    poseOf(standing({ activity: "walk", length: 0, travelled, to: { x: 900, y: 500 } }), silent(), figure, false);
  // Two steps per stride: up mid-step, down and squashed as each foot lands.
  expect(walk(10).lift).toBeCloseTo(4);
  expect(walk(20).lift).toBeCloseTo(0);
  expect(walk(20).squash).toBeLessThan(1);
  expect(walk(30).gait).toBeCloseTo(0.75);
  // Rocks one way on one step, the other way on the next.
  expect(Math.sign(walk(10).lean)).toBe(-Math.sign(walk(30).lean));
  // The gait depends only on the distance walked.
  expect(walk(130).gait).toBeCloseTo(walk(10).gait!);
  // A lean forward to start, a settle to stop.
  expect(walk(2).phase).toBe("in");
  const arriving = poseOf(
    standing({ activity: "walk", length: 0, travelled: 200, x: 897, to: { x: 900, y: 500 } }),
    silent(),
    figure,
    false,
  );
  expect(arriving.phase).toBe("out");
});

test("a plain picture glides to its card, a marshmallow steps without rocking the portrait", () => {
  const walk = standing({ activity: "walk", pinned: true, travelled: 10, length: 0 });
  const glide = poseOf(walk, silent(), { ...figure, canWalk: false }, false);
  expect(glide).toMatchObject({ pose: "stand", lean: 0, lift: 0, squash: 1 });
  expect(glide.gait).toBeUndefined();
  const base = { ...figure, styles: styleOf({ body: "marshmallow" }) };
  const step = poseOf(walk, silent(), base, false);
  expect(step).toMatchObject({ pose: "walk", gait: 0.25, lift: 2, lean: 0 });
  expect(poseOf({ ...walk, travelled: 0 }, silent(), base, false).squash).toBeCloseTo(0.985);
  expect(poseOf(walk, silent(), base, true).gait).toBeUndefined();
  for (const activity of ["idle", "sleep", "doze", "sit", "lie"] as const) {
    const body = standing({ activity, elapsed: 900 });
    expect(poseOf(body, silent(), base, false)).toEqual(poseOf(body, silent(), figure, false));
  }
});

test("the picture trails a walking base, coasts at the stop and settles in place", () => {
  const ctx = context({ canSpring: true });
  const base = { ...figure, styles: styleOf({ body: "marshmallow" }) };
  for (const facing of [-1, 1] as const) {
    const body = standing({ x: 500 });
    const spot = { x: body.x + facing * 400, y: body.y };
    const start = update({ body, voice: silent() }, { type: "pin", spot }, ctx);
    const moving = update(start, { type: "tick", dt: 100 }, ctx);
    const pose = poseOf(moving.body, moving.voice, base, false);
    expect(pose.spring!.lean * facing).toBeLessThan(0);
    expect(pose.spring!.stretch).toBe(0);
    expect(pose.lean).toBe(0);
    expect(pose.gait).toBeDefined();
    const cruising = update(moving, { type: "tick", dt: 2200 }, ctx);
    expect(cruising.body.spring).toBeUndefined();
    const arrived = update(cruising, { type: "tick", dt: 200 }, ctx);
    expect(arrived.body).toMatchObject({ ...spot, activity: "stay" });
    const coast = update(arrived, { type: "tick", dt: 100 }, ctx);
    expect(coast.body.spring!.lean.value * facing).toBeGreaterThan(0);
    const rest = update(coast, { type: "tick", dt: 2400 }, ctx);
    expect(rest.body).toMatchObject(spot);
    expect(rest.body.spring).toBeUndefined();
  }
});

test("a free walk gives a lighter push than hurrying to the card along the same path", () => {
  const ctx = context({ canSpring: true, random: sequence(0.1, 0.5, 0.9, 0.5) });
  const start = { body: standing({ length: 1 }), voice: silent() };
  const free = update(start, { type: "tick", dt: 1 }, ctx);
  expect(free.body.activity).toBe("walk");
  expect(free.body.spring!.lean.velocity).toBeLessThan(0);
  const brisk = update(start, { type: "pin", spot: free.body.to! }, ctx);
  expect(brisk.body.spring!.lean.velocity / free.body.spring!.lean.velocity)
    .toBeCloseTo(FIGURE.brisk / FIGURE.speed);
});

test("turning changes spring velocity once, without a jump or a second push on refit", () => {
  const ctx = context({ canSpring: true });
  const start = { body: standing(), voice: silent() };
  const right = { type: "pin", spot: { x: 800, y: 500 } } as const;
  const left = { type: "pin", spot: { x: 100, y: 500 } } as const;
  const walking = update(update(start, right, ctx), { type: "tick", dt: 80 }, ctx);
  const turn = update(walking, left, ctx);
  expect(turn.body.spring!.lean.value).toBe(walking.body.spring!.lean.value);
  expect(turn.body.spring!.lean.velocity).toBeGreaterThan(0);
  expect(update(turn, left, ctx).body.spring).toBe(turn.body.spring);
  const resized = update(turn, { type: "resize", scale: { x: 0.8, y: 0.9 } }, ctx);
  expect(resized.body.spring).toBe(turn.body.spring);
  expect(update(turn, { type: "resize", modelChanged: true }, ctx).body.spring).toBeUndefined();
});

test("only moving bases get inertia, with depth changes stretching the picture", () => {
  const start = { body: standing(), voice: silent() };
  const down = { type: "pin", spot: { x: 300, y: 550 } } as const;
  const ctx = context({ canSpring: true });
  const move = update(start, down, ctx);
  expect(move.body.spring!.lean.velocity).toBe(0);
  expect(move.body.spring!.stretch.velocity).toBeGreaterThan(0);
  expect(update(start, { type: "pin", spot: { x: 300, y: 500 } }, ctx).body.spring).toBeUndefined();
  for (const off of [context(), context({ canWalk: false }), { ...ctx, still: true }]) {
    expect(update(start, down, off).body.spring).toBeUndefined();
    expect(update(move, { type: "tick", dt: 80 }, off).body.spring).toBeUndefined();
  }
});

test("bounce crouches, lifts the base, lands and settles without repeating", () => {
  const ctx = context({ canSpring: true, random: sequence(0.99), reactions: lineReaction });
  const start = { body: standing({ length: 1, facing: -1 }), voice: silent() };
  const bounce = update(start, { type: "tick", dt: 1 }, ctx);
  expect(bounce.effects).toEqual([]);
  expect(bounce.body).toMatchObject({ activity: "bounce", x: 300, y: 500, elapsed: 0 });
  const crouch = update(bounce, { type: "tick", dt: 60 }, ctx);
  expect(poseOf(crouch.body, crouch.voice, figure, false)).toMatchObject({
    lift: 0, squash: 0.8, face: "happy",
  });
  expect(crouch.body.spring).toBeUndefined();
  const up = update(crouch, { type: "tick", dt: 120 }, ctx);
  const pose = poseOf(up.body, up.voice, figure, false);
  expect(pose).toMatchObject({ pose: "stand", face: "happy", lean: 0 });
  expect(pose.lift).toBeGreaterThan(0);
  expect(pose.squash).toBeGreaterThan(1);
  expect(pose.gait).toBeUndefined();
  expect(pose.spring!.stretch).toBeGreaterThan(0);
  expect(pose.spring!.lean).toBeLessThan(0);
  const clicked = update(up, click, ctx);
  expect(clicked.effects).toEqual([{ react: { line: true } }]);
  expect(clicked.body).toMatchObject({ activity: "bounce", elapsed: 180 });
  expect(clicked.body.spring!.stretch.value).toBe(up.body.spring!.stretch.value);
  const peak = update(up, { type: "tick", dt: 120 }, ctx);
  for (const [height, lift] of [[80, 22], [130, 26], [200, 32]]) {
    const top = poseOf(peak.body, peak.voice, { ...figure, height }, false);
    expect(top).toMatchObject({ lift, squash: 1 });
  }
  const down = update(peak, { type: "tick", dt: 240 }, ctx);
  expect(poseOf(down.body, down.voice, figure, false)).toMatchObject({ lift: 0, squash: 0.8 });
  expect(down.body.spring!.stretch.value).toBeLessThan(0);
  const end = update(down, { type: "tick", dt: FIGURE.bounce.length - 540 }, ctx);
  expect(end.body).toMatchObject({ activity: "idle", x: 300, y: 500 });
  expect(end.body.spring).toBeUndefined();
});

test("bounce impulses follow takeoff and landing even when one tick crosses both", () => {
  const ctx = context({ canSpring: true });
  const start = { body: standing({ activity: "bounce", length: FIGURE.bounce.length }), voice: silent() };
  const tick = (state: typeof start, dt: number) => update(state, { type: "tick", dt }, ctx);
  const takeoff = tick(start, 120);
  expect(takeoff.body.spring!.stretch.velocity).toBeGreaterThan(0);
  const landing = tick(takeoff, 360);
  expect(landing.body.spring!.stretch.velocity).toBeLessThan(0);
  const one = tick(start, 550).body.spring!;
  const split = tick(landing, 70).body.spring!;
  let many = start;
  for (let i = 0; i < 50; i++) many = tick(many, 11);
  for (const axis of ["lean", "stretch"] as const) {
    expect(split[axis]).toEqual(one[axis]);
    expect(many.body.spring![axis].value).toBeCloseTo(one[axis].value, 10);
    expect(many.body.spring![axis].velocity).toBeCloseTo(one[axis].velocity, 10);
  }
});

test("a bounce lands while hovered or speaking, but waits during a pull", () => {
  const ctx = context({ canSpring: true, random: () => 0 });
  const body = standing({ activity: "bounce", length: FIGURE.bounce.length });
  const peak = update({ body, voice: silent() }, { type: "tick", dt: 300 }, ctx);
  const held = update(peak, { type: "pull", dx: 10, dy: 5, height: 100 }, ctx);
  expect(update(held, { type: "tick", dt: 800 }, ctx).body).toEqual({ ...held.body, awake: 1100 });
  const released = update(held, { type: "release", cancelled: true }, ctx);
  for (const hover of [true, false]) {
    const paused = { ...ctx, held: hover };
    const start = hover ? released : update(peak, { type: "say", text: "hello" }, ctx);
    const landed = update(start, { type: "tick", dt: 300 }, paused);
    expect(landed.body.elapsed).toBe(600);
    expect(poseOf(landed.body, landed.voice, figure, false)).toMatchObject({ lift: 0, squash: 1 });
    const end = update(landed, { type: "tick", dt: 1200 }, paused);
    expect(end.body.activity).toBe("idle");
  }
});

test("a pull freezes a walk, tracks total travel, then rebounds on release", () => {
  const ctx = context({ canSpring: true });
  const body = standing({ activity: "walk", facing: -1, to: { x: 100, y: 500 }, travelled: 10 });
  const start = { body, voice: { speaking: 50, face: 100 } };
  const pull = { type: "pull", dx: 20, dy: -10, height: 100 } as const;
  const held = update(start, pull, ctx);
  const later = update(held, { type: "tick", dt: 1000 }, ctx);
  expect(later.body).toEqual({ ...held.body, awake: 1000 });
  expect(later.effects).toEqual(["hush", "resetFace"]);
  expect(update(later, click, ctx).effects).toEqual([]);
  const moved = update(later, { ...pull, dx: 30, dy: 8 }, ctx);
  expect(poseOf(moved.body, moved.voice, figure, false).spring).toEqual({ lean: 0.3, stretch: -0.08 });
  const released = update(moved, { type: "release" }, ctx);
  expect(released.body.pullFrom).toBeUndefined();
  expect(released.body.spring).toBe(moved.body.spring);
  const back = update(released, { type: "tick", dt: 260 }, ctx);
  expect(back.body.spring!.lean.value).toBeLessThan(0);
  expect(back.body.x).toBeLessThan(body.x);
});

test("cancelling restores the previous spring and switching models discards the pull", () => {
  const ctx = context({ canSpring: true });
  const start = { body: standing(), voice: silent() };
  const pull = { type: "pull", dx: -25, dy: -15, height: 100 } as const;
  const clicked = update(start, click, ctx);
  const moving = update(clicked, { type: "tick", dt: 100 }, ctx);
  const held = update(moving, pull, ctx);
  expect(held.body.spring!.lean.value).toBeCloseTo(moving.body.spring!.lean.value - 0.25);
  expect(update(held, { type: "release", cancelled: true }, ctx).body).toEqual(moving.body);
  for (const off of [context(), { ...ctx, still: true }]) {
    expect(update(start, pull, off).body.pullFrom).toBeUndefined();
    expect(update(held, { type: "tick", dt: 1 }, off).body.pullFrom).toBeUndefined();
  }
  const switched = update(held, { type: "resize", modelChanged: true }, ctx);
  expect(switched.body.pullFrom).toBeUndefined();
  expect(switched.body.spring).toBeUndefined();
  const asleep = update({ ...start, body: standing({ activity: "sleep" }) }, pull, ctx);
  const leaving = update(asleep, { type: "exit" }, ctx);
  expect(leaving.body.pullFrom).toBeUndefined();
  expect(update(leaving, { type: "tick", dt: INTERRUPT_OUT }, ctx).body.activity).toBe("exit");
});

test("a click springs only the picture and settles even while hovered or speaking", () => {
  const ctx = context({ canSpring: true, held: true, reactions: lineReaction });
  const start = { body: standing(), voice: silent() };
  const clicked = update(start, click, ctx);
  expect(clicked.effects).toEqual([{ react: { line: true } }]);
  const speaking = update(clicked, { type: "say", text: "あ" }, ctx);
  const up = update(speaking, { type: "tick", dt: 80 }, ctx);
  const pose = poseOf(up.body, up.voice, figure, false);
  expect(pose.spring!.lean).toBeGreaterThan(0);
  expect(pose.spring!.stretch).toBeGreaterThan(0);
  expect(pose).toMatchObject({ lift: 0, lean: 0, squash: 1, pose: "stand" });
  expect(up.body.elapsed).toBe(0);
  const repeat = update(up, click, ctx);
  expect(poseOf(repeat.body, repeat.voice, figure, false)).toEqual(pose);
  const back = update(repeat, { type: "tick", dt: 260 }, ctx);
  expect(back.body.spring!.lean.value).toBeLessThan(0);
  expect(update(back, { type: "tick", dt: 2500 }, ctx).body.spring).toBeUndefined();
});

test("spring motion stays with the current picture and respects reduced motion", () => {
  const ctx = context({ canSpring: true });
  const start = { body: standing({ facing: -1 }), voice: silent() };
  const moving = update(update(start, click, ctx), { type: "tick", dt: 80 }, ctx);
  expect(moving.body.spring!.lean.value).toBeLessThan(0);
  expect(poseOf(moving.body, moving.voice, figure, true).spring).toBeUndefined();
  for (const disabled of [context(), context({ canWalk: false }), { ...ctx, still: true }]) {
    expect(update(start, click, disabled).body.spring).toBeUndefined();
    expect(update(moving, { type: "tick", dt: 1 }, disabled).body.spring).toBeUndefined();
  }
  expect(update(moving, { type: "resize" }, ctx).body.spring).toBe(moving.body.spring);
  expect(update(moving, { type: "resize", modelChanged: true }, ctx).body.spring).toBeUndefined();
  expect(update(moving, { type: "reframe" }, ctx).body.spring).toBeUndefined();
});

test("facing flips at once; at rest the outer layer is still (no breathing)", () => {
  expect(poseOf(standing({ facing: -1 }), silent(), figure, false).flip).toBe(-1);
  for (const activity of ["idle", "stay"] as const) {
    const pose = poseOf(standing({ activity, elapsed: 1234 }), silent(), figure, false);
    expect([pose.lift, pose.lean, pose.squash, pose.fade]).toEqual([0, 0, 1, 1]);
  }
});

test("asleep: lies down if it can, otherwise stands and leans; the sleepy face wins", () => {
  const asleep = standing({ activity: "sleep", elapsed: 3000, length: 8000 });
  const lying = poseOf(asleep, silent(), { ...figure, caps: chibi }, false);
  expect(lying).toMatchObject({ pose: "lie", lean: 0, face: "sleepy" });
  expect(lying).not.toHaveProperty("breath");
  const plain = poseOf(asleep, silent(), figure, false);
  expect(plain.pose).toBe("stand");
  expect(plain.lean).toBeGreaterThan(0);
  expect(poseOf({ ...asleep, facing: -1 }, silent(), figure, false).lean).toBeLessThan(0);
  // A passing expression does not open its eyes.
  const expressing: Voice = { speaking: 0, face: 2000 };
  expect(poseOf(asleep, expressing, { ...figure, caps: chibi }, false).face).toBe("sleepy");
  // Dozing sits and nods.
  const dozing = poseOf(standing({ activity: "doze", elapsed: 2000 }), silent(), { ...figure, caps: chibi }, false);
  expect(dozing).toMatchObject({ pose: "sit", nod: true, face: "sleepy" });
  // Without an inner layer, sitting and lying show standing.
  expect(resolvePose("sit")).toBe("stand");
  expect(resolvePose("lie")).toBe("stand");
  expect(resolvePose("lie", { ...chibi, poses: ["stand", "sit"] })).toBe("sit");
});

test("rest changes drawings during the dip, respecting the view and motion preference", () => {
  for (const activity of ["sit", "lie", "doze", "sleep"] as const) {
    const row = MOTION.character[activity];
    const actor = { ...figure, caps: chibi, styles: [{ activities: { [activity]: { view: "back" } } }] };
    const at = (elapsed: number, still = false) =>
      poseOf(standing({ activity, elapsed, length: 3000 }), silent(), actor, still);
    expect(at(0)).toMatchObject({ pose: "stand", squash: 1, view: "back" });
    expect(at(row.in * 0.4).squash).toBeLessThan(1);
    expect(at(row.in / 2).pose).toBe(row.pose);
    expect(at(row.in)).toMatchObject({ pose: row.pose, squash: 1 });
    expect(at(3000 - row.out / 4).pose).toBe("stand");
    expect(at(1, true)).toMatchObject({ pose: row.pose, squash: 1, view: "back" });
  }
  const plain = standing({ activity: "sleep", elapsed: 100 });
  expect(poseOf(plain, silent(), figure, false)).toMatchObject({ pose: "stand", squash: 1 });
});

test("a hop crouches, lifts with a stretch, lands with a squash; the activity's pose stays", () => {
  const { length, height } = FLOURISH_MOTION.hop;
  const at = (t: number) =>
    poseOf(standing({ flourish: { kind: "hop", elapsed: t * length } }), silent(), figure, false);
  expect(at(0.1).squash).toBeLessThan(1);
  expect(at(0.1).lift).toBe(0);
  expect(at(0.25).squash).toBeGreaterThan(1);
  expect(at(0.5).lift).toBeCloseTo(height);
  expect(at(0.9).squash).toBeLessThan(1);
  expect(at(0.5)).toMatchObject({ pose: "stand", phase: "loop" });
});

test("the jump recipe and a hop use the same curve on their own clocks", () => {
  const hop = FLOURISH_MOTION.hop;
  expect(hop).toMatchObject({ length: 480, height: 18, squash: 0.85, stretch: 1.15 });
  const times = [0, 48, 96, 120, 240, 384, 432, 480, 900];
  const samples = times.map(elapsed =>
    poseOf(standing({ elapsed: 2000, flourish: { kind: "hop", elapsed } }), silent(), figure, false),
  );
  // Give an activity the identical recipe just for this comparison.
  const idle = MOTION.character.idle;
  try {
    MOTION.character.idle = { ...idle, outer: hop };
    const poses = times.map(elapsed => poseOf(standing({ elapsed }), silent(), figure, false));
    expect(poses).toEqual(samples);
    expect(poses.at(-1)).toMatchObject({ lift: 0, squash: 1 });
  } finally {
    MOTION.character.idle = idle;
  }
});

test("a marshmallow hop adds to the walking pose and preserves the stride", () => {
  const base = { ...figure, styles: styleOf({ body: "marshmallow" }) };
  const walk = standing({ activity: "walk", length: 0, travelled: 2, to: { x: 900, y: 500 } });
  const step = poseOf(walk, silent(), base, false);
  const hopping = (elapsed: number) => poseOf(
    { ...walk, flourish: { kind: "hop", elapsed } }, silent(), base, false,
  );
  expect(hopping(48).squash).toBeCloseTo(step.squash * 0.85);
  expect(hopping(240).lift).toBeCloseTo(step.lift + 18);
  expect(hopping(240).gait).toBe(step.gait);
  expect(hopping(240).stepRise).toBeCloseTo(step.lift / figure.height);
  expect(hopping(480)).toEqual(step);
});

test("a hop starts during an idle or a walk, never asleep, still or twice; it does not change the activity", () => {
  const tick = { type: "tick", dt: 100 } as const;
  const hop = (body: FigureState, over = {}) =>
    update({ body, voice: silent() }, tick, context({ random: () => 0, ...over })).body;
  const idle = hop(standing({ elapsed: 1000 }));
  expect(idle.flourish?.kind).toBe("hop");
  expect([idle.activity, idle.elapsed]).toEqual(["idle", 1100]);
  const walking = standing({ activity: "walk", length: 0, to: { x: 900, y: 500 } });
  const walked = hop(walking);
  expect(walked.flourish?.kind).toBe("hop");
  expect(walked.to).toEqual(walking.to);
  expect(walked.x).toBeGreaterThan(walking.x);
  expect(hop(standing({ activity: "sleep" })).flourish).toBeUndefined();
  expect(hop(standing({ activity: "stay", pinned: true })).flourish).toBeUndefined();
  expect(hop(standing(), { still: true }).flourish).toBeUndefined();
  expect(hop(standing(), { held: true }).flourish).toBeUndefined();
  // One at a time: a playing hop runs on, then ends.
  expect(hop(idle).flourish).toEqual({ kind: "hop", elapsed: 100 });
  expect(hop({ ...idle, flourish: { kind: "hop", elapsed: 470 } }).flourish).toBeUndefined();
  // Carried mid-hop: the hop is gone.
  expect(update({ body: idle, voice: silent() }, { type: "grab" }, context()).body.flourish).toBeUndefined();
});

test("the hop rate is the same at 30 and at 120 frames a second", () => {
  const count = (dt: number) => {
    let seed = 7;
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    let hops = 0;
    for (let t = 0; t < 2_000_000; t += dt) {
      const body = standing({ elapsed: 0, length: 1e12 });
      const next = update({ body, voice: silent() }, { type: "tick", dt }, context({ random }));
      if (next.body.flourish) hops++;
    }
    return hops;
  };
  // About one hop per 50 s of idling: 40 in 2000 s.
  expect(count(1000 / 30)).toBeGreaterThan(25);
  expect(count(1000 / 30)).toBeLessThan(60);
  expect(Math.abs(count(1000 / 120) - count(1000 / 30))).toBeLessThan(20);
});

test("an interrupted sleeper gets up first: the event waits for a short out", () => {
  const asleep = { body: standing({ activity: "sleep", elapsed: 3000, length: 8000 }), voice: silent() };
  const spot = { x: 800, y: 580 };
  const waiting = update(asleep, { type: "pin", spot }, context());
  expect(waiting.body).toMatchObject({ activity: "sleep", pending: { type: "pin" } });
  expect(waiting.body.length - waiting.body.elapsed).toBe(INTERRUPT_OUT);
  expect(poseOf(waiting.body, silent(), figure, false).phase).toBe("out");
  // A second event replaces the waiting one.
  const exit = { type: "exit" } as const;
  const replaced = update(waiting, exit, context());
  expect(replaced.body.pending).toEqual(exit);
  // When the out ends, the event applies (and its puff).
  const gone = update(replaced, { type: "tick", dt: INTERRUPT_OUT }, context());
  expect(gone.body.activity).toBe("exit");
  expect(gone.effects).toEqual(["poof"]);
  expect(gone.body.pending).toBeUndefined();
  // A drag never waits; idle and walk switch at once; still, too.
  expect(update(asleep, { type: "grab" }, context()).body.activity).toBe("carried");
  expect(update({ ...asleep, body: standing() }, { type: "pin", spot }, context()).body.activity).toBe("walk");
  expect(update(asleep, { type: "pin", spot }, context({ still: true })).body.activity).toBe("stay");
  // Closing the card while it waits: it stays asleep, nothing pending.
  expect(update(waiting, { type: "unpin" }, context()).body.pending).toBeUndefined();
});

test("the next activity comes from the behaviour table: never a hop; naps only after 90 s awake; no fill without a bowl", () => {
  const picks = (awake: number) => {
    const seen = new Set<string>();
    for (let i = 0; i < 100; i++) {
      const body = standing({ elapsed: 4999, awake });
      const next = update({ body, voice: silent() }, { type: "tick", dt: 10 }, context({ random: sequence(i / 100, 0.5, 0.99) }));
      seen.add(next.body.activity);
    }
    return [...seen].sort();
  };
  expect(picks(0)).toEqual(["idle", "sit", "walk"]);
  expect(picks(90_000)).toEqual(["doze", "idle", "sit", "sleep", "walk"]);
});

test("styles: the later one wins, field by field; without styles the row is unchanged", () => {
  const row = MOTION.character.walk;
  expect(rowOf("walk", {})).toEqual(row);
  const waddle = rowOf("walk", { styles: styleOf({ body: "elizabeth" }) });
  expect(waddle.outer).toMatchObject({ recipe: "step", rock: BODY_STYLES.elizabeth.activities!.walk!.outer!.rock });
  expect(waddle.pose).toBe("walk");
  const both = styled(row, { face: "happy", outer: { rise: 0.1 } }, { face: "angry" });
  expect(both).toMatchObject({ face: "angry", pose: "walk", outer: { rise: 0.1, rock: (row.outer as { rock: number }).rock } });
  // A face the model does not list falls back.
  const asleep = standing({ activity: "sleep", elapsed: 3000 });
  expect(poseOf(asleep, silent(), { ...figure, caps: { ...chibi, faces: ["neutral"] } }, false).face).toBe("neutral");
});

test("reduced motion: a neutral pose for every activity; appearing and disappearing only fade", () => {
  for (const activity of Object.keys(MOTION.character) as Activity[]) {
    const pose = poseOf(
      standing({ activity, elapsed: 75, length: 150, flourish: { kind: "hop", elapsed: 200 }, travelled: 10 }),
      silent(),
      figure,
      true,
    );
    const fade = activity === "enter" || activity === "exit" ? 0.5 : 1;
    expect([pose.lift, pose.lean, pose.squash, pose.fade, pose.phase]).toEqual([0, 0, 1, fade, "loop"]);
  }
});

test("a puff: appearing fades and grows in, disappearing fades and sinks", () => {
  const at = (activity: "enter" | "exit", t: number) =>
    poseOf(standing({ activity, elapsed: t * 400, length: 400 }), silent(), figure, false);
  expect(at("enter", 0)).toMatchObject({ fade: 0, squash: 0.7 });
  expect(at("enter", 1)).toMatchObject({ fade: 1, squash: 1 });
  expect(at("exit", 0)).toMatchObject({ fade: 1, squash: 1 });
  expect(at("exit", 1)).toMatchObject({ fade: 0, squash: 0.7 });
  expect(at("exit", 0.5).fade).toBeCloseTo(0.5);
});

test("marks: the face's symbol beside the head and its background behind; zzz asleep; no symbol while its bubble shows", () => {
  const face = (state: FigureState, voice = silent()) => poseOf(state, voice, figure, false).face;
  const asleep = standing({ activity: "sleep", elapsed: 3000, length: 30000 });
  expect(marksOf(face(asleep), silent(), "usercustomed")).toEqual({ symbol: "zzz" });
  expect(marksOf(face(standing({ activity: "doze", elapsed: 3000 })), silent(), "katsura")).toEqual({ symbol: "zzz" });
  // Carried shows no face of its own (2026-12-26): a grab row's face shows instead.
  for (const activity of ["idle", "walk", "stay", "enter", "exit", "carried"] as const)
    expect(marksOf(face(standing({ activity })), silent(), "usercustomed")).toEqual({});
  // Its bubble shows: no symbol; the background stays.
  const speaking = { speaking: 1000, face: 0 };
  expect(marksOf(face(asleep, speaking), speaking, "usercustomed")).toEqual({});
  expect(marksOf("angry", speaking, "takasugi")).toEqual({ background: "heat" });
  // A passing face's marks, the owner's version first: surprised, ! and the concentration lines.
  expect(marksOf("surprised", silent(), "usercustomed")).toEqual({
    symbol: "exclaim",
    background: "focusLines",
  });
  expect(marksOf("happy", silent(), "takasugi")).toEqual({ background: "flowers" });
  expect(marksOf(undefined, silent(), "katsura")).toEqual({});
});

test("activity drawings win over posture defaults, with character overrides within each", () => {
  const body = { poses: { sit: { drawing: "sit" } }, activities: { doze: { drawing: "lie" } } } as const;
  const character = { poses: { sit: { drawing: "stand" } } } as const;
  const styles = [body, character];
  expect(rowOf("sit", { styles }).drawing).toBe("stand");
  expect(rowOf("doze", { styles }).drawing).toBe("lie");
  expect(rowOf("doze", { styles: [body, { activities: { doze: { drawing: "sit" } } }] }).drawing).toBe("sit");
  const sitting = standing({ activity: "sit", elapsed: 900 });
  expect(poseOf(sitting, silent(), { ...figure, styles }, false).drawing).toBeUndefined();
  const actor = { ...figure, caps: chibi, styles };
  expect(poseOf({ ...sitting, elapsed: 0 }, silent(), actor, false).drawing).toBeUndefined();
  expect(poseOf(sitting, silent(), actor, false).drawing).toBe("stand");
});

test("an externally held activity enters, repeats from the end of entry and exits on interruption", () => {
  const styles = [{ activities: { sit: { in: 200, period: 1000, out: 60 } } }];
  const actor = { ...figure, caps: chibi, styles };
  const ctx = context({ styles });
  let state = { body: standing({ activity: "sit", length: Infinity }), voice: silent() };
  const tick = (dt: number) => {
    state = update(state, { type: "tick", dt }, ctx);
    return poseOf(state.body, state.voice, actor, false);
  };
  expect(tick(100)).toMatchObject({ phase: "in", progress: 0.5 });
  expect(tick(100)).toMatchObject({ phase: "loop", progress: 0 });
  expect(tick(2250)).toMatchObject({ phase: "loop", progress: 0.25 });
  expect(poseOf(state.body, state.voice, actor, true).progress).toBe(0);
  state = update(state, { type: "exit" }, ctx);
  expect(tick(30)).toMatchObject({ phase: "out", progress: 0.5 });
  tick(30);
  expect(state.body.activity).toBe("exit");
});
