import { expect, test } from "./fixtures";
import { FACE_NAMES } from "../src/avatar/pose";
import { STATES } from "../src/image/states";
import {
  BEHAVIOUR,
  MOTION,
  REACTIONS,
  RULES,
  moreSpecific,
  reactionTo,
  type Activity,
  type Can,
  type Picked,
  type ReactionRow,
  type Situation,
  type Species,
  type UserAction,
} from "../src/figures";

// The reaction table (figures/reactions.ts, BACKSTAGE_BEHAVIOUR.md §2.8c,
// guide step 14): what a figure does back when the user does something to
// it. The rules are tested on rows of their own, so the table can be
// changed by hand without breaking them.

const ACTIVITIES = Object.keys(MOTION.character);
const nothing: Can = { expressions: [], picture: false, motions: false, switch: false, faces: false };
const everything: Can = {
  expressions: ["wink", "pout"],
  picture: false,
  motions: true,
  switch: true,
  faces: true,
};
const react = (
  rows: readonly ReactionRow[],
  action: UserAction,
  situation: Situation,
  can: Can = everything,
  roll = 0,
) => reactionTo(rows, action, situation, can, () => roll);

test("the reaction table names only activities, faces and states that exist", () => {
  for (const [species, rows] of Object.entries(REACTIONS) as [Species, ReactionRow[]][])
    for (const row of rows) {
      if (row.while !== "any") for (const activity of row.while) expect(ACTIVITIES).toContain(activity);
      if (row.clicks !== undefined) {
        expect(row.on).toBe("click");
        expect(row.clicks).toBeGreaterThanOrEqual(1);
      }
      if (row.at !== undefined) expect(row.on).toBe("put");
      for (const reaction of row.does) {
        expect(reaction.weight).toBeGreaterThanOrEqual(0);
        if (reaction.face) expect(FACE_NAMES).toContain(reaction.face);
        if (reaction.activity) {
          // A free activity; one that needs a place only when put down at one of its kind.
          expect(RULES.free).toContain(reaction.activity);
          const at = BEHAVIOUR[species][reaction.activity]?.at;
          if (at) expect(row.at).toBe(at);
        }
        if (Array.isArray(reaction.expression))
          for (const id of reaction.expression) expect(Object.keys(STATES)).toContain(id);
      }
    }
});

/** The click rules before the table: one of four (leaving, gone or carried: the fixed rule). */
const EQUAL: ReactionRow[] = [
  {
    on: "click",
    while: "any",
    does: [
      { weight: 1, line: true },
      { weight: 1, expression: true },
      { weight: 1, motion: true },
      { weight: 1, switch: true },
    ],
  },
];
const kindOf = (picked: Picked) =>
  picked.line ? "line" : picked.expression ? "expression" : picked.motion ? "motion" : "switch";

test("equal weights: each reaction its model can do gets an equal share of the rolls, in the row's order", () => {
  for (const activity of ["exit", "gone", "carried"] as Activity[])
    expect(react(EQUAL, "click", { activity })).toBeUndefined();
  for (const expression of [false, true])
    for (const motion of [false, true])
      for (const change of [false, true]) {
        const can = { ...nothing, expressions: expression ? ["wink"] : [], motions: motion, switch: change };
        const possible = [
          "line",
          ...(expression ? ["expression"] : []),
          ...(motion ? ["motion"] : []),
          ...(change ? ["switch"] : []),
        ];
        for (const roll of [0, 0.2, 0.4, 0.6, 0.8, 0.99])
          expect(kindOf(react(EQUAL, "click", { activity: "sleep" }, can, roll)!)).toBe(
            possible[Math.floor(roll * possible.length)],
          );
      }
});

test("a row with `who` fits only those characters; one without fits everyone", () => {
  const rows: ReactionRow[] = [
    { on: "click", who: ["gintama:katsura"], while: "any", does: [{ weight: 1, face: "smug" }] },
    { on: "click", while: "any", does: [{ weight: 1, face: "happy" }] },
  ];
  const face = (character?: string) => react(rows, "click", { activity: "idle", character })?.face;
  expect(face("gintama:katsura")).toBe("smug");
  expect(face("gintama:takasugi")).toBe("happy");
  expect(face()).toBe("happy");
});

test("the most specific row that fits wins, whatever the order: more clicks, then a place, then an activity, then a character", () => {
  const rows: ReactionRow[] = [
    { on: "click", while: "any", does: [{ weight: 1, face: "happy" }] },
    { on: "click", who: ["gintama:katsura"], while: "any", does: [{ weight: 1, face: "smug" }] },
    { on: "click", while: ["sleep"], does: [{ weight: 1, face: "sleepy" }] },
    { on: "click", who: ["gintama:katsura"], while: ["sleep"], does: [{ weight: 1, face: "touched" }] },
    { on: "click", while: "any", clicks: 3, does: [{ weight: 1, face: "angry" }] },
    { on: "put", while: "any", does: [{ weight: 1, face: "surprised" }] },
    { on: "put", while: "any", at: "table", does: [{ weight: 1, activity: "table" }] },
  ];
  for (const order of [rows, [...rows].reverse()]) {
    const face = (action: UserAction, situation: Situation) => react(order, action, situation)?.face;
    // A named activity beats "any"; a character's own row beats everyone's.
    expect(face("click", { activity: "idle" })).toBe("happy");
    expect(face("click", { activity: "idle", character: "gintama:katsura" })).toBe("smug");
    expect(face("click", { activity: "sleep", character: "gintama:takasugi" })).toBe("sleepy");
    expect(face("click", { activity: "sleep", character: "gintama:katsura" })).toBe("touched");
    // More quick clicks beat everything else: from the third in a row.
    expect(face("click", { activity: "idle", clicks: 2 })).toBe("happy");
    expect(face("click", { activity: "sleep", clicks: 3, character: "gintama:katsura" })).toBe("angry");
    // A place beats anywhere: put down at a free place of the row's kind.
    expect(react(order, "put", { activity: "carried", at: "table" })).toEqual({ activity: "table" });
    expect(face("put", { activity: "carried" })).toBe("surprised");
    expect(face("put", { activity: "carried", at: "bowl" })).toBe("surprised");
    // No row: no reaction.
    expect(react(order, "hover", { activity: "idle" })).toBeUndefined();
  }
});

