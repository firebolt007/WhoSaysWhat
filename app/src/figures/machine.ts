// What each backstage figure does: the state machine. Pure; see ./index.ts.
//
// Each figure is a state machine with two layers side by side: the body
// (its activity, and a flourish played over it) and the voice and face (a
// line being said, a passing expression). Everything that happens to a figure is
// an event passed to `update`: time passing, a click, the card opening or
// closing, being sent away or called back, a resize, a bump into another
// figure (./meeting.ts; the scene notices it). `update` returns the
// next state and the effects for the scene to carry out (react, hush, reset
// the face, remove). The rules live in `RULES` and in `update` only; what a
// click leads to is the reaction table (./reactions.ts); how each activity
// looks is in ./motion.ts.

import {
  BEHAVIOUR,
  NAP_AFTER,
  choose,
  flourishRate,
  isNap,
  longRunShares,
} from "./behaviour";
import type { FaceName } from "../avatar/pose";
import { FLOURISH_MOTION, MOTION } from "./motion";
import { REACTIONS, REPEAT, reactionTo, type Can, type Picked, type ReactionRow } from "./reactions";
import { isPortrait, placeNear, type Area, type Place, type Stage } from "./room";
import { FIGURE_SIZE, sharedWidth } from "./size";

/**
 * A kind of figure with its own tables (doc/BACKSTAGE_BEHAVIOUR.md §2.8):
 * the characters, and the room's cat (guide step 12).
 */
export type Species = "character" | "cat";

/**
 * What the body is doing (BACKSTAGE_BEHAVIOUR.md §2.8). Free, chosen by the
 * behaviour table (./behaviour.ts): "idle", "walk", "sit", "sleep" (lying
 * down), "doze" (sitting, nodding), "spring" (bouncing like a spring); at a
 * place only (./room.ts `places`): "table" (the table's long side, guide
 * step 10), "fill" (the bowl, guide step 11; never chosen before there is
 * one).
 * Directed: "enter" and "exit", appearing and disappearing in a puff where
 * it stands (design §2.2); "stay", pinned beside the open card; "carried",
 * held by the pointer (a drag) until it is put down; "greet" and
 * "together", a meeting's (guide step 10d): two who form no group greet, a
 * group's members stand together, each beside the other; free like those
 * of the table (a grab or a click's activity ends them), started by the
 * scene's `meet` event and ended by its `start`, never on their own (the
 * meeting activities, `MEETING_ACTIVITIES`). End: "gone".
 * "pet" and the cat's activities come with their steps.
 */
export type Activity =
  | "idle"
  | "walk"
  | "sit"
  | "sleep"
  | "doze"
  | "spring"
  | "table"
  | "fill"
  | "greet"
  | "together"
  | "enter"
  | "exit"
  | "stay"
  | "carried"
  | "gone";

/**
 * A meeting's activities (guide step 10d): `greet` for two who form no
 * group, `together` for a group's members.
 */
export const MEETING_ACTIVITIES: readonly Activity[] = ["greet", "together"];
export const isMeeting = (activity: Activity): boolean => MEETING_ACTIVITIES.includes(activity);

/** A short movement over an activity, which it does not change (§2.8). */
export type Flourish = "hop";

export const FIGURE = {
  ...FIGURE_SIZE,
  /** Walking speed; coming to the card and making room are brisk. */
  speed: 42,
  brisk: 160,
  /** Appearing or disappearing in a puff; a plain fade with reduced motion. */
  puff: { length: 400, still: 150 },
  /** At most this many flourishes play at once in the room. */
  flourishesAtOnce: 1,
  /**
   * The open card (style.css .sliding-door.carded): the door's exposed strip
   * (cqw, wide and portrait) plus min(87cqw, clamp(340px, 27cqw, 430px)),
   * and the gap kept to it.
   */
  card: { lip: { wide: 5.7, portrait: 9.5 }, gap: 36 },
  /** Others keep this many shared widths away from a pinned figure. */
  clearance: 1.4,
} as const;

export interface FigureState {
  x: number;
  y: number;
  facing: 1 | -1;
  activity: Activity;
  /** Time spent in this activity, and how long it lasts (not for walks). */
  elapsed: number;
  length: number;
  /** Where a walk is heading. */
  to?: { x: number; y: number };
  /** Pinned beside the open card: it walks there and stays. */
  pinned?: boolean;
  /** Making room for a pinned figure: a brisk walk. */
  clearing?: boolean;
  /** Where a carried figure was picked up (a cancelled drag returns it). */
  home?: { x: number; y: number };
  /** How far it has walked in this activity (the steps follow it). */
  travelled?: number;
  /** A flourish playing over the activity, and how far through it is. */
  flourish?: { kind: Flourish; elapsed: number };
  /**
   * How long it has been awake: the time not napping since its last nap
   * ended (naps need `NAP_AFTER`, ./behaviour.ts).
   */
  awake?: number;
  /**
   * A number from 0 to 1 drawn when the activity started: a face given by
   * weight is picked with it (./motion.ts `pickFace`), so it stays the same
   * until the activity ends.
   */
  roll?: number;
  /**
   * The place it holds (./room.ts `places`): on its way there to start
   * `activity`, or using it. Others see it taken.
   */
  place?: { id: string; activity: Activity };
  /**
   * Quick clicks in a row (./reactions.ts `REPEAT`): how many, and the time
   * since the last one (ms); forgotten once the next would come too late.
   */
  clicks?: { count: number; since: number };
  /**
   * An event waiting for the activity's shortened `out` to end (an
   * interruption), and that `out`'s length (./motion.ts reads it).
   */
  pending?: FigureEvent;
  out?: number;
}

