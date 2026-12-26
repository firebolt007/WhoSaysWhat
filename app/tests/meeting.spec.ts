import { expect, test } from "./fixtures";
import { FACE_FALLBACK } from "../src/avatar/pose";
import {
  BEHAVIOUR,
  MEETING,
  NO_MEETINGS,
  RULES,
  areas,
  bumps,
  canMeet,
  chooseMeeting,
  inEncounter,
  silent,
  touching,
  update,
  type Activity,
  type FigureState,
  type Meeter,
  type MeetingMemory,
} from "../src/figures";

// Meetings by chance (figures/meeting.ts; BACKSTAGE_BEHAVIOUR.md §2.11):
// what happens when two figures bump into each other. The numbers are
// read from MEETING, so tuning the table by hand keeps these passing.

const reach = { width: 120, depth: 280 };
const across = MEETING.reach.across * reach.width;
const deep = MEETING.reach.deep * reach.depth;

/** A small seeded generator, so a long run repeats. */
const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const body = (over: Partial<FigureState> = {}): FigureState => ({
  x: 0,
  y: 0,
  facing: 1,
  activity: "idle",
  elapsed: 0,
  length: 1000,
  ...over,
});
const at = (id: string, x: number, free = true): Meeter => ({ id, x, y: 700, free });

test("the meeting table names only faces that exist and free activities that need no place", () => {
  for (const [face, weight] of Object.entries(MEETING.faces)) {
    expect(Object.keys(FACE_FALLBACK)).toContain(face);
    expect(weight).toBeGreaterThanOrEqual(0);
  }
  for (const [activity, weight] of Object.entries(MEETING.activities)) {
    expect(RULES.free).toContain(activity);
    expect(BEHAVIOUR.character[activity as Activity]?.at).toBeUndefined();
    expect(weight).toBeGreaterThanOrEqual(0);
  }
  expect(MEETING.group).toBeGreaterThanOrEqual(0);
  expect(MEETING.group).toBeLessThanOrEqual(1);
});

test("feet close across and in depth touch; apart in either they do not", () => {
  const a = { x: 500, y: 700 };
  expect(touching(a, { x: 500 + across * 0.9, y: 700 + deep * 0.9 }, reach)).toBe(true);
  expect(touching(a, { x: 500 - across * 0.9, y: 700 - deep * 0.9 }, reach)).toBe(true);
  expect(touching(a, { x: 500 + across * 1.1, y: 700 }, reach)).toBe(false);
  expect(touching(a, { x: 500, y: 700 + deep * 1.1 }, reach)).toBe(false);
});

test("a bump counts once when two start touching, then waits for its cooldown", () => {
  const apart = [at("a", 100), at("b", 100 + across * 3)];
  const close = [at("a", 100), at("b", 100 + across / 2)];
  let memory: MeetingMemory = NO_MEETINGS;
  const frame = (figures: Meeter[], now: number) => {
    const result = bumps(figures, reach, memory, now);
    memory = result.memory;
    return result.pairs;
  };
  expect(frame(apart, 0)).toEqual([]);
  expect(frame(close, 1000)).toEqual([["a", "b"]]);
  // Still touching: no new bump.
  expect(frame(close, 2000)).toEqual([]);
  // Apart, then touching again within the cooldown: none.
  expect(frame(apart, 3000)).toEqual([]);
  expect(frame(close, 4000)).toEqual([]);
  // After the cooldown: a bump again.
  expect(frame(apart, 1000 + MEETING.cooldown)).toEqual([]);
  expect(frame(close, 1001 + MEETING.cooldown)).toEqual([["a", "b"]]);
});

test("only free figures bump, a figure bumps into one other at most, and waking up beside one is no bump", () => {
  // Each frame after one where both were apart (and seen).
  const after = (apart: Meeter[], close: Meeter[]) =>
    bumps(close, reach, bumps(apart, reach, NO_MEETINGS, 0).memory, 100);
  expect(
    after(
      [at("a", 100, false), at("b", 100 + across * 3)],
      [at("a", 100, false), at("b", 100 + across / 2)],
    ).pairs,
  ).toEqual([]);
  // Three together: one pair; the third does not bump them while they still touch.
  const spread = [at("a", 100), at("b", 100 + across * 3), at("c", 100 + across * 6)];
  const three = [at("a", 100), at("b", 100 + across / 3), at("c", 100 + (across * 2) / 3)];
  const first = after(spread, three);
  expect(first.pairs).toEqual([["a", "b"]]);
  expect(bumps(three, reach, first.memory, 200).pairs).toEqual([]);
  // Touching while asleep, still touching once awake: no bump.
  const asleep = after(
    [at("a", 100, false), at("b", 100 + across * 3)],
    [at("a", 100, false), at("b", 100 + across / 2)],
  );
  expect(
    bumps([at("a", 100), at("b", 100 + across / 2)], reach, asleep.memory, 200).pairs,
  ).toEqual([]);
});