test("a fixed rule, not a row: leaving, gone or carried, a click gets no reaction (a put-down still does)", () => {
  const rows: ReactionRow[] = [
    { on: "click", while: "any", does: [{ weight: 1, line: true }] },
    { on: "put", while: "any", does: [{ weight: 1, face: "surprised" }] },
  ];
  for (const activity of ["exit", "gone", "carried"] as Activity[])
    expect(react(rows, "click", { activity })).toBeUndefined();
  expect(react(rows, "put", { activity: "carried" })).toEqual({ face: "surprised" });
});

/** Two rows that could fit the same moment with the same rank: nothing would decide between them. */
const tie = (a: ReactionRow, b: ReactionRow) => {
  const overlap = (x: readonly string[], y: readonly string[]) => x.some((item) => y.includes(item));
  return (
    a.on === b.on &&
    moreSpecific(a, b) === 0 &&
    a.at === b.at &&
    (a.while === "any" || b.while === "any" ? true : overlap(a.while, b.while)) &&
    (!a.who || !b.who ? true : overlap(a.who, b.who))
  );
};

test("no two rows of the reaction table tie", () => {
  for (const rows of Object.values(REACTIONS))
    rows.forEach((a, i) =>
      rows.slice(i + 1).forEach((b, k) => {
        const name = (row: ReactionRow, n: number) =>
          `row ${n} (${row.on}${row.who ? ` ${row.who.join("/")}` : ""}, while ${String(row.while)})`;
        expect(tie(a, b), `${name(a, i)} and ${name(b, i + 1 + k)} tie: make one more specific`).toBe(false);
      }),
    );
  // The check itself: two rows for the same moment and rank tie; a character's own does not.
  const any = (who?: string[]): ReactionRow => ({ on: "click", who, while: "any", does: [] });
  expect(tie(any(), any())).toBe(true);
  expect(tie(any(["gintama:katsura"]), any(["gintama:takasugi"]))).toBe(false);
  expect(tie(any(["gintama:katsura"]), any())).toBe(false);
  expect(tie({ ...any(), while: ["sleep"] }, { ...any(), while: ["sleep", "doze"] })).toBe(true);
  expect(tie({ ...any(), while: ["sleep"] }, { ...any(), while: ["doze"] })).toBe(false);
});

test("a part its model cannot do is left out, and a reaction left with nothing is never picked", () => {
  const rows: ReactionRow[] = [
    {
      on: "click",
      while: "any",
      does: [
        { weight: 5, motion: true },
        { weight: 1, face: "surprised", line: true },
      ],
    },
  ];
  // No motions: always the other, without its face on a model that shows none.
  for (const roll of [0, 0.5, 0.99]) expect(react(rows, "click", { activity: "idle" }, nothing, roll)).toEqual({ line: true });
  expect(react(rows, "click", { activity: "idle" }, { ...nothing, faces: true })).toEqual({
    face: "surprised",
    line: true,
  });
  // Both possible: by weight, 5 to 1.
  expect(react(rows, "click", { activity: "idle" }, everything, 0.8)).toEqual({ motion: true });
  expect(react(rows, "click", { activity: "idle" }, everything, 0.9)).toEqual({ face: "surprised", line: true });
  // Nothing it can do, or a weight of 0: no reaction.
  const only: ReactionRow[] = [
    { on: "click", while: "any", does: [{ weight: 1, switch: true }, { weight: 0, line: true }] },
  ];
  expect(react(only, "click", { activity: "idle" }, nothing)).toBeUndefined();
});

test("an expression list keeps a picture to those states, of those its set has; other models show any of theirs", () => {
  const rows: ReactionRow[] = [
    { on: "click", while: "any", does: [{ weight: 1, expression: ["happy", "serious"] }] },
  ];
  const picture = (expressions: string[]): Can => ({ ...nothing, picture: true, expressions });
  const shown = (can: Can) => react(rows, "click", { activity: "idle" }, can)?.expression;
  expect(shown(picture(["happy", "angry", "serious"]))).toEqual(["happy", "serious"]);
  expect(shown(picture(["angry", "serious"]))).toEqual(["serious"]);
  expect(shown(picture(["angry"]))).toBeUndefined();
  expect(shown({ ...nothing, expressions: ["wink"] })).toEqual(["wink"]);
});
