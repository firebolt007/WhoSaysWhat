// What a figure does back when the user does something to it
// (doc/BACKSTAGE_BEHAVIOUR.md §2.8c, the reaction table; guide step 14).
// Pure. Of the rows that fit what the user did and what the figure is
// doing, the most specific decides (`moreSpecific`), whatever their order;
// then one of its reactions is picked by weight, among those the figure's
// model can do. A figure leaving, gone or carried never reacts to a click
// (`NO_REACTION`, a fixed rule, not a row).
//
// Set by hand; keep the rows the same as the doc's table. Read on every
// click by the figure's rules (./machine.ts `update`), with what its model
// can do (`Can`, from the scene).

import type { FaceName } from "../avatar/pose";
import type { StateId } from "../image/states";
import type { Activity, Flourish, Species } from "./machine";

/** What the user does to a figure. */
export type UserAction =
  /** A click on its body, or Enter while it has keyboard focus. */
  | "click"
  /** A drag picks it up. */
  | "grab"
  /** The drag puts it down (not on the lantern, not cancelled). */
  | "put"
  /** The pointer or keyboard focus comes onto it. */
  | "hover";

/** One thing a figure may do back: all its parts together. */
export interface Reaction {
  /** How likely, against the other reactions of its row (need not add up to 100). */
  weight: number;
  /**
   * A passing face word (§2.8 "Faces"), with its symbol and background
   * (§2.9), on every model that shows faces.
   */
  face?: FaceName;
  /**
   * Starts this activity at once; a sitting figure gets up first. A free
   * activity; one that needs a place only in a `put` row with that `at`.
   */
  activity?: Activity;
  /** Plays this flourish over what it is doing. */
  flourish?: Flourish;
  /** Says one of its off-stage lines (「……」 when it has none). */
  line?: true;
  /**
   * Shows one of its model's own expressions for a while. With a list, a
   * picture shows only these states, of those its set has; other models
   * show any of theirs.
   */
  expression?: true | readonly StateId[];
  /** Plays one of its model's own motions. */
  motion?: true;
  /** Changes to its next model (as the switch button does; within the heavy-model budget). */
  switch?: true;
}

/** One row of the reaction table: when it fits, and what may follow. */
export interface ReactionRow {
  /** What the user did. */
  on: UserAction;
  /**
   * The character(s) this row applies to, by ID (`gintama:katsura`). Plain
   * strings, as in ./styles.ts: the table only compares them.
   */
  who?: readonly string[];
  /** While the figure is doing one of these; "any": whatever it is doing. */
  while: readonly Activity[] | "any";
  /** Clicks only: from this many quick clicks in a row (`REPEAT.within` apart). */
  clicks?: number;
  /** `put` only: put down at a free place of this kind (./room.ts `places`). */
  at?: string;
  /** One of these, by weight, among those its model can do; none listed: no reaction. */
  does: readonly Reaction[];
}

/** Quick clicks are in a row while each comes this soon after the last (ms). */
export const REPEAT = { within: 1000 };

/**
 * A fixed rule, not a row: a click or hover gets no reaction while the
 * figure is leaving, gone or carried (a drag never counts as a click).
 */
export const NO_REACTION: readonly Activity[] = ["exit", "gone", "carried"];

/**
 * The reaction table (BACKSTAGE_BEHAVIOUR.md §2.8c), per species. The most
 * specific row that fits decides (`moreSpecific`), so the rows may come in
 * any order; two rows that would tie fail a test.
 */
export const REACTIONS: Record<Species, readonly ReactionRow[]> = {
  character: [
    // Asleep: a click wakes it up, surprised (decided 2026-12-26).
    { on: "click", while: ["sleep"], does: [{ weight: 1, activity: "idle", face: "surprised" }] },
    { on: "click", while: "any", clicks: 4, does: [{ weight: 1,  face: "surprised" }] },
    // Put down at the table: it stays and sits there (a place beats anywhere).
    { on: "put", while: "any", at: "table", does: [{ weight: 1, activity: "table" }] },
    { on: "grab", while: "any", does: [{ weight: 1, face: "surprised" }] },
    // Whatever it is doing: 桂's and 高杉's own rows, and everyone's; one of
    // these by weight, among those its model can do.
    { on: "put", who: ["gintama:katsura"], 
      while: "any", 
      does: [{ weight: 0.2, face: "neutral" },
             { weight: 0.5, face: "touched" },
             { weight: 0.5, face: "smug" }] },
    { on: "grab", who: ["gintama:katsura"], 
      while: "any", 
      does: [{ weight: 0.5, face: "surprised" },
             { weight: 0.5, face: "smug" }] },
    { on: "grab", who: ["gintama:takasugi"], 
      while: "any", 
      does: [{ weight: 0.3, face: "surprised" },
             { weight: 0.7, face: "speechless" }] },
    {
      on: "click",
      who: ["gintama:katsura"],
      while: "any",
      does: [
        { weight: 1, line: true },
        { weight: 1, line: true, flourish:"hop" },
        { weight: 0.7, face: "happy" },
        { weight: 0.2, face: "surprised" },
        { weight: 0.3, face: "smug" },
        { weight: 0.2, motion: true }
      ],
    },
    {
      on: "click",
      who: ["gintama:takasugi"],
      clicks: 4,
      while: "any",
      does: [
        { weight: 0.7, face: "serious" },
        { weight: 0.1, face: "angry" },
        { weight: 0.3, face: "surprised" },
      ],
    },
    {
      on: "click",
      who: ["gintama:takasugi"],
      while: "any",
      does: [
        { weight: 1, line: true },
        { weight: 0.8, line: true, flourish:"hop" },
        { weight: 0.1, face: "happy" },
        { weight: 0.1, face: "serious" },
        { weight: 0.2, motion: true }
      ],
    },
    {
      on: "click",
      while: "any",
      does: [
        { weight: 1, line: true, flourish:"hop" },
        { weight: 0.3, face: "happy" },
        { weight: 0.2, face: "surprised" },
        { weight: 0.2, motion: true }
      ],
    },
    // Grab and put rows take effect with guide step 14d; hover with 14e.
  ],
  // The cat's rows come with the cat (guide step 12).
  cat: [],
};

