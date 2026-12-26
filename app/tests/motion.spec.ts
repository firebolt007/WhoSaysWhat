import { expect, test } from "./fixtures";
import {
  BODY_STYLES,
  FIGURE,
  FLOURISH_MOTION,
  INTERRUPT_OUT,
  MOTION,
  marksOf,
  RULES,
  SPRING,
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
  random: sequence(0.5),
  still: false,
  ...over,
});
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
  expect(picks(0)).toEqual(["idle", "sit", "spring", "walk"]);
  expect(picks(90_000)).toEqual(["doze", "idle", "sit", "sleep", "spring", "walk"]);
});

test("spring: the whole model bounces, smaller each time, then stands; nothing with reduced motion", () => {
  const at = (t: number) =>
    poseOf(standing({ activity: "spring", elapsed: t * SPRING.length, length: SPRING.length }), silent(), figure, false);
  // The top of each bounce: lower each time.
  const tops = [0, 1, 2].map((i) => at((i + 0.5) / SPRING.bounces).lift);
  expect(tops[0]).toBeCloseTo(SPRING.height * figure.height);
  expect(tops[1]).toBeLessThan(tops[0]!);
  expect(tops[2]).toBeLessThan(tops[1]!);
  // A crouch before the first bounce; at the end it stands as at rest.
  expect(at(0.05 / SPRING.bounces).squash).toBeLessThan(1);
  expect(at(1)).toMatchObject({ lift: 0, squash: 1, pose: "stand", face: "surprised" });
  expect(poseOf(standing({ activity: "spring", elapsed: 500, length: SPRING.length }), silent(), figure, true)).toMatchObject({ lift: 0, squash: 1 });
});

test("styles: the later one wins, field by field; without styles the row is unchanged", () => {
  const row = MOTION.character.walk;
  expect(rowOf("walk", {})).toEqual(row);
  const waddle = rowOf("walk", { styles: styleOf({ body: "elizabeth" }) });
  expect(waddle.outer).toMatchObject({ recipe: "step", rock: BODY_STYLES.elizabeth.walk!.outer!.rock });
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
