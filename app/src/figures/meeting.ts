// Meetings by chance (doc/BACKSTAGE_BEHAVIOUR.md §2.11): when two figures
// bump into each other, this table says what happens. Pure. The scene
// (home/scene.ts `meet`) notices the bump with `bumps` and tells each
// figure its part, so `update` still sees one figure only (guide step 10b).

import type { FaceName } from "../avatar/pose";
import { BEHAVIOUR, isNap } from "./behaviour";
import { RULES, type Activity, type FigureState, type Voice } from "./machine";

/** The meeting table (BACKSTAGE_BEHAVIOUR.md §2.11). */
export interface MeetingTable {
  /**
   * Feet this close count as a bump: across, a share of the shared figure
   * width; in depth, a share of the floor's depth.
   */
  reach: { across: number; deep: number };
  /** The same two figures can bump again only after this long (ms). */
  cooldown: number;
  /** When the two form a saved group: the chance of the group's encounter. */
  group: number;
  /** Otherwise one of these, by weight (they need not add up to 100). */
  outcomes: Record<"face" | "activity", number>;
  /** The faces a bump may show, by weight; each figure draws its own. */
  faces: Partial<Record<FaceName, number>>;
  /**
   * The activities a bump may start, by weight; each figure draws its own.
   * Free activities only (`RULES.free`), none that needs a place.
   */
  activities: Partial<Record<Activity, number>>;
}

export const MEETING: MeetingTable = {
  reach: { across: 0.5, deep: 0.06 },
  cooldown: 60_000,
  group: 0.5,
  outcomes: { face: 40, activity: 30 },
  // To set by hand: which faces and activities a bump may lead to.
  faces: { surprised: 65, happy: 30, touched: 5 },
  activities: { idle: 90, spring: 10 },
};

/** What a bump leads to; the two parts are in the pair's order. */
export type Meeting =
  /** The group's encounter (CHARACTER_PAGE_V2 "Character groups"). */
  | { kind: "group" }
  /** Each figure shows a passing face. */
  | { kind: "face"; faces: readonly [FaceName, FaceName] }
  /** One of them says one of its off-stage lines, as on a click. */
  // | { kind: "line"; speaker: 0 | 1 }
  /** Each figure starts an activity. */
  | { kind: "activity"; activities: readonly [Activity, Activity] };

/**
 * Whether a figure can bump into another: going about its own life and
 * awake (not napping, carried, pinned, making room, arriving or leaving),
 * not in its group's encounter (`together`), not at a place or on its way
 * to one, and not speaking (the two bubbles would meet).
 */
export function canMeet(state: FigureState, voice: Voice): boolean {
  return (
    RULES.free.includes(state.activity) &&
    !isNap(state.activity) &&
    state.activity !== "together" &&
    !BEHAVIOUR.character[state.activity]?.at &&
    !state.pinned &&
    !state.clearing &&
    !state.pending &&
    // On its way to its place it keeps going (and keeps the place).
    !state.place &&
    voice.speaking <= 0
  );
}

/**
 * Whether a figure is in its group's encounter (guide step 10c):
 * `together`, or about to be (a sitter getting up first).
 */
export function inEncounter(state: FigureState): boolean {
  return (
    state.activity === "together" ||
    (state.pending?.type === "meet" && state.pending.activity === "together")
  );
}

/** Where a figure's feet are. */
export interface Feet {
  x: number;
  y: number;
}
/** What a bump's reach is measured by: the shared figure width and the floor's depth (px). */
export interface Reach {
  width: number;
  depth: number;
}

/** Whether two figures' feet are close enough to bump (`MEETING.reach`). */
export function touching(a: Feet, b: Feet, reach: Reach): boolean {
  return (
    Math.abs(a.x - b.x) < MEETING.reach.across * reach.width &&
    Math.abs(a.y - b.y) < MEETING.reach.deep * reach.depth
  );
}