/** An interruption plays at most this much of the activity's `out`. */
export const INTERRUPT_OUT = 150;

/**
 * Where the open card's character stands: beside the card, at the front of
 * its area (on its line, for a half body).
 */
export function spotFor(stage: Stage, area: Area): { x: number; y: number } {
  const x =
    stage.width - cardWidth(stage) - FIGURE.card.gap - sharedWidth(stage) / 2;
  return {
    x: Math.min(area.right, Math.max(area.left, x)),
    y: area.bottom,
  };
}
/**
 * The open card's width with the door strip, as style.css draws it: the
 * portrait composition (≤660px portrait, or 9:10 and narrower) has the
 * wider strip.
 */
export function cardWidth(stage: Stage): number {
  const cqw = stage.width / 100;
  const lip = isPortrait(stage) ? FIGURE.card.lip.portrait : FIGURE.card.lip.wide;
  return lip * cqw + Math.min(87 * cqw, Math.max(340, Math.min(27 * cqw, 430)));
}
/** A place kept clear around a pinned figure. */
export interface Avoid {
  x: number;
  radius: number;
}
export function avoidAround(spot: { x: number }, stage: Stage): Avoid {
  return { x: spot.x, radius: sharedWidth(stage) * FIGURE.clearance };
}

/** Pin a figure: it walks to the spot and stays there. */
export function pinFigure(
  state: FigureState,
  spot: { x: number; y: number },
): FigureState {
  return {
    ...state,
    pinned: true,
    activity: "walk",
    elapsed: 0,
    length: 0,
    travelled: 0,
    to: spot,
    facing: spot.x < state.x ? -1 : 1,
  };
}
/** Unpinned (the card closed): a short pause, then its usual life. */
export function unpinFigure(state: FigureState): FigureState {
  return {
    ...state,
    pinned: false,
    activity: "idle",
    elapsed: 0,
    length: 800,
    to: undefined,
  };
}
/** A figure too near a pinned one walks clear of it. */
export function clearOf(
  state: FigureState,
  avoid: Avoid,
  area: Area,
  random: () => number,
  footprints: readonly Area[] = [],
): FigureState {
  if (state.pinned || ["enter", "exit", "gone"].includes(state.activity))
    return state;
  const near = (x: number) => Math.abs(x - avoid.x) < avoid.radius;
  if (!near(state.x) && !(state.to && near(state.to.x))) return state;
  const to = pointIn(area, random, avoid, footprints);
  return {
    ...state,
    activity: "walk",
    elapsed: 0,
    length: 0,
    travelled: 0,
    to,
    clearing: true,
    facing: to.x < state.x ? -1 : 1,
  };
}

const between = (random: () => number, [low, high]: readonly [number, number]) =>
  low + random() * (high - low);
/**
 * A random point in an area, outside the avoided place and the furniture's
 * footprints when there is room at that depth. When there is not, hidden
 * feet are worse than crowding: outside the footprints only, then outside
 * the avoided place only, then anywhere.
 */
function pointIn(
  area: Area,
  random: () => number,
  avoid?: Avoid,
  footprints: readonly Area[] = [],
): { x: number; y: number } {
  const y = between(random, [area.top, area.bottom]);
  const { pinned, hidden } = blockedAt(y, avoid, footprints);
  const at = random();
  for (const blocked of [[...pinned, ...hidden], hidden, pinned]) {
    const stretches = freeStretches([area.left, area.right], blocked);
    const total = stretches.reduce((sum, [low, high]) => sum + high - low, 0);
    if (!total) continue;
    let left = at * total;
    for (const [low, high] of stretches) {
      if (left <= high - low) return { x: Math.min(high, low + left), y };
      left -= high - low;
    }
    return { x: stretches.at(-1)![1], y };
  }
  return { x: area.left + at * (area.right - area.left), y };
}
/** At this depth: the stretch kept clear around a pinned figure, and those the furniture would hide. */
function blockedAt(
  y: number,
  avoid?: Avoid,
  footprints: readonly Area[] = [],
): { pinned: [number, number][]; hidden: [number, number][] } {
  return {
    pinned: avoid ? [[avoid.x - avoid.radius, avoid.x + avoid.radius]] : [],
    hidden: footprints
      .filter((footprint) => footprint.top <= y && y <= footprint.bottom)
      .map((footprint): [number, number] => [footprint.left, footprint.right]),
  };
}
/** What is left of a stretch once the blocked ones are taken out. */
function freeStretches(
  [low, high]: [number, number],
  blocked: [number, number][],
): [number, number][] {
  let free: [number, number][] = [[low, high]];
  for (const [from, to] of blocked)
    free = free.flatMap(([a, b]): [number, number][] =>
      [
        [a, Math.min(b, from)],
        [Math.max(a, to), b],
      ].filter(([c, d]) => d! > c!) as [number, number][],
    );
  return free;
}