test("a figure in the user's hands touches nobody yet: put down beside another, it bumps into it once let be", () => {
  const apart = [at("a", 100), at("b", 100 + across * 3)];
  // Carried over to b, then put down with the pointer still on it.
  const handled = [{ ...at("a", 100, false), handled: true }, at("b", 100 + across / 2)];
  // The pointer gone: a free, and touching b.
  const letBe = [at("a", 100), at("b", 100 + across / 2)];
  let memory = bumps(apart, reach, NO_MEETINGS, 0).memory;
  for (const now of [100, 200]) {
    const frame = bumps(handled, reach, memory, now);
    expect(frame.pairs).toEqual([]);
    memory = frame.memory;
  }
  expect(bumps(letBe, reach, memory, 300).pairs).toEqual([["a", "b"]]);
});

test("a figure that has just appeared bumps into nobody it already touches", () => {
  // The page opens with two figures touching: no bump, then or later.
  const close = [at("a", 100), at("b", 100 + across / 2)];
  const opened = bumps(close, reach, NO_MEETINGS, 0);
  expect(opened.pairs).toEqual([]);
  expect(bumps(close, reach, opened.memory, 100).pairs).toEqual([]);
  // A third appears right beside one of them: no bump either.
  const before = bumps([at("a", 100), at("b", 100 + across * 3)], reach, NO_MEETINGS, 0);
  const arrived = bumps(
    [at("a", 100), at("b", 100 + across * 3), at("c", 100 + across / 2)],
    reach,
    before.memory,
    100,
  );
  expect(arrived.pairs).toEqual([]);
});

test("only figures going about their own life and awake, not in a group's encounter, can bump", () => {
  expect(canMeet(body(), silent())).toBe(true);
  expect(canMeet(body({ activity: "walk" }), silent())).toBe(true);
  for (const activity of ["sleep", "doze", "fill", "together", "stay", "carried", "enter", "exit", "gone"] as Activity[])
    expect(canMeet(body({ activity }), silent()), activity).toBe(false);
  expect(canMeet(body({ pinned: true }), silent())).toBe(false);
  expect(canMeet(body({ clearing: true }), silent())).toBe(false);
  expect(canMeet(body({ pending: { type: "exit" } }), silent())).toBe(false);
  expect(canMeet(body(), { speaking: 1000, face: 0 })).toBe(false);
});

test("a bump leads to the group's encounter at its chance, otherwise a face or an activity by weight", () => {
  const random = seeded(3);
  const runs = 20_000;
  const counts = { group: 0, face: 0, activity: 0 };
  const faces = new Set<string>();
  const activities = new Set<string>();
  for (let i = 0; i < runs; i++) {
    const meeting = chooseMeeting(true, random)!;
    counts[meeting.kind]++;
    if (meeting.kind === "face") meeting.faces.forEach((face) => faces.add(face));
    if (meeting.kind === "activity")
      meeting.activities.forEach((activity) => activities.add(activity));
  }
  expect(counts.group / runs).toBeCloseTo(MEETING.group, 1);
  const others = runs - counts.group;
  const total = MEETING.outcomes.face + MEETING.outcomes.activity;
  for (const kind of ["face", "activity"] as const)
    expect(counts[kind] / others, kind).toBeCloseTo(MEETING.outcomes[kind] / total, 1);
  for (const face of faces) expect(Object.keys(MEETING.faces)).toContain(face);
  for (const activity of activities) expect(Object.keys(MEETING.activities)).toContain(activity);
  // Without a saved group: never the group's encounter.
  for (let i = 0; i < 1000; i++) expect(chooseMeeting(false, random)?.kind).not.toBe("group");
});

test("with no face listed a bump never shows one; with nothing listed nothing happens", () => {
  const saved = { faces: MEETING.faces, activities: MEETING.activities };
  try {
    MEETING.faces = {};
    const random = seeded(5);
    for (let i = 0; i < 2000; i++) expect(chooseMeeting(false, random)?.kind).not.toBe("face");
    MEETING.activities = {};
    expect(chooseMeeting(false, random)).toBeUndefined();
  } finally {
    MEETING.faces = saved.faces;
    MEETING.activities = saved.activities;
  }
});

// The meet event (figures/machine.ts): the bump's activity starts now.
const floor = areas({ width: 1440, height: 840 }).floor;
const context = { area: floor, random: seeded(7), still: false };
const meet = (state: FigureState, activity: Activity) =>
  update({ body: state, voice: silent() }, { type: "meet", activity }, context).body;

