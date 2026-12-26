import { expect, test } from "./fixtures";
import {
  BEHAVIOUR,
  MOTION,
  NAP_AFTER,
  RULES,
  SPRING,
  areas,
  choose,
  longRunShares,
  silent,
  startFigure,
  update,
  type Activity,
  type FigureState,
} from "../src/figures";

// The behaviour table (figures/behaviour.ts; BACKSTAGE_BEHAVIOUR.md §2.8b):
// what a figure does next on its own.

const stage = { width: 1440, height: 840 };
const { floor } = areas(stage);
const table = BEHAVIOUR.character;
const free = Object.keys(table) as Activity[];

/** A small seeded generator, so a long run repeats. */
const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const state = (over: Partial<FigureState> = {}): FigureState => ({
  x: 700,
  y: floor.bottom,
  facing: 1,
  activity: "idle",
  elapsed: 0,
  length: 1000,
  ...over,
});
const context = (random: () => number) => ({ area: floor, random, still: false });

test("every row leads only to rows of the table, by positive weights; every free activity is reachable, but together", () => {
  for (const [activity, row] of Object.entries(table)) {
    expect(Object.keys(row!.next).length).toBeGreaterThan(0);
    for (const [next, weight] of Object.entries(row!.next)) {
      expect(free).toContain(next);
      expect(weight).toBeGreaterThan(0);
    }
    // A length, or a walk's distance; a motion row to show it; free in the machine.
    expect(row!.lasts ?? row!.distance).toBeDefined();
    expect(MOTION.character[activity as Activity]).toBeDefined();
    expect(RULES.free).toContain(activity);
  }
  const reached = new Set<Activity>(["idle"]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const activity of [...reached])
      for (const next of Object.keys(table[activity]?.next ?? {}) as Activity[])
        if (!reached.has(next)) {
          reached.add(next);
          grew = true;
        }
  }
  // A group's encounter only starts from the scene's event (guide step 10c).
  expect([...reached].sort()).toEqual(free.filter((activity) => activity !== "together").sort());
  expect(free).toContain("together");
  expect(free).not.toContain("lie");
});

test("naps only after 90 s awake; the time awake counts up, holds while napping, and starts again on waking", () => {
  const random = seeded(1);
  const picks = (awake: number) =>
    new Set(Array.from({ length: 400 }, () => choose("character", state({ awake }), random)));
  expect([...picks(NAP_AFTER - 1)].some((a) => a === "doze" || a === "sleep")).toBe(false);
  expect(picks(NAP_AFTER).has("doze")).toBe(true);
  expect(picks(NAP_AFTER).has("sleep")).toBe(true);
  const tick = (body: FigureState, dt: number, random = () => 0.5) =>
    update({ body, voice: silent() }, { type: "tick", dt }, context(random)).body;
  expect(tick(state({ length: 100_000, awake: 0 }), 1000).awake).toBe(1000);
  expect(tick(state({ activity: "doze", length: 10_000, awake: NAP_AFTER }), 1000).awake).toBe(NAP_AFTER);
  // The doze ends. 0.1 picks idle (doze's row: idle 55 · sit 30 · sleep 15): awake again from 0.
  const ending = state({ activity: "doze", elapsed: 9_999, length: 10_000, awake: NAP_AFTER });
  expect(tick(ending, 10, () => 0.1)).toMatchObject({ activity: "idle", awake: 0 });
  // 0.95 picks sleep: the doze deepens, and its time awake is kept.
  expect(tick(ending, 10, () => 0.95)).toMatchObject({ activity: "sleep", awake: NAP_AFTER });
});

test("an activity at a place is never chosen without one: no fill before the bowl", () => {
  const random = seeded(2);
  for (let i = 0; i < 2000; i++)
    expect(choose("character", state({ awake: NAP_AFTER }), random)).not.toBe("fill");
  // With the bowl offered (guide step 11), it is.
  const bowl = new Set(["bowl"]);
  const chosen = new Set(Array.from({ length: 2000 }, () => choose("character", state(), random, bowl)));
  expect(chosen.has("fill")).toBe(true);
  // After a directed activity (an arrival), it simply stands for a while.
  expect(choose("character", state({ activity: "enter" }), random)).toBe("idle");
});

