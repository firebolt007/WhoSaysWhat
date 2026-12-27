// What a figure does next on its own (doc/BACKSTAGE_BEHAVIOUR.md §2.8b,
// the behaviour table): one row per free activity, per species. When an
// activity ends, `choose` picks the next one from its row's `next`, by
// weight, leaving out what a guard or a missing place rules out. Pure.
// Times in milliseconds; a walk's distance is a share of its area's width.
// Directed activities (enter, exit, stay, carried, gone) start from events
// in ./machine.ts, never from this table; so does `together` (a
// meeting's), which the scene starts and ends: it has no row.

import type { Activity, FigureState, Flourish, Species } from "./machine";
import { SPRING } from "./motion";

/** One row of the behaviour table. */
export interface Row {
  /** How long it lasts: shortest and longest. A walk ends on arrival instead. */
  lasts?: readonly [number, number];
  /** How far a walk goes: a share of its area's width, shortest and longest. */
  distance?: readonly [number, number];
  /** What may follow it, by weight (the weights need not add up to 100). */
  next: Partial<Record<Activity, number>>;
  /** It may only be chosen while this holds. */
  guard?: (state: FigureState) => boolean;
  /** Only at a free place of this kind (./room.ts `places`); it walks there first. */
  at?: string;
  /** The flourishes it allows, each at a rate per second. */
  flourishes?: Partial<Record<Flourish, number>>;
}

/** Naps (doze, sleep) only after this long awake. */
export const NAP_AFTER = 90_000;
const NAPS: readonly Activity[] = ["doze", "sleep"];
export const isNap = (activity: Activity): boolean => NAPS.includes(activity);
const awakeLongEnough = (state: FigureState) => (state.awake ?? 0) >= NAP_AFTER;

/** Ordinary models walk. Only pictures on a base have a rebound. */
export interface Movement {
  canWalk?: boolean;
  canSpring?: boolean;
}

export const BOUNCE_DURATION = 1800;

export const BEHAVIOUR: Record<Species, Partial<Record<Activity, Row>>> = {
  character: {
    idle: {
      lasts: [4000, 13000],
      next: { walk: 55, sit: 22, idle: 12, doze: 8, fill: 8, table: 8, sleep: 3, bounce: 8, spring: 3 },
      flourishes: { hop: 1 / 50 },
    },
    walk: {
      distance: [0.08, 0.3],
      next: { idle: 55, sit: 30, walk: 15 },
      flourishes: { hop: 1 / 120 },
    },
    // At the bowl (guide step 11): never chosen before there is one.
    fill: { lasts: [5000, 10000], next: { walk: 1 }, at: "bowl" },
    // At the table's long side (guide step 10), when a place there is free.
    table: { lasts: [15000, 30000], next: { idle: 50, walk: 30, doze: 20 }, at: "table" },
    sit: { lasts: [8000, 16000], next: { idle: 35, walk: 35, doze: 18 } },
    doze: {
      lasts: [6000, 12000],
      next: { idle: 55, sit: 30, sleep: 15 },
      guard: awakeLongEnough,
    },
    sleep: {
      lasts: [20000, 40000],
      next: { idle: 60, sit: 40 },
      guard: awakeLongEnough,
    },
    // The picture continues to settle after its base has landed.
    bounce: { lasts: [BOUNCE_DURATION, BOUNCE_DURATION], next: { idle: 1 } },
    // A fixed animation: it lasts as long as its outer recipe (./motion.ts).
    spring: { lasts: [SPRING.length, SPRING.length], next: { idle: 80, doze: 20 } },
  },
  cat: {}, // guide step 12
};

const NO_PLACES: ReadonlySet<string> = new Set();

/**
 * What follows the activity `state` is in: its row's `next`, by weight,
 * without what a guard rules out or what needs a place nobody offers.
 * `idle` when nothing is left (and after a directed activity).
 */
export function choose(
  species: Species,
  state: FigureState,
  random: () => number,
  offered: ReadonlySet<string> = NO_PLACES,
  movement: Movement = {},
): Activity {
  const table = BEHAVIOUR[species];
  const options = Object.entries(table[state.activity]?.next ?? {}).filter(
    ([activity, weight]) => {
      const row = table[activity as Activity];
      return (
        !!row &&
        weight! > 0 &&
        (activity !== "bounce" || movement.canSpring) &&
        (movement.canWalk !== false || (activity !== "walk" && !row.at)) &&
        (!row.at || offered.has(row.at)) &&
        (row.guard?.(state) ?? true)
      );
    },
  ) as [Activity, number][];
  if (!options.length) return "idle";
  let roll = random() * options.reduce((sum, [, weight]) => sum + weight, 0);
  for (const [activity, weight] of options) if ((roll -= weight) < 0) return activity;
  return options.at(-1)![0];
}

/** How often an activity starts a flourish, per second; 0 when it allows none. */
export function flourishRate(species: Species, activity: Activity, kind: Flourish): number {
  return BEHAVIOUR[species][activity]?.flourishes?.[kind] ?? 0;
}

/** A small seeded generator, so the long-run shares come out the same every time. */
function seeded(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const sharesCache = new Map<string, Partial<Record<Activity, number>>>();

/**
 * How a figure's time divides between activities in the long run: a
 * seeded run through the table, guards included, places not offered yet.
 * `walk`: how long a stroll takes, shortest and longest, in this area.
 */
export function longRunShares(
  species: Species,
  walk: readonly [number, number],
  movement: Movement = {},
): Partial<Record<Activity, number>> {
  const key = `${species}:${movement.canWalk !== false}:${!!movement.canSpring}:${Math.round(walk[0])}:${Math.round(walk[1])}`;
  const cached = sharesCache.get(key);
  if (cached) return cached;
  const random = seeded(9);
  const time: Partial<Record<Activity, number>> = {};
  let state = { activity: "idle", awake: 0 } as FigureState;
  let total = 0;
  for (let i = 0; i < 20_000; i++) {
    const row = BEHAVIOUR[species][state.activity];
    const [low, high] = row?.lasts ?? walk;
    const length = low + random() * (high - low);
    time[state.activity] = (time[state.activity] ?? 0) + length;
    total += length;
    const awake = isNap(state.activity) ? state.awake! : state.awake! + length;
    const next = choose(species, { ...state, awake }, random, NO_PLACES, movement);
    state = {
      ...state,
      activity: next,
      awake: isNap(state.activity) && !isNap(next) ? 0 : awake,
    };
  }
  const shares: Partial<Record<Activity, number>> = {};
  for (const [activity, spent] of Object.entries(time))
    shares[activity as Activity] = spent! / total;
  sharesCache.set(key, shares);
  return shares;
}
