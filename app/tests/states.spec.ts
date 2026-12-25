import { expect, test } from "./fixtures";
import { PLACES, SETS, STATES, setOf, stateIn, statesIn, type SetName, type StateId } from "../src/avatar/states";

// The picture's expressions (avatar/states.ts): the designed list and the
// complete sets that pick from it. Which states a set has is edited by hand,
// so these tests check rules, not the lists themselves.

const designed = Object.keys(STATES) as StateId[];
const sets = Object.keys(SETS) as SetName[];

test("the designed list: 14 states, no neutral, each with a label, an icon and a motion", () => {
  expect(designed).toHaveLength(14);
  expect(designed).not.toContain("neutral");
  for (const [id, state] of Object.entries(STATES)) {
    expect(id).toMatch(/^[a-z]+$/);
    expect(state.label).not.toBe("");
    expect(state.icon).not.toBe("");
    expect(state.motion).not.toBe("");
  }
});

test("every set holds only designed states, each keeping its label and icon", () => {
  expect(sets).toEqual(["usercustomed", "katsura", "takasugi"]);
  for (const set of sets) {
    expect(statesIn(set).length).toBeGreaterThan(0);
    for (const [id, state] of statesIn(set)) {
      expect(designed).toContain(id);
      expect(state.label).toBe(STATES[id].label);
      expect(state.icon).toBe(STATES[id].icon);
    }
  }
});

test("takasugi: no 害怕; his own 开心 and 感动; his heart is placed", () => {
  expect(stateIn("takasugi", "afraid")).toBeUndefined();
  expect(stateIn("takasugi", "happy")).toEqual({ ...STATES.happy, effect: "ripple" });
  expect(stateIn("takasugi", "touched")).toEqual({
    ...STATES.touched,
    motion: "breath",
    effect: "heartRipple",
  });
  expect(PLACES.takasugi).toEqual({ heart: { x: 0.5, y: 0.55 } });
  expect(PLACES.usercustomed).toBeUndefined();
});

test("which set: 桂 katsura, 高杉 takasugi, everyone else usercustomed", () => {
  expect(setOf("gintama:katsura")).toBe("katsura");
  expect(setOf("gintama:takasugi")).toBe("takasugi");
  expect(setOf("ch_6f1e2a")).toBe("usercustomed");
  expect(setOf(undefined)).toBe("usercustomed");
  expect(setOf("constructor")).toBe("usercustomed");
});

test("a lookup finds a set's own states and nothing else", () => {
  for (const set of sets) {
    const [id, state] = statesIn(set)[0]!;
    expect(stateIn(set, id)).toBe(state);
  }
  expect(stateIn("usercustomed", "neutral")).toBeUndefined();
  expect(stateIn("usercustomed", "toString")).toBeUndefined();
  expect(stateIn("katsura", "__proto__")).toBeUndefined();
});
