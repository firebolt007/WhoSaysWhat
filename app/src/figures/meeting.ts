// Meetings (doc/BACKSTAGE_BEHAVIOUR.md §2.11; guide steps 10b, 10d): when
// two figures bump into each other, they meet: for a while both stand
// `together`, each with a face, then one walks away. This table holds the
// numbers. Pure. The scene (home/scene.ts `meet`) notices the bump with
// `bumps`, keeps the meeting (it sees both figures) and tells each figure
// its part, so `update` still sees one figure only.

import type { FaceName } from "../avatar/pose";
import { BEHAVIOUR, isNap } from "./behaviour";
import { RULES, isMeeting, type FigureState, type Voice } from "./machine";

/** The meeting table (BACKSTAGE_BEHAVIOUR.md §2.11). */
export interface MeetingTable {
  /**
   * Feet this close count as a bump: across, a share of the shared figure
   * width; in depth, a share of the floor's depth.
   */
  reach: { across: number; deep: number };
  /**
   * The same two figures can bump again by chance only after this long
   * (ms); by hand, at any time.
   */
  cooldown: number;
  /** A bump while wandering leads to a meeting at this chance; one by hand always does. */
  chance: number;
  /** How long a meeting lasts (ms): two who form no group; a group, in either mode. */
  lasts: { ungrouped: number; grouped: number };
  /** When the two form a saved group: the chance of group mode (the pink ♡ bubble). */
  group: number;
  /** The face each figure shows as the meeting starts, by weight; each draws its own. */
  faces: Partial<Record<FaceName, number>>;
}

export const MEETING: MeetingTable = {
  reach: { across: 0.5, deep: 0.06 },
  cooldown: 60_000,
  chance: 0.3,
  lasts: { ungrouped: 5_000, grouped: 15_000 },
  group: 0.5,
  // To set by hand: which faces a meeting may start with.
  faces: { surprised: 65, happy: 30, touched: 5 },
};

/**
 * A meeting as it starts: in group mode or not (only a group's can be),
 * and the face each figure shows, in the pair's order (none when the
 * table lists no face).
 */
export interface Meeting {
  group: boolean;
  faces: readonly [FaceName | undefined, FaceName | undefined];
}

/**
 * Whether a figure can bump into another: going about its own life and
 * awake (not napping, carried, pinned, making room, arriving or leaving),
 * not in a meeting (`greet`, `together`), not at a place or on its way to
 * one, and not speaking (the two bubbles would meet).
 */
export function canMeet(state: FigureState, voice: Voice): boolean {
  return (
    RULES.free.includes(state.activity) &&
    !isNap(state.activity) &&
    !isMeeting(state.activity) &&
    !BEHAVIOUR.character[state.activity]?.at &&
    !state.pinned &&
    !state.clearing &&
    !state.pending &&
    // On its way to its place it keeps going (and keeps the place).
    !state.focus &&
    !state.place &&
    voice.speaking <= 0
  );
}

/**
 * Whether a figure is in a meeting: `greet` or `together`, or about to be
 * (a sitter getting up first).
 */
export function inMeeting(state: FigureState): boolean {
  return (
    isMeeting(state.activity) ||
    (state.pending?.type === "meet" && isMeeting(state.pending.activity))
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
  /** Carried: its touches are not remembered meanwhile. */
  handled?: boolean;
  /**
   * Just put down by the user, next to another or not: a touch it starts
   * now is meant, so it bumps at once, even under the pointer and within
   * the cooldown (BACKSTAGE_BEHAVIOUR §2.11, guide step 10d).
   */
  byHand?: boolean;
  /**
   * Under the pointer or keyboard focus: a touch it already had stays (so
   * hovering over a figure beside another starts nothing), but a new one
   * waits until it is let be.
   */
  held?: boolean;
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
      // Carried: not touching yet, as far as bumps go.
      if (a.handled || b.handled) continue;
      const pair = pairOf(a.id, b.id);
      const byHand = !!(a.byHand || b.byHand);
      // Under the pointer: a touch from before stays; a new one waits. Not
      // for one just put down beside the other: the user meant it.
      if (!byHand && (a.held || b.held)) {
        if (memory.touching.has(pair)) touchingNow.add(pair);
        continue;
      }
      touchingNow.add(pair);
      // Still touching from before, or met a moment ago (by hand, at any time).
      if (memory.touching.has(pair) || (!byHand && met.has(pair))) continue;
      if (!memory.seen.has(a.id) || !memory.seen.has(b.id)) continue;
      if (!a.free || !b.free || busy.has(a.id) || busy.has(b.id)) continue;
      met.set(pair, now);
      busy.add(a.id).add(b.id);
      pairs.push([a.id, b.id]);
    }
  const seen = new Set(meeters.map((meeter) => meeter.id));
  return { pairs, memory: { seen, touching: touchingNow, met } };
}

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
 * Whether a bump leads to a meeting, and how it starts (`MEETING`): by hand
 * always, while wandering at `chance` (otherwise none: the two pass by);
 * group mode at the group's chance when the two form a saved group
 * (`grouped`); a face for each, by weight (none when the table lists none).
 */
export function chooseMeeting(
  { grouped, byHand }: { grouped: boolean; byHand: boolean },
  random: () => number,
): Meeting | undefined {
  if (!byHand && random() >= MEETING.chance) return undefined;
  return {
    group: grouped && random() < MEETING.group,
    faces: [pick(MEETING.faces, random), pick(MEETING.faces, random)],
  };
}