test("a bump's activity starts at once, its length from the behaviour table; a walk gets a stroll", () => {
  const idle = body({ x: 700, y: floor.bottom, awake: 1000 });
  const sat = meet(idle, "sit");
  expect(sat.activity).toBe("sit");
  expect(sat.elapsed).toBe(0);
  const [low, high] = BEHAVIOUR.character.sit!.lasts!;
  expect(sat.length).toBeGreaterThanOrEqual(low);
  expect(sat.length).toBeLessThanOrEqual(high);
  const walking = meet(idle, "walk");
  expect(walking.activity).toBe("walk");
  expect(walking.to).toBeDefined();
  expect(walking.facing).toBe(walking.to!.x < idle.x ? -1 : 1);
});

test("a sitting figure gets up first: the bump's activity waits for a short out", () => {
  const sitting = body({ x: 700, y: floor.bottom, activity: "sit", elapsed: 2000, length: 9000 });
  let figure = { body: meet(sitting, "idle"), voice: silent() };
  expect(figure.body.activity).toBe("sit");
  expect(figure.body.pending).toEqual({ type: "meet", activity: "idle" });
  for (let i = 0; i < 20 && figure.body.activity === "sit"; i++)
    figure = update(figure, { type: "tick", dt: 16 }, context);
  expect(figure.body.activity).toBe("idle");
});

test("a bump starts nothing for a figure that is busy, and never an activity that needs a place", () => {
  const idle = body({ x: 700, y: floor.bottom });
  for (const busy of [
    body({ activity: "carried" }),
    body({ activity: "stay", pinned: true }),
    body({ activity: "exit", elapsed: 100, length: 400 }),
    body({ clearing: true, activity: "walk", to: { x: 900, y: floor.bottom } }),
  ])
    expect(meet(busy, "spring")).toEqual(busy);
  // Waiting for another event: it keeps waiting for that one.
  const waiting = body({ activity: "sit", elapsed: 2000, length: 2100, pending: { type: "exit" } });
  expect(meet(waiting, "idle")).toEqual(waiting);
  expect(meet(idle, "fill")).toEqual(idle);
});

// A group's encounter (guide step 10c): the scene sends both members the
// meet event with `together`.
test("a group's encounter: together starts at once and lasts its 10 s still, then idle or walk; with reduced motion it ends on time too", () => {
  const idle = body({ x: 700, y: floor.bottom, awake: 1000 });
  const together = meet(idle, "together");
  expect(together.activity).toBe("together");
  expect(together.length).toBe(10_000);
  expect(BEHAVIOUR.character.together!.lasts).toEqual([10_000, 10_000]);
  expect(inEncounter(together)).toBe(true);
  // It stands where it is meanwhile, then idles or walks off.
  let figure = { body: together, voice: silent() };
  figure = update(figure, { type: "tick", dt: 9_000 }, context);
  expect(figure.body.activity).toBe("together");
  expect(figure.body.x).toBe(700);
  figure = update(figure, { type: "tick", dt: 1_000 }, context);
  expect(["idle", "walk"]).toContain(figure.body.activity);
  expect(inEncounter(figure.body)).toBe(false);
  // Reduced motion: nothing moves, but the encounter still ends: it stands.
  const still = { ...context, still: true };
  let quiet = update({ body: together, voice: silent() }, { type: "tick", dt: 9_999 }, still);
  expect(quiet.body.activity).toBe("together");
  quiet = update(quiet, { type: "tick", dt: 1 }, still);
  expect(quiet.body.activity).toBe("idle");
});

test("a sitter gets up before its encounter and counts as in it meanwhile; a grab or the scene's start event ends it", () => {
  const sitting = body({ x: 700, y: floor.bottom, activity: "sit", elapsed: 2000, length: 9000 });
  const getting = meet(sitting, "together");
  expect(getting.activity).toBe("sit");
  expect(inEncounter(getting)).toBe(true);
  expect(canMeet(getting, silent())).toBe(false);
  const together = meet(body({ x: 700, y: floor.bottom }), "together");
  // Carried off: no longer in it.
  const grabbed = update({ body: together, voice: silent() }, { type: "grab" }, context).body;
  expect(grabbed.activity).toBe("carried");
  expect(inEncounter(grabbed)).toBe(false);
  // Its partner left: the scene has it stand at once.
  const stood = update({ body: together, voice: silent() }, { type: "start", activity: "idle" }, context).body;
  expect(stood.activity).toBe("idle");
  // Getting up for it: it stands instead.
  const instead = update({ body: getting, voice: silent() }, { type: "start", activity: "idle" }, context).body;
  expect(instead.activity).toBe("idle");
  expect(inEncounter(instead)).toBe(false);
});