/** A new figure: somewhere in its area, idling. */
export function placeFigure(
  area: Area,
  random: () => number,
  footprints: readonly Area[] = [],
): FigureState {
  const { x, y } = pointIn(area, random, undefined, footprints);
  return {
    x,
    y,
    facing: random() < 0.5 ? -1 : 1,
    activity: "idle",
    elapsed: 0,
    length: between(random, BEHAVIOUR.character.idle!.lasts!),
  };
}

/** How long a stroll takes in this area, shortest and longest (ms). */
function strollTime(area: Area): [number, number] {
  const width = area.right - area.left;
  const [low, high] = BEHAVIOUR.character.walk!.distance!;
  return [((low * width) / FIGURE.speed) * 1000, ((high * width) / FIGURE.speed) * 1000];
}

/**
 * A figure already going about its life when the page opens (design §2.2):
 * an activity drawn from the behaviour table's long-run shares, partway
 * through, so some are already asleep.
 */
export function startFigure(
  area: Area,
  random: () => number,
  footprints: readonly Area[] = [],
): FigureState {
  const placed = placeFigure(area, random, footprints);
  const shares = Object.entries(longRunShares("character", strollTime(area))) as [
    Activity,
    number,
  ][];
  let roll = random();
  let activity: Activity = "idle";
  for (const [candidate, share] of shares)
    if ((roll -= share) < 0) {
      activity = candidate;
      break;
    }
  // A napper has been awake long enough; the others some way towards it.
  const awake = isNap(activity) ? NAP_AFTER : random() * NAP_AFTER;
  if (activity === "walk") {
    const to = strollTo(placed, area, random, undefined, footprints);
    return { ...placed, activity, length: 0, travelled: 0, to, facing: to.x < placed.x ? -1 : 1, awake };
  }
  const length = between(random, BEHAVIOUR.character[activity]!.lasts!);
  return { ...placed, activity, length, elapsed: random() * length, awake };
}

/**
 * A figure appearing in a puff where it stands (back from the cast, newly
 * checked, back from the floating window, a new character beside its card).
 */
export function enterFigure(state: FigureState, still = false): FigureState {
  return {
    ...state,
    activity: "enter",
    elapsed: 0,
    length: still ? FIGURE.puff.still : FIGURE.puff.length,
    to: undefined,
  };
}

/** A figure leaving (sent on stage, unchecked): it disappears in a puff, then is gone. */
export function exitFigure(state: FigureState, still = false): FigureState {
  return {
    ...state,
    activity: "exit",
    elapsed: 0,
    length: still ? FIGURE.puff.still : FIGURE.puff.length,
    to: undefined,
    pinned: false,
    clearing: false,
  };
}

/** Keep a figure inside its area (after a resize or a framing change). */
export function keepInside(state: FigureState, area: Area): FigureState {
  const clamp = (v: number, low: number, high: number) =>
    Math.min(high, Math.max(low, v));
  return {
    ...state,
    x: clamp(state.x, area.left, area.right),
    y: clamp(state.y, area.top, area.bottom),
    to: state.to && {
      x: clamp(state.to.x, area.left, area.right),
      y: clamp(state.to.y, area.top, area.bottom),
    },
  };
}

/**
 * Where a stroll ends (BACKSTAGE_BEHAVIOUR.md §2.8b): a drawn share of the
 * area's width to one side, at a drawn depth, where nothing would hide the
 * feet and clear of a pinned figure (the other side if that one is not
 * free). Without such a spot after a few tries, any free point.
 */
function strollTo(
  from: { x: number; y: number },
  area: Area,
  random: () => number,
  avoid?: Avoid,
  footprints: readonly Area[] = [],
): { x: number; y: number } {
  const width = area.right - area.left;
  const [low, high] = BEHAVIOUR.character.walk!.distance!;
  for (let i = 0; i < 6; i++) {
    const distance = between(random, [low * width, high * width]);
    const y = between(random, [area.top, area.bottom]);
    const { pinned, hidden } = blockedAt(y, avoid, footprints);
    const free = freeStretches([area.left, area.right], [...pinned, ...hidden]);
    for (const side of random() < 0.5 ? [-1, 1] : [1, -1]) {
      const x = from.x + side * distance;
      if (free.some(([left, right]) => left <= x && x <= right)) return { x, y };
    }
  }
  return pointIn(area, random, avoid, footprints);
}

/**
 * What comes after an activity ends: chosen by the behaviour table, from
 * what the free places offer (`places`). Arrived at its place, the activity
 * it came for starts there.
 */