/** What the figure's model can do now (the scene knows it). */
export interface Can {
  /** Its own expressions' ids (a picture's: its set's states). */
  expressions: readonly string[];
  /** It is a picture: an `expression` list keeps it to those states. */
  picture: boolean;
  /** It has motions of its own. */
  motions: boolean;
  /** It can change to another model now. */
  switch: boolean;
  /**
   * A face word shows on it. On the backstage every model does: the scene
   * draws the face's symbol and background beside any model (§2.9).
   */
  faces: boolean;
}

/** What the rows are matched against: the figure, when the user acts. */
export interface Situation {
  /** What it is doing. */
  activity: Activity;
  /** Its character's ID, for a row's `who`. */
  character?: string;
  /** A click: how many quick clicks in a row, this one included (1 when left out). */
  clicks?: number;
  /** Put down: the kind of the free place it was put down at, if any. */
  at?: string;
}

/** The reaction picked, with only the parts its model can do. */
export type Picked = Omit<Reaction, "weight" | "expression"> & {
  /** The expressions to show one of (a picture's kept to the row's list). */
  expression?: readonly string[];
};

/**
 * How specific a row is, compared in this order (the first difference
 * decides): more quick clicks; at a place; named activities over "any"; a
 * character's own over everyone's. The situation first, then the character.
 */
function rankOf(row: ReactionRow): readonly number[] {
  return [row.clicks ?? 1, row.at ? 1 : 0, row.while === "any" ? 0 : 1, row.who ? 1 : 0];
}
/** Above 0: `a` is more specific than `b`; below 0: less; 0: they rank the same. */
export function moreSpecific(a: ReactionRow, b: ReactionRow): number {
  const ra = rankOf(a);
  const rb = rankOf(b);
  for (let i = 0; i < ra.length; i++) if (ra[i] !== rb[i]) return ra[i]! - rb[i]!;
  return 0;
}

/**
 * What a figure does back: the most specific row that fits, then one of its
 * reactions by weight, among those its model can do. A part the model
 * cannot do is left out, and a reaction left with nothing is never picked.
 * Undefined: no reaction (none fits, or the fixed rule `NO_REACTION`).
 */
export function reactionTo(
  rows: readonly ReactionRow[],
  action: UserAction,
  situation: Situation,
  can: Can,
  random: () => number,
): Picked | undefined {
  if ((action === "click" || action === "hover") && NO_REACTION.includes(situation.activity))
    return undefined;
  let row: ReactionRow | undefined;
  for (const candidate of rows)
    if (fits(candidate, action, situation) && (!row || moreSpecific(candidate, row) > 0))
      row = candidate;
  if (!row) return undefined;
  const options: [number, Picked][] = [];
  for (const reaction of row.does) {
    const picked = reaction.weight > 0 ? doable(reaction, can) : undefined;
    if (picked) options.push([reaction.weight, picked]);
  }
  let roll = random() * options.reduce((sum, [weight]) => sum + weight, 0);
  for (const [weight, picked] of options) if ((roll -= weight) < 0) return picked;
  return options.at(-1)?.[1];
}

/** Whether a row fits what the user did and what the figure is doing. */
function fits(row: ReactionRow, action: UserAction, situation: Situation): boolean {
  return (
    row.on === action &&
    (row.who === undefined ||
      (situation.character !== undefined && row.who.includes(situation.character))) &&
    (row.while === "any" || row.while.includes(situation.activity)) &&
    (situation.clicks ?? 1) >= (row.clicks ?? 1) &&
    (row.at === undefined || row.at === situation.at)
  );
}

/** A reaction's parts that its model can do; undefined when none is left. */
function doable(reaction: Reaction, can: Can): Picked | undefined {
  const picked: Picked = {};
  if (reaction.face && can.faces) picked.face = reaction.face;
  if (reaction.activity) picked.activity = reaction.activity;
  if (reaction.flourish) picked.flourish = reaction.flourish;
  if (reaction.line) picked.line = true;
  if (reaction.motion && can.motions) picked.motion = true;
  if (reaction.switch && can.switch) picked.switch = true;
  const list = reaction.expression;
  if (list) {
    const ids =
      list === true || !can.picture
        ? can.expressions
        : can.expressions.filter((id) => list.includes(id as StateId));
    if (ids.length) picked.expression = ids;
  }
  return Object.keys(picked).length ? picked : undefined;
}
