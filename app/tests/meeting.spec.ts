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
  inMeeting,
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

test("the meeting table names only faces that exist; a meeting lasts longer for a group", () => {
  for (const [face, weight] of Object.entries(MEETING.faces)) {
    expect(Object.keys(FACE_FALLBACK)).toContain(face);
    expect(weight).toBeGreaterThanOrEqual(0);
  }
  expect(MEETING.group).toBeGreaterThanOrEqual(0);
  expect(MEETING.group).toBeLessThanOrEqual(1);
  expect(MEETING.chance).toBeGreaterThan(0);
  expect(MEETING.chance).toBeLessThanOrEqual(1);
  expect(MEETING.lasts.ungrouped).toBeGreaterThan(0);
  expect(MEETING.lasts.grouped).toBeGreaterThan(MEETING.lasts.ungrouped);
  // The meeting activities are free, but have no behaviour row: only a
  // meeting starts and ends them.
  for (const activity of ["greet", "together"] as Activity[]) {
    expect(RULES.free).toContain(activity);
    expect(BEHAVIOUR.character[activity]).toBeUndefined();
  }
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

test("a carried figure touches nobody; put down beside another it bumps into it at once, by hand: under the pointer and within the cooldown", () => {
  const apart = [at("a", 100), at("b", 100 + across * 3)];
  const close = [at("a", 100), at("b", 100 + across / 2)];
  const carried = [{ ...close[0]!, handled: true }, close[1]!];
  // Put down beside b, the pointer still on it.
  const put = [{ ...close[0]!, byHand: true, held: true }, close[1]!];
  let frame = bumps(apart, reach, NO_MEETINGS, 0);
  frame = bumps(carried, reach, frame.memory, 100);
  expect(frame.pairs).toEqual([]);
  frame = bumps(put, reach, frame.memory, 200);
  expect(frame.pairs).toEqual([["a", "b"]]);
  // Apart, then wandering into each other within the cooldown: no bump.
  frame = bumps(apart, reach, frame.memory, 300);
  frame = bumps(close, reach, frame.memory, 400);
  expect(frame.pairs).toEqual([]);
  // Picked up and put down beside b again within the cooldown: a bump.
  frame = bumps(carried, reach, frame.memory, 500);
  frame = bumps(put, reach, frame.memory, 600);
  expect(frame.pairs).toEqual([["a", "b"]]);
});

test("put down beside a busy figure (asleep), a figure meets nobody, then or once it wakes", () => {
  const busy = at("b", 100 + across / 2, false);
  let frame = bumps([at("a", 100), at("b", 100 + across * 3, false)], reach, NO_MEETINGS, 0);
  frame = bumps([{ ...at("a", 100), handled: true }, busy], reach, frame.memory, 100);
  frame = bumps([{ ...at("a", 100), byHand: true }, busy], reach, frame.memory, 200);
  expect(frame.pairs).toEqual([]);
  // Awake, still beside it: no new bump.
  expect(bumps([at("a", 100), at("b", 100 + across / 2)], reach, frame.memory, 300).pairs).toEqual([]);
});

test("a figure under the pointer starts no touch but keeps one it had; one just put down meets at once even so", () => {
  const apart = [at("a", 100), at("b", 100 + across * 3)];
  const close = [at("a", 100), at("b", 100 + across / 2)];
  // b, under the pointer, is walked into: no bump until the pointer leaves it.
  let frame = bumps(apart, reach, NO_MEETINGS, 0);
  frame = bumps([close[0]!, { ...close[1]!, held: true }], reach, frame.memory, 100);
  expect(frame.pairs).toEqual([]);
  expect(bumps(close, reach, frame.memory, 200).pairs).toEqual([["a", "b"]]);
  // a put down beside b with the pointer over b (the drag lagging): at once.
  frame = bumps(apart, reach, NO_MEETINGS, 0);
  frame = bumps([{ ...close[0]!, handled: true }, close[1]!], reach, frame.memory, 100);
  expect(
    bumps([{ ...close[0]!, byHand: true }, { ...close[1]!, held: true }], reach, frame.memory, 200).pairs,
  ).toEqual([["a", "b"]]);
  // Two who already touch: hovering over one, then leaving it, starts nothing.
  const touching = [at("c", 100), at("d", 100 + across / 2)];
  let memory = bumps(touching, reach, NO_MEETINGS, 0).memory;
  memory = bumps(touching, reach, memory, 100).memory;
  memory = bumps([{ ...touching[0]!, held: true }, touching[1]!], reach, memory, 200).memory;
  expect(bumps(touching, reach, memory, 300).pairs).toEqual([]);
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
  for (const activity of ["sleep", "doze", "fill", "greet", "together", "stay", "carried", "enter", "exit", "gone"] as Activity[])
    expect(canMeet(body({ activity }), silent()), activity).toBe(false);
  expect(canMeet(body({ pinned: true }), silent())).toBe(false);
  expect(canMeet(body({ clearing: true }), silent())).toBe(false);
  expect(canMeet(body({ pending: { type: "exit" } }), silent())).toBe(false);
  expect(canMeet(body(), { speaking: 1000, face: 0 })).toBe(false);
});

test("a meeting is in group mode at the group's chance, only for a group; each figure draws its face by weight", () => {
  const random = seeded(3);
  const runs = 20_000;
  let group = 0;
  const faces = new Map<string, number>();
  for (let i = 0; i < runs; i++) {
    const meeting = chooseMeeting({ grouped: true, byHand: true }, random)!;
    if (meeting.group) group++;
    for (const face of meeting.faces) faces.set(face!, (faces.get(face!) ?? 0) + 1);
  }
  expect(group / runs).toBeCloseTo(MEETING.group, 1);
  const total = Object.values(MEETING.faces).reduce((sum, weight) => sum + weight!, 0);
  for (const [face, weight] of Object.entries(MEETING.faces))
    expect((faces.get(face) ?? 0) / (2 * runs), face).toBeCloseTo(weight! / total, 1);
  // Without a saved group: never group mode.
  for (let i = 0; i < 1000; i++)
    expect(chooseMeeting({ grouped: false, byHand: true }, random)!.group).toBe(false);
});

test("a wandering bump leads to a meeting at its chance (a group's in group mode at the group's chance too); one by hand always", () => {
  const random = seeded(11);
  const runs = 20_000;
  let met = 0;
  let group = 0;
  for (let i = 0; i < runs; i++) {
    const meeting = chooseMeeting({ grouped: true, byHand: false }, random);
    if (meeting) met++;
    if (meeting?.group) group++;
  }
  expect(met / runs).toBeCloseTo(MEETING.chance, 1);
  expect(group / runs).toBeCloseTo(MEETING.chance * MEETING.group, 1);
  for (let i = 0; i < 1000; i++) expect(chooseMeeting({ grouped: false, byHand: true }, random)).toBeDefined();
});

test("with no face listed a meeting starts with none", () => {
  const saved = MEETING.faces;
  try {
    MEETING.faces = {};
    const random = seeded(5);
    for (let i = 0; i < 200; i++)
      expect(chooseMeeting({ grouped: false, byHand: true }, random)!.faces).toEqual([undefined, undefined]);
  } finally {
    MEETING.faces = saved;
  }
});

// The meet event (figures/machine.ts): a free activity starts now (a
// meeting's `together`; the event takes any free one).
const floor = areas({ width: 1440, height: 840 }).floor;
const context = { area: floor, random: seeded(7), still: false };
const meet = (state: FigureState, activity: Activity) =>
  update({ body: state, voice: silent() }, { type: "meet", activity }, context).body;

test("the meet event starts a free activity at once, its length from the behaviour table; a walk gets a stroll", () => {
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

test("a sitting figure gets up first: the meet event waits for a short out", () => {
  const sitting = body({ x: 700, y: floor.bottom, activity: "sit", elapsed: 2000, length: 9000 });
  let figure = { body: meet(sitting, "idle"), voice: silent() };
  expect(figure.body.activity).toBe("sit");
  expect(figure.body.pending).toEqual({ type: "meet", activity: "idle" });
  for (let i = 0; i < 20 && figure.body.activity === "sit"; i++)
    figure = update(figure, { type: "tick", dt: 16 }, context);
  expect(figure.body.activity).toBe("idle");
});

test("the meet event starts nothing for a figure that is busy, and never an activity that needs a place", () => {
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

// A meeting (guide step 10d): the scene sends both members the meet event
// with `greet` (two who form no group) or `together` (a group's), and ends
// it with `start`.
test("a meeting's greet or together starts at once and never ends on its own, with or without reduced motion", () => {
  const idle = body({ x: 700, y: floor.bottom, awake: 1000 });
  for (const activity of ["greet", "together"] as Activity[]) {
    const met = meet(idle, activity);
    expect(met.activity).toBe(activity);
    expect(inMeeting(met)).toBe(true);
    // A minute on, it still stands where it was, in either case.
    for (const still of [false, true]) {
      let figure = { body: met, voice: silent() };
      for (let i = 0; i < 60; i++) figure = update(figure, { type: "tick", dt: 1_000 }, { ...context, still });
      expect(figure.body.activity, `${activity}, still: ${still}`).toBe(activity);
      expect(figure.body.x).toBe(700);
    }
  }
  const together = meet(idle, "together");
  // A greeting turns into standing together (the heart's click).
  expect(update({ body: meet(idle, "greet"), voice: silent() }, { type: "meet", activity: "together" }, context).body.activity).toBe("together");
  // The scene ends it: walking away, or standing.
  const away = update({ body: together, voice: silent() }, { type: "start", activity: "walk" }, context).body;
  expect(away.activity).toBe("walk");
  expect(away.to).toBeDefined();
  expect(inMeeting(away)).toBe(false);
});

test("a sitter gets up before its meeting and counts as in it meanwhile; a grab or the scene's start event ends it", () => {
  const sitting = body({ x: 700, y: floor.bottom, activity: "sit", elapsed: 2000, length: 9000 });
  const getting = meet(sitting, "together");
  expect(getting.activity).toBe("sit");
  expect(inMeeting(getting)).toBe(true);
  expect(canMeet(getting, silent())).toBe(false);
  const together = meet(body({ x: 700, y: floor.bottom }), "together");
  // Carried off: no longer in it.
  const grabbed = update({ body: together, voice: silent() }, { type: "grab" }, context).body;
  expect(grabbed.activity).toBe("carried");
  expect(inMeeting(grabbed)).toBe(false);
  // Its partner left: the scene has it stand at once.
  const stood = update({ body: together, voice: silent() }, { type: "start", activity: "idle" }, context).body;
  expect(stood.activity).toBe("idle");
  // Getting up for it: it stands instead.
  const instead = update({ body: getting, voice: silent() }, { type: "start", activity: "idle" }, context).body;
  expect(instead.activity).toBe("idle");
  expect(inMeeting(instead)).toBe(false);
});

test("a member set aside comes back where its group figure stood: appear puts it there at once, inside its area, still in the meeting", () => {
  const together = meet(body({ x: 700, y: floor.bottom }), "together");
  const back = update({ body: together, voice: silent() }, { type: "appear", x: 900, y: floor.bottom }, context).body;
  expect(back).toMatchObject({ x: 900, y: floor.bottom, activity: "together" });
  const beyond = update(
    { body: together, voice: silent() },
    { type: "appear", x: floor.right + 500, y: floor.bottom },
    context,
  ).body;
  expect(beyond.x).toBe(floor.right);
});