function next(
  state: FigureState,
  area: Area,
  random: () => number,
  avoid?: Avoid,
  footprints: readonly Area[] = [],
  places: readonly Place[] = [],
): FigureState {
  // A pinned figure that arrived, or landed, stays.
  if (state.pinned)
    return { ...state, activity: "stay", elapsed: 0, length: 0, to: undefined };
  if (state.place && state.activity === "walk") {
    const { activity } = state.place;
    const lasts = BEHAVIOUR.character[activity]?.lasts ?? BEHAVIOUR.character.idle!.lasts!;
    return {
      ...state,
      activity,
      elapsed: 0,
      length: between(random, lasts),
      to: undefined,
      travelled: 0,
      pending: undefined,
      out: undefined,
    };
  }
  const offered = new Set(
    places.filter((place) => place.for.includes("character")).map((place) => place.kind),
  );
  const activity = choose("character", state, random, offered);
  return begin(state, activity, area, random, avoid, footprints, places);
}

/**
 * A free activity starting now: a walk gets a stroll's end, the others a
 * length drawn from the behaviour table; one at a place (`at`) walks to a
 * free place of its kind first, holding it.
 */
function begin(
  state: FigureState,
  activity: Activity,
  area: Area,
  random: () => number,
  avoid?: Avoid,
  footprints: readonly Area[] = [],
  places: readonly Place[] = [],
): FigureState {
  const base = {
    ...state,
    elapsed: 0,
    to: undefined,
    clearing: false,
    travelled: 0,
    pending: undefined,
    out: undefined,
    place: undefined,
    // Waking from a nap: the time awake starts again.
    awake: isNap(state.activity) && !isNap(activity) ? 0 : state.awake,
  };
  const kind = BEHAVIOUR.character[activity]?.at;
  if (kind) {
    const free = places.filter((place) => place.kind === kind && place.for.includes("character"));
    // No place after all: nothing to do there.
    if (!free.length) return begin(state, "idle", area, random, avoid, footprints);
    const place = free[Math.floor(random() * free.length)]!;
    return {
      ...base,
      activity: "walk",
      length: 0,
      to: { x: place.x, y: place.y },
      facing: place.x < state.x ? -1 : 1,
      place: { id: place.id, activity },
    };
  }
  if (activity === "walk") {
    const to = strollTo(state, area, random, avoid, footprints);
    return {
      ...base,
      activity,
      length: 0,
      to,
      facing: to.x < state.x ? -1 : 1,
    };
  }
  const lasts = BEHAVIOUR.character[activity]?.lasts ?? BEHAVIOUR.character.idle!.lasts!;
  return { ...base, activity, length: between(random, lasts) };
}

/**
 * Advance a figure by `dt` milliseconds. `avoid`: a place kept clear while
 * another figure is pinned there; `footprints`: where the furniture would
 * hide its feet. A walk it picks ends outside both.
 */
export function stepFigure(
  state: FigureState,
  dt: number,
  area: Area,
  random: () => number,
  avoid?: Avoid,
  footprints: readonly Area[] = [],
  places: readonly Place[] = [],
): FigureState {
  // Held until told: gone, beside the card, or in a meeting (the scene ends it).
  if (state.activity === "gone" || state.activity === "stay" || isMeeting(state.activity))
    return state;
  if (state.activity === "walk" && state.to) {
    const dx = state.to.x - state.x,
      dy = state.to.y - state.y;
    const distance = Math.hypot(dx, dy);
    // Coming over to the open card, or making room for it, is brisk.
    const travel =
      ((state.pinned || state.clearing ? FIGURE.brisk : FIGURE.speed) * dt) / 1000;
    if (distance <= travel)
      return next({ ...state, ...state.to }, area, random, avoid, footprints, places);
    return {
      ...state,
      x: state.x + (dx / distance) * travel,
      y: state.y + (dy / distance) * travel,
      elapsed: state.elapsed + dt,
      travelled: (state.travelled ?? 0) + travel,
    };
  }
  const elapsed = state.elapsed + dt;
  if (elapsed >= state.length)
    return state.activity === "exit"
      ? { ...state, elapsed: state.length, activity: "gone" }
      : next(state, area, random, avoid, footprints, places);
  return { ...state, elapsed };
}

// ---- The state machine -------------------------------------------------

/**
 * Rules that decide how a figure answers events. Switches, so they can be
 * tuned. What a click leads to is the reaction table's (./reactions.ts).
 */
export const RULES = {
  /**
   * A figure going about its own life pauses while it speaks and while the
   * pointer or keyboard focus is on it (UI_IMPLEMENTATION_V2 "Half-body
   * models"). Walks to the card, departures and drops carry on.
   */
  stillWhileSpeaking: true,
  /**
   * Going about its own life: a grab or a click's activity may end these.
   * `greet` and `together` too, though only the scene starts and ends them.
   */
  free: [
    "idle",
    "walk",
    "sit",
    "sleep",
    "doze",
    "spring",
    "table",
    "fill",
    "greet",
    "together",
  ] as readonly Activity[],
  /** How long a passing expression lasts. */
  expression: 3000,
  /** How long a line stays: a base, a little per character, a ceiling. */
  speech: { base: 2500, perCharacter: 120, max: 8000 },
} as const;