/** A figure the scene checks for bumps. */
export interface Meeter extends Feet {
  id: string;
  /** It can bump now: `canMeet`, and it stands on the floor. */
  free: boolean;
  /**
   * In the user's hands: carried, or just put down and still under the
   * pointer. Its touches are not remembered meanwhile, so one it is put
   * down beside starts once the user lets it be.
   */
  handled?: boolean;
}
/** What `bumps` remembers from one frame to the next. */
export interface MeetingMemory {
  /** The figures checked in the last frame. */
  seen: ReadonlySet<string>;
  /** The pairs touching in the last frame. */
  touching: ReadonlySet<string>;
  /** When each pair last bumped (ms), while its cooldown lasts. */
  met: ReadonlyMap<string, number>;
}
export const NO_MEETINGS: MeetingMemory = {
  seen: new Set(),
  touching: new Set(),
  met: new Map(),
};

const pairOf = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/**
 * The pairs that bump this frame: touching now but not in the last frame,
 * both free, past their cooldown; a figure bumps into one other at most.
 * A figure checked for the first time (it has just appeared, or the page
 * has just opened) bumps into nobody it already touches. A figure in the
 * user's hands touches nobody yet: put down beside another, it bumps into
 * it once the user lets it be. Also what to remember for the next frame.
 */
export function bumps(
  meeters: readonly Meeter[],
  reach: Reach,
  memory: MeetingMemory,
  now: number,
): { pairs: [string, string][]; memory: MeetingMemory } {
  const touchingNow = new Set<string>();
  const met = new Map<string, number>();
  for (const [pair, at] of memory.met)
    if (now - at < MEETING.cooldown) met.set(pair, at);
  const busy = new Set<string>();
  const pairs: [string, string][] = [];
  for (let i = 0; i < meeters.length; i++)
    for (let j = i + 1; j < meeters.length; j++) {
      const a = meeters[i]!;
      const b = meeters[j]!;
      if (!touching(a, b, reach)) continue;
      // In the user's hands: not touching yet, as far as bumps go.
      if (a.handled || b.handled) continue;
      const pair = pairOf(a.id, b.id);
      touchingNow.add(pair);
      // Still touching from before, or met a moment ago: not a new bump.
      if (memory.touching.has(pair) || met.has(pair)) continue;
      if (!memory.seen.has(a.id) || !memory.seen.has(b.id)) continue;
      if (!a.free || !b.free || busy.has(a.id) || busy.has(b.id)) continue;
      met.set(pair, now);
      busy.add(a.id).add(b.id);
      pairs.push([a.id, b.id]);
    }
  const seen = new Set(meeters.map((meeter) => meeter.id));
  return { pairs, memory: { seen, touching: touchingNow, met } };
}

const anyWeight = (weights: Partial<Record<string, number>>) =>
  Object.values(weights).some((weight) => (weight ?? 0) > 0);

/** A pick by weight; undefined when no weight is above 0. */
function pick<K extends string>(
  weights: Partial<Record<K, number>>,
  random: () => number,
): K | undefined {
  const options = (Object.entries(weights) as [K, number][]).filter(
    ([, weight]) => weight > 0,
  );
  let roll = random() * options.reduce((sum, [, weight]) => sum + weight, 0);
  for (const [key, weight] of options) if ((roll -= weight) < 0) return key;
  return options.at(-1)?.[0];
}

/**
 * What a bump leads to (`MEETING`): the group's encounter at its chance
 * when the two form a saved group (`grouped`); otherwise a face or an
 * activity, by weight. A face or an activity with nothing listed to pick
 * is left out; with neither, nothing happens.
 */
export function chooseMeeting(
  grouped: boolean,
  random: () => number,
): Meeting | undefined {
  if (grouped && random() < MEETING.group) return { kind: "group" };
  const outcomes = {
    ...MEETING.outcomes,
    ...(!anyWeight(MEETING.faces) && { face: 0 }),
    ...(!anyWeight(MEETING.activities) && { activity: 0 }),
  };
  const kind = pick(outcomes, random);
  if (kind === "face")
    return {
      kind,
      faces: [pick(MEETING.faces, random)!, pick(MEETING.faces, random)!],
    };
  if (kind === "activity")
    return {
      kind,
      activities: [
        pick(MEETING.activities, random)!,
        pick(MEETING.activities, random)!,
      ],
    };
  return undefined;
}