test("spring lasts its animation, then idles or dozes", () => {
  expect(table.spring!.lasts).toEqual([SPRING.length, SPRING.length]);
  expect(Object.keys(table.spring!.next).sort()).toEqual(["doze", "idle"]);
  const random = seeded(6);
  const springing = update(
    { body: state({ elapsed: 999, length: 1000 }), voice: silent() },
    { type: "tick", dt: 10 },
    // 0.99 picks spring from idle's row (idle 12 · … · spring 3 last).
    context(() => 0.99),
  ).body;
  expect(springing).toMatchObject({ activity: "spring", length: SPRING.length });
  const after = update({ body: springing, voice: silent() }, { type: "tick", dt: SPRING.length }, context(random)).body;
  expect(["idle", "doze"]).toContain(after.activity);
});

test("a stroll goes 8–30% of its area's width to one side, never where the feet would be hidden", () => {
  const width = floor.right - floor.left;
  const random = seeded(3);
  let within = 0;
  for (let i = 0; i < 300; i++) {
    const from = state({ x: floor.left + random() * width, elapsed: 999, length: 1000 });
    let first = true;
    // The first draw picks a walk from idle's row (0.1); the rest are random.
    const draw = () => (first ? ((first = false), 0.1) : random());
    const walking = update({ body: from, voice: silent() }, { type: "tick", dt: 10 }, context(draw)).body;
    expect(walking.activity).toBe("walk");
    const share = Math.abs(walking.to!.x - from.x) / width;
    if (share >= 0.08 - 1e-9 && share <= 0.3 + 1e-9) within++;
  }
  expect(within).toBeGreaterThan(285);
});

test("the page opens with figures already about their lives: drawn from the long-run shares, partway through", () => {
  const random = seeded(4);
  const seen = new Map<Activity, number>();
  let partway = 0;
  for (let i = 0; i < 2000; i++) {
    const figure = startFigure(floor, random);
    seen.set(figure.activity, (seen.get(figure.activity) ?? 0) + 1);
    if (figure.activity !== "walk" && figure.elapsed > 0) partway++;
    expect(figure.x >= floor.left && figure.x <= floor.right).toBe(true);
  }
  // Some are already asleep or dozing; none at the bowl; most partway through.
  expect((seen.get("sleep") ?? 0) + (seen.get("doze") ?? 0)).toBeGreaterThan(60);
  expect(seen.has("fill")).toBe(false);
  expect(partway).toBeGreaterThan(1000);
  const shares = longRunShares("character", [2000, 9000]);
  expect(Object.values(shares).reduce((sum, share) => sum + share!, 0)).toBeCloseTo(1);
});

test("a long run keeps to the table: about 68% resting, 24% walking, 8% napping; never outside its area", () => {
  const random = seeded(5);
  let figure = { body: state({ x: (floor.left + floor.right) / 2 }), voice: silent() };
  const time: Partial<Record<Activity, number>> = {};
  const dt = 100;
  const ticks = 100_000;
  let outside = 0;
  for (let i = 0; i < ticks; i++) {
    figure = update(figure, { type: "tick", dt }, context(random));
    const { activity, x, y } = figure.body;
    time[activity] = (time[activity] ?? 0) + dt;
    if (x < floor.left - 1e-6 || x > floor.right + 1e-6 || y < floor.top - 1e-6 || y > floor.bottom + 1e-6)
      outside++;
  }
  const share = (...activities: Activity[]) =>
    activities.reduce((sum, activity) => sum + (time[activity] ?? 0), 0) / (ticks * dt);
  expect(outside).toBe(0);
  expect(share("idle", "sit")).toBeGreaterThan(0.55);
  expect(share("idle", "sit")).toBeLessThan(0.8);
  expect(share("walk")).toBeGreaterThan(0.12);
  expect(share("walk")).toBeLessThan(0.35);
  expect(share("doze", "sleep")).toBeGreaterThan(0.03);
  expect(share("doze", "sleep")).toBeLessThan(0.15);
  expect(share("spring")).toBeGreaterThan(0);
  expect(share("fill")).toBe(0);
});

test("flourishes: one at a time in the room; none while an expression shows", () => {
  const idle = state({ length: 1_000_000 });
  // 0: a hop starts whenever one may.
  const tick = (voice = silent(), flourishing = 0) =>
    update({ body: idle, voice }, { type: "tick", dt: 100 }, { ...context(() => 0), flourishing }).body;
  expect(tick().flourish?.kind).toBe("hop");
  expect(tick(silent(), 1).flourish).toBeUndefined();
  expect(tick({ speaking: 0, face: 2000 }).flourish).toBeUndefined();
});