/** The voice and face layer: time left on a line and on an expression. */
export interface Voice {
  speaking: number;
  /** How long a passing face still shows (ms). */
  face: number;
  /**
   * The passing face's word (a bump's face), while it shows; none: the
   * model's own expression shows instead (a click).
   */
  faceName?: FaceName;
}
export const silent = (): Voice => ({ speaking: 0, face: 0 });

/** Everything that can happen to a figure. */
export type FigureEvent =
  /** Time passed. */
  | { type: "tick"; dt: number }
  /**
   * The user clicked the figure (or pressed Enter on it): what its model can
   * do now and whose figure it is, for the reaction table (./reactions.ts).
   */
  | { type: "click"; can: Can; character?: string }
  /** Its reaction is a line: it speaks for a while. */
  | { type: "say"; text: string }
  /**
   * A passing face: the model's own expression (a click), or a face word
   * (a bump), which passes after a while.
   */
  | { type: "express"; face?: FaceName }
  /**
   * A meeting starts (BACKSTAGE_BEHAVIOUR.md §2.11): this free activity,
   * `together`, now (a sitter gets up first).
   */
  | { type: "meet"; activity: Activity }
  /**
   * Start this free activity now: a click's reaction's, waiting until what
   * the figure was doing has got out (a sitter gets up first); or the
   * scene's, as a meeting ends: `idle` to stand, `walk` to walk away.
   */
  | { type: "start"; activity: Activity }
  /** Its card opened: it comes to the spot beside the card and stays. */
  | { type: "pin"; spot: { x: number; y: number } }
  /** Its card closed. */
  | { type: "unpin" }
  /** Another figure was pinned: keep clear of its place. */
  | { type: "clear"; avoid: Avoid }
  /** It no longer belongs on the veranda: it disappears in a puff. */
  | { type: "exit" }
  /** Called back while it was leaving: it comes back where it is. */
  | { type: "recall" }
  /** The scene changed size. */
  | { type: "resize" }
  /** Its new model has another framing: it moves to the other area. */
  | { type: "reframe" }
  /**
   * A drag picked it up (only a figure going about its own life). With what
   * its model can do and whose figure it is, the reaction table's grab rows.
   */
  | { type: "grab"; can?: Can; character?: string }
  /** Carried to this place (a half body only along its line). */
  | { type: "carry"; x: number; y: number }
  /**
   * Put down where it is, kept inside its area. With what its model can do
   * and whose figure it is, the reaction table's put rows: put down at a
   * free place, a row may start the place's activity right there.
   */
  | { type: "put"; can?: Can; character?: string }
  /** The pointer or keyboard focus came onto it: the reaction table's hover rows. */
  | { type: "hover"; can: Can; character?: string }
  /** The drag was cancelled, or ended on the lantern: back where it was. */
  | { type: "return" }
  /**
   * Comes back into view here, at once, keeping what it does: a member set
   * aside while its group figure stood in for it (guide step 10e).
   */
  | { type: "appear"; x: number; y: number };

/** What the scene carries out after an event. */
export type FigureEffect =
  /**
   * A click's reaction, as it happened (./reactions.ts): the scene carries
   * out its line, expression, motion or switch; its face, hop and activity
   * are already the figure's (a hop or an activity that could not start is
   * left out).
   */
  | { react: Picked }
  /** The line is over: remove the bubble, stop speaking. */
  | "hush"
  /** The passing expression is over: back to the model's default. */
  | "resetFace"
  /** It is starting to disappear: draw a puff where it stands. */
  | "poof"
  /** It has disappeared: remove it. */
  | "gone";

/** What `update` needs to know about the figure's surroundings. */
export interface Context {
  /** The figure's own area (the floor, or the line for a half body). */
  area: Area;
  random: () => number;
  /** Reduced motion: nothing walks; arrivals and departures are instant. */
  still: boolean;
  /** A place kept clear while another figure is pinned there. */
  avoid?: Avoid;
  /** Where the furniture would hide its feet (none for a half body). */
  footprints?: readonly Area[];
  /** The pointer or keyboard focus is on the figure. */
  held?: boolean;
  /** How many flourishes the room's other figures are playing now. */
  flourishing?: number;
  /**
   * The places it may use (./room.ts `placesFor`): those with room left by
   * the others, and its own. Missing: nothing known, so a place it holds is
   * kept.
   */
  places?: readonly Place[];
  /** The reaction table's rows; missing: the characters' (`REACTIONS`). Tests give their own. */
  reactions?: readonly ReactionRow[];
}

/**
 * A flourish plays to its end; a new one may start at any moment of an
 * activity that allows it (the behaviour table), at its rate per second,
 * whatever the frame rate. Not while still, held or speaking, nor on the
 * way to the card or making room for it; not while an expression shows
 * (开心 already hops); and only while the room has room for one more
 * (`FIGURE.flourishesAtOnce`).
 */
