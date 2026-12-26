import { expect, test } from "./fixtures";
import { FACE_NAMES } from "../src/avatar/pose";
import { STATES } from "../src/image/states";
import {
  BEHAVIOUR,
  MOTION,
  REACTIONS,
  RULES,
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

/** The click rules before the table: nothing while leaving, gone or carried; otherwise one of four. */
const EQUAL: ReactionRow[] = [
  { on: "click", while: ["exit", "gone", "carried"], does: [] },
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

test("rows are read top to bottom: the first that fits what the user did and what the figure is doing decides", () => {
  const rows: ReactionRow[] = [
    { on: "click", while: ["sleep"], does: [{ weight: 1, face: "sleepy" }] },
    { on: "click", while: "any", clicks: 3, does: [{ weight: 1, face: "angry" }] },
    { on: "click", while: "any", does: [{ weight: 1, face: "happy" }] },
    { on: "put", while: "any", at: "table", does: [{ weight: 1, activity: "table" }] },
    { on: "put", while: "any", does: [{ weight: 1, face: "surprised" }] },
  ];
  const face = (action: UserAction, situation: Situation) => react(rows, action, situation)?.face;
  expect(face("click", { activity: "sleep", clicks: 5 })).toBe("sleepy");
  // Quick clicks: from the third in a row.
  expect(face("click", { activity: "idle" })).toBe("happy");
  expect(face("click", { activity: "idle", clicks: 2 })).toBe("happy");
  expect(face("click", { activity: "idle", clicks: 3 })).toBe("angry");
  expect(face("click", { activity: "walk", clicks: 7 })).toBe("angry");
  // Put down at a free place of the row's kind, or anywhere else.
  expect(react(rows, "put", { activity: "carried", at: "table" })).toEqual({ activity: "table" });
  expect(face("put", { activity: "carried" })).toBe("surprised");
  expect(face("put", { activity: "carried", at: "bowl" })).toBe("surprised");
  // No row: no reaction.
  expect(react(rows, "hover", { activity: "idle" })).toBeUndefined();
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