function flourishes(
  body: FigureState,
  dt: number,
  context: Context,
  paused: boolean,
  expressing: boolean,
): FigureState {
  if (body.flourish) {
    const { kind } = body.flourish;
    const elapsed = body.flourish.elapsed + dt;
    return {
      ...body,
      flourish: elapsed >= FLOURISH_MOTION[kind].length ? undefined : { kind, elapsed },
    };
  }
  if (context.still || paused || expressing || body.pinned || body.clearing) return body;
  if ((context.flourishing ?? 0) >= FIGURE.flourishesAtOnce) return body;
  for (const kind of Object.keys(FLOURISH_MOTION) as Flourish[]) {
    const rate = flourishRate("character", body.activity, kind);
    if (rate > 0 && context.random() < 1 - Math.exp((-rate * dt) / 1000))
      return { ...body, flourish: { kind, elapsed: 0 } };
  }
  return body;
}

/**
 * A figure holding a place, each frame: at its place it follows the
 * place's spot (a resize moves it); on its way there, it heads for where
 * the spot is now. Its place gone, using it ends; on its way, it walks on
 * without one.
 */
function keepPlace(body: FigureState, context: Context): FigureState {
  const place = context.places!.find((candidate) => candidate.id === body.place!.id);
  const using = body.activity === body.place!.activity;
  if (!place)
    return using
      ? next(
          { ...body, place: undefined },
          context.area,
          context.random,
          context.avoid,
          context.footprints,
          context.places,
        )
      : { ...body, place: undefined };
  if (using) return body.x === place.x && body.y === place.y ? body : { ...body, x: place.x, y: place.y };
  return body.to && (body.to.x !== place.x || body.to.y !== place.y)
    ? { ...body, to: { x: place.x, y: place.y } }
    : body;
}

/** Put down after a drag: standing still for a moment. */
function settled(body: FigureState): FigureState {
  return { ...body, activity: "idle", elapsed: 0, length: 1200, home: undefined };
}

/** How long a line stays on screen. */
export function speechLength(text: string): number {
  const { base, perCharacter, max } = RULES.speech;
  return Math.min(max, base + text.length * perCharacter);
}

type Figure = { body: FigureState; voice: Voice };
type Result = { body: FigureState; voice: Voice; effects: FigureEffect[] };

/** Events that end what a figure is doing early; they wait for its `out`. */
const INTERRUPTING: readonly FigureEvent["type"][] = ["pin", "exit", "clear", "meet"];

/** The reaction table's rows for this figure: the characters', or a test's own. */
const rowsOf = (context: Context) => context.reactions ?? REACTIONS.character;

/**
 * A reaction from the reaction table (./reactions.ts), as it happens. Its
 * own parts change the figure: a passing face for its time; an activity
 * started as a bump's is, once what it was doing has got out (a sitter gets
 * up first), not while busy or already doing it; a hop where the activity
 * allows hops (standing, walking). The rest goes to the scene (`react`): a
 * line, an expression, a motion, a switch. What could not start is left out;
 * `started`: an activity already started for it (put down at a place).
 */
function applyReaction(
  body: FigureState,
  voice: Voice,
  picked: Picked,
  context: Context,
  effects: FigureEffect[],
  started?: Activity,
): { body: FigureState; voice: Voice } {
  const done: Picked = { ...picked };
  if (picked.face) voice = { ...voice, face: RULES.expression, faceName: picked.face };
  const activity = picked.activity;
  if (activity && activity !== body.activity && !body.pending && mayStart(body, activity))
    body =
      !context.still && outOf(body) > 0
        ? beginOut(body, { type: "start", activity })
        : begin(body, activity, context.area, context.random, context.avoid, context.footprints);
  else delete done.activity;
  if (started) done.activity = started;
  const kind = picked.flourish;
  if (kind && !body.flourish && !context.still && flourishRate("character", body.activity, kind) > 0)
    body = { ...body, flourish: { kind, elapsed: 0 } };
  else delete done.flourish;
  if (Object.keys(done).length) effects.push({ react: done });
  return { body, voice };
}

/**
 * Put down at a free place: it stands on the place's spot and starts the
 * place's activity there at once, holding the place (as if it had walked
 * there itself).
 */
function beginAt(state: FigureState, place: Place, activity: Activity, random: () => number): FigureState {
  const lasts = BEHAVIOUR.character[activity]?.lasts ?? BEHAVIOUR.character.idle!.lasts!;
  return {
    ...state,
    x: place.x,
    y: place.y,
    activity,
    elapsed: 0,
    length: between(random, lasts),
    to: undefined,
    clearing: false,
    travelled: 0,
    pending: undefined,
    out: undefined,
    place: { id: place.id, activity },
  };
}

/**
 * Whether a bump or a click may start this activity now: only while the
 * figure goes about its own life, and only a free activity that needs no
 * place.
 */
function mayStart(body: FigureState, activity: Activity): boolean {
  return (
    RULES.free.includes(body.activity) &&
    !body.pinned &&
    !body.clearing &&
    RULES.free.includes(activity) &&
    !BEHAVIOUR.character[activity]?.at
  );
}

/** How long an activity takes to get out of (a pose change); 0 for most. */
function outOf(body: FigureState): number {
  if (body.length <= 0 || body.elapsed >= body.length) return 0;
  return MOTION.character[body.activity].out;
}
/**
 * Hold an event while the activity plays its `out`, shortened to at most
 * `INTERRUPT_OUT`; already partway out, it carries on from there.
 */
function beginOut(body: FigureState, event: FigureEvent): FigureState {
  const out = outOf(body);
  const left = body.length - body.elapsed;
  const done = left < out ? 1 - left / out : 0;
  const shortened = Math.min(left, INTERRUPT_OUT);
  return {
    ...body,
    length: body.elapsed + shortened,
    out: shortened / (1 - done),
    pending: event,
  };
}

/**
 * The state machine: a figure (body and voice) and an event in, the next
 * figure and its effects out. An event that ends an activity with an `out`
 * (sitting, sleeping) waits for that `out` first (design §2.3); a second
 * one replaces it.
 */
export function update(figure: Figure, event: FigureEvent, context: Context): Result {
  const before = figure.body;
  // A bump never replaces an event already waiting: the figure is busy.
  if (event.type === "meet" && before.pending) return { ...figure, effects: [] };
  const interrupts = INTERRUPTING.includes(event.type) && !context.still;
  if (interrupts && before.pending)
    return { ...figure, body: { ...before, pending: event }, effects: [] };
  let result = apply(figure, event, context);
  if (interrupts && result.body.activity !== before.activity && outOf(before) > 0)
    result = { ...figure, body: beginOut(before, event), effects: [] };
  let { body } = result;
  // A new activity starts afresh: no waiting event, no shortened `out`.
  if (body.activity !== before.activity && body.pending === before.pending)
    body = { ...body, pending: undefined, out: undefined };
  // And draws the number its face is picked with, if given by weight.
  if (body.activity !== before.activity) body = { ...body, roll: context.random() };
  // A place is held only on the way there and while using it: anything
  // else (carried, pinned, making room, a bump) lets it go.
  if (
    body.place &&
    (body.pinned ||
      body.clearing ||
      (body.activity !== "walk" && body.activity !== body.place.activity))
  )
    body = { ...body, place: undefined };
  // A flourish ends where the new activity does not allow it.
  if (
    body.flourish &&
    (context.still || !flourishRate("character", body.activity, body.flourish.kind))
  )
    body = { ...body, flourish: undefined };
  return { ...result, body };
}

function apply(figure: Figure, event: FigureEvent, context: Context): Result {
  let { body, voice } = figure;
  const effects: FigureEffect[] = [];
  const moving = ["walk", "gone", "carried"].includes(body.activity);
  switch (event.type) {
    case "tick": {
      // The voice and face count down whether or not the body moves.
      if (voice.speaking > 0 && voice.speaking - event.dt <= 0) effects.push("hush");
      if (voice.face > 0 && voice.face - event.dt <= 0) effects.push("resetFace");
      voice = {
        speaking: Math.max(0, voice.speaking - event.dt),
        face: Math.max(0, voice.face - event.dt),
        // The passing face's word goes with it.
        ...(voice.face - event.dt > 0 && voice.faceName && { faceName: voice.faceName }),
      };
      // Awake time counts whenever it is not napping (the nap guard).
      if (!isNap(body.activity)) body = { ...body, awake: (body.awake ?? 0) + event.dt };
      // Quick clicks are forgotten once the next would come too late.
      if (body.clicks)
        body =
          body.clicks.since + event.dt > REPEAT.within
            ? { ...body, clicks: undefined }
            : { ...body, clicks: { ...body.clicks, since: body.clicks.since + event.dt } };
      // Getting out before a waiting event: then the event applies.
      if (body.pending) {
        const elapsed = body.elapsed + event.dt;
        if (!context.still && elapsed < body.length) {
          body = { ...body, elapsed };
          break;
        }
        const waiting = body.pending;
        const next = apply(
          { body: { ...body, elapsed: body.length, pending: undefined, out: undefined }, voice },
          waiting,
          context,
        );
        return { ...next, effects: [...effects, ...next.effects] };
      }
      const free = RULES.free.includes(body.activity) && !body.pinned;
      const paused =
        free && (context.held || (RULES.stillWhileSpeaking && voice.speaking > 0));
      // With reduced motion only appearing and disappearing run (a short fade).
      const arriving = body.activity === "enter" || body.activity === "exit";
      const hold = (context.still && !arriving) || body.activity === "carried" || paused;
      if (body.place && context.places) body = keepPlace(body, context);
      if (!hold)
        body = stepFigure(
          body,
          event.dt,
          context.area,
          context.random,
          context.avoid,
          context.footprints,
          context.places,
        );
      // Carried: only its clock runs (the sway).
      if (body.activity === "carried" && !context.still)
        body = { ...body, elapsed: body.elapsed + event.dt };
      body = flourishes(body, event.dt, context, paused, voice.face > 0);
      if (body.activity === "gone") effects.push("gone");
      break;
    }
    case "click": {
      // Quick clicks in a row: each within `REPEAT.within` of the last.
      const count = body.clicks && body.clicks.since <= REPEAT.within ? body.clicks.count + 1 : 1;
      body = { ...body, clicks: { count, since: 0 } };
      // The reaction table (./reactions.ts): the most specific row that
      // fits, then a reaction by weight among those its model can do.
      const picked = reactionTo(
        rowsOf(context),
        "click",
        { activity: body.activity, character: event.character, clicks: count },
        event.can,
        context.random,
      );
      if (picked) ({ body, voice } = applyReaction(body, voice, picked, context, effects));
      break;
    }
    case "hover": {
      const picked = reactionTo(
        rowsOf(context),
        "hover",
        { activity: body.activity, character: event.character },
        event.can,
        context.random,
      );
      if (picked) ({ body, voice } = applyReaction(body, voice, picked, context, effects));
      break;
    }
    case "say":
      voice = { ...voice, speaking: speechLength(event.text) };
      break;
    case "express":
      voice = { ...voice, face: RULES.expression, faceName: event.face };
      break;
    case "meet":
    case "start":
      // A bump's activity, or a click's after its `out`.
      if (!mayStart(body, event.activity)) break;
      body = begin(
        body,
        event.activity,
        context.area,
        context.random,
        context.avoid,
        context.footprints,
      );
      break;
    case "pin":
      if (body.activity === "exit" || body.activity === "gone") break;
      if (context.still)
        // No walking: it is simply there.
        body = { ...body, ...event.spot, pinned: true, activity: "stay", to: undefined };
      // Still appearing: it comes over once it has.
      else if (body.activity === "enter" && body.elapsed < body.length)
        body = { ...body, pending: event };
      else body = pinFigure(body, event.spot);
      break;
    case "unpin":
      if (body.pending?.type === "pin") body = { ...body, pending: undefined };
      if (body.pinned) body = unpinFigure(body);
      break;
    case "clear":
      if (body.activity === "carried") break;
      body = clearOf(body, event.avoid, context.area, context.random, context.footprints);
      break;
    case "exit":
      if (body.activity === "exit" || body.activity === "gone") break;
      body = exitFigure(body, context.still);
      if (!context.still) effects.push("poof");
      break;
    case "recall":
      if (body.pending?.type === "exit") body = { ...body, pending: undefined };
      // Partway gone: it comes back from as far as it went.
      if (body.activity === "exit")
        body = { ...body, activity: "enter", elapsed: Math.max(0, body.length - body.elapsed) };
      break;
    case "resize":
      // Figures walking in or off may be outside the area for now.
      // At its place it follows the place's spot instead (`keepPlace`).
      if (!moving && !body.place) body = keepInside(body, context.area);
      break;
    case "reframe":
      body = keepInside({ ...body, to: undefined, activity: "idle" }, context.area);
      break;
    case "grab": {
      if (!RULES.free.includes(body.activity) || body.pinned) break;
      const before = body.activity;
      body = {
        ...body,
        activity: "carried",
        elapsed: 0,
        to: undefined,
        home: { x: body.x, y: body.y },
      };
      // The grab rows, for what it was doing: a face shows while carried (an
      // activity or a hop cannot start then and is left out).
      const picked =
        event.can &&
        reactionTo(rowsOf(context), "grab", { activity: before, character: event.character }, event.can, context.random);
      if (picked) ({ body, voice } = applyReaction(body, voice, picked, context, effects));
      break;
    }
    case "carry":
      if (body.activity !== "carried") break;
      // A half body stays on its line, behind its furniture.
      body =
        context.area.top === context.area.bottom
          ? keepInside({ ...body, x: event.x }, context.area)
          : { ...body, x: event.x, y: event.y };
      break;
    case "put": {
      if (body.activity !== "carried") break;
      // Where it was let go: a free place near its feet is where it was put.
      const place = placeNear(context.places ?? [], body);
      body = keepInside(settled(body), context.area);
      if (!event.can) break;
      const picked = reactionTo(
        rowsOf(context),
        "put",
        { activity: "carried", character: event.character, at: place?.kind },
        event.can,
        context.random,
      );
      if (!picked) break;
      // The place's own activity: it starts right there, holding the place.
      const here =
        place && picked.activity && BEHAVIOUR.character[picked.activity]?.at === place.kind
          ? picked.activity
          : undefined;
      if (place && here) body = beginAt(body, place, here, context.random);
      ({ body, voice } = applyReaction(body, voice, picked, context, effects, here));
      break;
    }
    case "return":
      if (body.activity !== "carried") break;
      body = keepInside({ ...settled(body), ...body.home }, context.area);
      break;
    case "appear":
      body = keepInside({ ...body, x: event.x, y: event.y, to: undefined }, context.area);
      break;
  }
  return { body, voice, effects };
}
