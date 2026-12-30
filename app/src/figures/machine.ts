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
  BOUNCE_DURATION,
  type Movement,
  NAP_AFTER,
  choose,
  flourishRate,
  isNap,
  longRunShares,
} from "./behaviour";
import type { FaceName } from "../avatar/pose";
import { BOUNCE, FLOURISH_MOTION, rowOf, type Figure as MotionFigure } from "./motion";
import { NO_REACTION, REACTIONS, REPEAT, reactionTo, type Can, type Picked, type ReactionRow } from "./reactions";
import {
  findPath, focusKind, freePath, isPortrait, nearestFreePoint, placeNear, pointIn,
  type Area, type Avoid, type Place, type Point, type Stage, type WalkArea,
} from "./room";
import { FIGURE_SIZE, sharedWidth } from "./size";
import { SPRING_REST, updateSpring, type SpringEvent, type SpringState } from "./spring";

/**
 * A kind of figure with its own tables (doc/BACKSTAGE_BEHAVIOUR.md §2.8):
 * the characters, and the room's cat (guide step 12).
 */
export type Species = "character" | "cat";

/** Directed tasks shared by the room, scene and motion table. */
export type FocusActivity = "bookreading" | "letterwriting" | "musicplaying" | "swordtraining";

/**
 * What the body is doing (BACKSTAGE_BEHAVIOUR.md §2.8). Free, chosen by the
 * behaviour table (./behaviour.ts): "idle", "walk", "sit", "sleep" (lying
 * down), "doze" (sitting, nodding) and
 * "bounce" (a picture on its base). At a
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
  | FocusActivity
  | "idle"
  | "walk"
  | "bounce"
  | "lie"
  | "sit"
  | "sleep"
  | "doze"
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
  /** Picture response per change in walking speed (scene pixels per second). */
  inertia: { lean: 0.012, stretch: 0.006 },
  /** Initial speed of a picture's click rebound, radians and height fractions per second. */
  push: { lean: 2.4, stretch: 1.2 },
  /** The jump finishes before the picture's spring settles. */
  bounce: {
    length: BOUNCE_DURATION,
    impulses: [
      { at: BOUNCE.takeoff, lean: 0.8, stretch: 2.5 },
      { at: BOUNCE.landing, lean: 0, stretch: -1.6 },
    ],
  },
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
  /** Held during the opening line (idle), travel, the repeating task and its exit. */
  focus?: { sessionId: string; activity: FocusActivity };
  x: number;
  y: number;
  facing: 1 | -1;
  activity: Activity;
  /** Time spent in this activity, and its length (Infinity while externally held, 0 for walks). */
  elapsed: number;
  length: number;
  /** Where a walk is heading. */
  to?: Point;
  /** Remaining legs after reaching "to", in walking order. */
  waypoints?: Point[];
  /** Pinned beside the open card: it walks there and stays. */
  pinned?: boolean;
  /** Making room for a pinned figure: a brisk walk. */
  clearing?: boolean;
  /** Where a carried figure was picked up (a cancelled drag returns it). */
  home?: { x: number; y: number };
  /** How far it has walked in this activity (the steps follow it). */
  travelled?: number;
  /** Motion of the current picture relative to its base, absent at rest. */
  spring?: SpringState;
  /** Spring at the start of a pull. Pointer travel is measured from that instant. */
  pullFrom?: SpringState;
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
export function spotFor(stage: Stage, area: WalkArea): { x: number; y: number } {
  const x =
    stage.width - cardWidth(stage) - FIGURE.card.gap - sharedWidth(stage) / 2;
  return nearestFreePoint(area, { x, y: area.bottom });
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
export function avoidAround(spot: { x: number }, stage: Stage): Avoid {
  return { x: spot.x, radius: sharedWidth(stage) * FIGURE.clearance };
}

function destination(state: FigureState) {
  return state.waypoints?.at(-1) ?? state.to;
}

function follow(state: FigureState, route: Point[] | undefined): FigureState {
  if (!route?.length) return state.pinned ? { ...settled(state), activity: "stay" } : settled(state);
  const [to, ...rest] = route;
  return {
    ...state,
    activity: "walk",
    elapsed: 0,
    length: 0,
    travelled: 0,
    to,
    waypoints: rest.length ? rest : undefined,
    facing: to.x < state.x ? -1 : 1,
  };
}

/** Pin a figure: it walks to the spot and stays there. */
export function pinFigure(state: FigureState, spot: Point, area: WalkArea): FigureState {
  const route = findPath(area, state, nearestFreePoint(area, spot));
  return follow({ ...state, pinned: true, clearing: false }, route);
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
    waypoints: undefined,
  };
}
/** A figure too near a pinned one walks clear of it. */
export function clearOf(
  state: FigureState,
  avoid: Avoid,
  area: WalkArea,
  random: () => number,
): FigureState {
  if (state.focus || state.pinned || ["enter", "exit", "gone"].includes(state.activity))
    return state;
  const near = (x: number) => Math.abs(x - avoid.x) < avoid.radius;
  const goal = destination(state);
  if (!near(state.x) && !(goal && near(goal.x))) return state;
  return follow({ ...state, clearing: true }, freePath(area, state, random, avoid));
}

const between = (random: () => number, [low, high]: readonly [number, number]) =>
  low + random() * (high - low);

/** A new figure: somewhere in its area, idling. */
export function placeFigure(
  area: WalkArea,
  random: () => number,
): FigureState {
  const { x, y } = nearestFreePoint(area, pointIn(area, random), true);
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
  area: WalkArea,
  random: () => number,
  movement: Movement = {},
): FigureState {
  const placed = placeFigure(area, random);
  const shares = Object.entries(longRunShares("character", strollTime(area), movement)) as [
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
    return follow({ ...placed, awake }, strollPath(placed, area, random));
  }
  const length = between(random, BEHAVIOUR.character[activity]!.lasts!);
  const elapsed = random() * length;
  const body = { ...placed, activity, length, awake, roll: random() };
  if (activity === "bounce") body.spring = advancePicture(body, elapsed);
  return { ...body, elapsed };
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
    waypoints: undefined,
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
    waypoints: undefined,
    pinned: false,
    clearing: false,
  };
}

/** Keep a figure inside its area (after a resize or a framing change). */
export function keepInside(state: FigureState, area: WalkArea): FigureState {
  const at = { ...state, ...nearestFreePoint(area, state) };
  const goal = destination(state);
  if (!goal) return at;
  return follow(at, findPath(area, at, nearestFreePoint(area, goal)));
}

/** An impulse adds to any motion already in progress. */
function pushPicture(state: FigureState, push: { lean: number; stretch: number }): SpringState {
  return updateSpring(state.spring ?? SPRING_REST, {
    type: "impulse",
    lean: state.facing * push.lean,
    stretch: push.stretch,
  });
}

/** Split a long frame at takeoff and landing so each push acts at its exact time. */
function advancePicture(body: FigureState, dt: number): SpringState | undefined {
  let spring = body.spring ?? SPRING_REST;
  let from = body.elapsed;
  const end = from + dt;
  if (body.activity === "bounce") {
    for (const push of FIGURE.bounce.impulses) {
      if (push.at <= from || push.at > end) continue;
      spring = updateSpring(spring, { type: "tick", dt: push.at - from });
      spring = pushPicture({ ...body, spring }, push);
      from = push.at;
    }
  }
  spring = updateSpring(spring, { type: "tick", dt: end - from });
  return spring === SPRING_REST ? undefined : spring;
}

function walkSpeed(state: FigureState): number {
  return state.pinned || state.clearing ? FIGURE.brisk : FIGURE.speed;
}

/** Screen velocity along a walk, independent of the picture's facing and frame rate. */
function walkVelocity(state: FigureState) {
  if (state.activity !== "walk" || !state.to) return { x: 0, y: 0 };
  const dx = state.to.x - state.x;
  const dy = state.to.y - state.y;
  const distance = Math.hypot(dx, dy);
  if (!distance) return { x: 0, y: 0 };
  const speed = walkSpeed(state);
  return { x: (dx / distance) * speed, y: (dy / distance) * speed };
}

/** The picture lags behind the base on starting and carries on briefly at a stop. */
function walkInertia(before: FigureState, after: FigureState): FigureState {
  const from = walkVelocity(before);
  const to = walkVelocity(after);
  // Screen y grows downwards, positive stretch pulls the picture upwards.
  const lean = (from.x - to.x) * FIGURE.inertia.lean;
  const stretch = (to.y - from.y) * FIGURE.inertia.stretch;
  if (Math.abs(lean) + Math.abs(stretch) < 0.001) return after;
  const spring = updateSpring(after.spring ?? SPRING_REST, { type: "impulse", lean, stretch });
  return { ...after, spring };
}

/** Try the table's stroll distance on either side before widening the search. */
function strollPath(from: Point, area: WalkArea, random: () => number, avoid?: Avoid) {
  const width = area.right - area.left;
  const [low, high] = BEHAVIOUR.character.walk!.distance!;
  for (let i = 0; i < 6; i++) {
    const distance = between(random, [low * width, high * width]);
    const y = between(random, [area.top, area.bottom]);
    for (const side of random() < 0.5 ? [-1, 1] : [1, -1]) {
      const x = from.x + side * distance;
      if (avoid && Math.abs(x - avoid.x) < avoid.radius) continue;
      if (area.reserved?.some(r => x > r.left && x < r.right && y >= r.top && y <= r.bottom))
        continue;
      const route = findPath(area, from, { x, y });
      if (route) return route;
    }
  }
  return freePath(area, from, random, avoid);
}

/**
 * What comes after an activity ends: chosen by the behaviour table, from
 * what the free places offer (`places`). Arrived at its place, the activity
 * it came for starts there.
 */
function next(
  state: FigureState,
  area: WalkArea,
  random: () => number,
  canWalk: boolean,
  canSpring: boolean,
  avoid?: Avoid,
  places: readonly Place[] = [],
): FigureState {
  // A pinned figure that arrived, or landed, stays.
  if (state.pinned)
    return { ...state, activity: "stay", elapsed: 0, length: 0, to: undefined, waypoints: undefined };
  if (state.place && state.activity === "walk") {
    return beginAt(state, state.place, random);
  }
  const offered = new Set(
    places.filter((place) => place.for.includes("character")).map((place) => place.kind),
  );
  const activity = choose("character", state, random, offered, { canWalk, canSpring });
  return begin(state, activity, area, random, avoid, places);
}

/**
 * A free activity starting now: a walk gets a stroll's end, the others a
 * length drawn from the behaviour table; one at a place (`at`) walks to a
 * free place of its kind first, holding it.
 */
function begin(
  state: FigureState,
  activity: Activity,
  area: WalkArea,
  random: () => number,
  avoid?: Avoid,
  places: readonly Place[] = [],
): FigureState {
  const base = {
    ...state,
    elapsed: 0,
    to: undefined,
    waypoints: undefined,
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
    const start = Math.floor(random() * free.length);
    for (let i = 0; i < free.length; i++) {
      const place = free[(start + i) % free.length]!;
      const route = findPath(area, state, nearestFreePoint(area, place));
      if (route) return follow({ ...base, place: { id: place.id, activity } }, route);
    }
    return begin(state, "idle", area, random);
  }
  if (activity === "walk") return follow(base, strollPath(state, area, random, avoid));
  const lasts = BEHAVIOUR.character[activity]?.lasts ?? BEHAVIOUR.character.idle!.lasts!;
  return { ...base, activity, length: between(random, lasts) };
}

/** Advance the activity by dt milliseconds, carrying unused travel over corners. */
export function stepFigure(
  state: FigureState,
  dt: number,
  area: WalkArea,
  random: () => number,
  avoid?: Avoid,
  canWalk = true,
  canSpring = false,
  places: readonly Place[] = [],
): FigureState {
  // Held until told: gone, beside the card, or in a meeting (the scene ends it).
  if (state.activity === "gone" || state.activity === "stay" || isMeeting(state.activity))
    return state;
  if (state.activity === "walk" && state.to) {
    let travel = (walkSpeed(state) * dt) / 1000;
    while (state.to) {
      const dx = state.to.x - state.x, dy = state.to.y - state.y;
      const distance = Math.hypot(dx, dy);
      if (distance > travel) return {
        ...state,
        x: state.x + (dx / distance) * travel,
        y: state.y + (dy / distance) * travel,
        elapsed: state.elapsed + dt,
        travelled: (state.travelled ?? 0) + travel,
      };
      const at = { ...state, ...state.to };
      if (!state.waypoints?.length)
        return next(at, area, random, canWalk, canSpring, avoid, places);
      travel -= distance;
      const [to, ...rest] = state.waypoints;
      state = {
        ...at, to, waypoints: rest, facing: to.x < at.x ? -1 : 1,
        travelled: (state.travelled ?? 0) + distance,
      };
    }
  }
  const elapsed = state.elapsed + dt;
  if (elapsed >= state.length)
    return state.activity === "exit"
      ? { ...state, elapsed: state.length, activity: "gone" }
      : next(state, area, random, canWalk, canSpring, avoid, places);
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
    "bounce",
    "lie",
    "table",
    "fill",
    "greet",
    "together",
  ] as readonly Activity[],
  /** How long a passing expression lasts. */
  expression: 3000,
  /** How long a line stays: a base, a little per character, a ceiling. */
  speech: { base: 1000, perCharacter: 80, max: 8000 },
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
  | { type: "focusStart"; sessionId: string; activity: FocusActivity; opening: string }
  | { type: "focusEnd" | "focusInterrupt"; sessionId: string }
  /** Time passed. */
  | { type: "tick"; dt: number; holdSpeech?: boolean }
  /**
   * The user clicked the figure (or pressed Enter on it): what its model can
   * do now and whose figure it is, for the reaction table (./reactions.ts).
   */
  | { type: "click"; can: Can; character?: string }
  /** Its reaction is a line: it speaks for a while. */
  | { type: "say"; text: string }
  /**
   * A passing face: the model's own expression (a click), or a face word
   * (a bump), which passes after a while. `lasts`: another time (ms); a
   * script being played holds the model's own expression (`Infinity`) until
   * it ends (0).
   */
  | { type: "express"; face?: FaceName; lasts?: number }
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
  /** Optional scene ratios keep a floor position and its destination in proportion. */
  | { type: "resize"; scale?: { x: number; y: number }; modelChanged?: boolean }
  /** Its new model has another framing: it moves to the other area. */
  | { type: "reframe" }
  /** Drag the picture while its base stays in place. */
  | Extract<SpringEvent, { type: "pull" }>
  | { type: "release"; cancelled?: boolean }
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
   * aside while its group figure stood in for it (guide step 10e), or one
   * placed for a script (then `facing` as drawn).
   */
  | { type: "appear"; x: number; y: number; facing?: 1 | -1 };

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
export interface Context extends Movement {
  styles?: MotionFigure["styles"];
  /** The figure's own area (the floor, or the line for a half body). */
  area: WalkArea;
  random: () => number;
  /** Reduced motion: nothing walks; arrivals and departures are instant. */
  still: boolean;
  /** A place kept clear while another figure is pinned there. */
  avoid?: Avoid;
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

// Only the route to a reserved outdoor spot can cross the sliding-door rail.
function approachArea(area: WalkArea, place: Place): WalkArea {
  return place.piece === "veranda" ? { ...area, top: place.y } : area;
}

function endFocus(body: FigureState, area: WalkArea): FigureState {
  if (body.focus?.activity === "swordtraining" && body.y < area.top)
    body = { ...body, ...nearestFreePoint(area, body) };
  return { ...settled(body), focus: undefined, pending: undefined, out: undefined, travelled: 0 };
}

export function canFocus(body: FigureState): boolean {
  return !body.focus && !body.pinned && !body.pullFrom && body.pending?.type !== "exit" &&
    !["exit", "gone", "carried"].includes(body.activity);
}

/** Reserve before walking. Directed tasks never enter the autonomous behaviour table. */
function startFocus(body: FigureState, event: Extract<FigureEvent, { type: "focusStart" }>, context: Context) {
  if (!canFocus(body)) return body;
  const { activity, sessionId } = event;
  const kind = focusKind(activity);
  for (const candidate of context.places ?? []) {
    if (candidate.kind !== kind || !candidate.for.includes("character")) continue;
    const area = approachArea(context.area, candidate);
    const spot = nearestFreePoint(area, candidate);
    // Check reachability now. The room may resize before the line ends.
    if (!context.still && context.canWalk !== false && (body.x !== spot.x || body.y !== spot.y) &&
        !findPath(area, body, spot)?.length) continue;
    return {
      ...settled(body), focus: { sessionId, activity }, place: { id: candidate.id, activity },
      flourish: undefined, pending: undefined, out: undefined,
    };
  }
  return body;
}

/**
 * A figure holding a place, each frame: at its place it follows the
 * place's spot (a resize moves it); on its way there, it heads for where
 * the spot is now. Its place gone, using it ends; on its way, it walks on
 * without one.
 */
function keepPlace(body: FigureState, context: Context, voice: Voice): FigureState {
  const place = context.places!.find((candidate) => candidate.id === body.place!.id);
  const using = body.activity === body.place!.activity;
  if (!place) {
    if (body.focus) return endFocus(body, context.area);
    const released = { ...body, place: undefined };
    return using
      ? next(released, context.area, context.random, context.canWalk ?? true,
          !!context.canSpring && !context.still, context.avoid, context.places)
      : released;
  }
  if (body.focus && voice.speaking > 0) return body;
  const area = approachArea(context.area, place);
  const spot = nearestFreePoint(area, place);
  const goal = destination(body) ?? body;
  if (using) return body.x === spot.x && body.y === spot.y ? body : { ...body, ...spot };
  if (body.focus && (context.still || context.canWalk === false || (body.x === spot.x && body.y === spot.y)))
    return beginAt({ ...body, ...spot }, body.place!, context.random);
  if (goal.x === spot.x && goal.y === spot.y) return body;
  const route = findPath(area, body, spot);
  if (body.focus && !route?.length) return endFocus(body, context.area);
  return follow(body, route);
}

/** Put down after a drag: standing still for a moment. */
function settled(body: FigureState): FigureState {
  return {
    ...body, activity: "idle", elapsed: 0, length: 1200, home: undefined,
    to: undefined, waypoints: undefined, clearing: false, place: undefined,
  };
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
  if (activity && activity !== body.activity && !body.pending && mayStart(body, activity, context)) {
    const out = context.still ? 0 : outOf(body, context);
    body = out > 0
      ? beginOut(body, { type: "start", activity }, out)
      : begin(body, activity, context.area, context.random, context.avoid, context.places);
  } else delete done.activity;
  if (started) done.activity = started;
  const kind = picked.flourish;
  if (kind && !body.flourish && !context.still && flourishRate("character", body.activity, kind) > 0)
    body = { ...body, flourish: { kind, elapsed: 0 } };
  else delete done.flourish;
  if (Object.keys(done).length) effects.push({ react: done });
  return { body, voice };
}

/**
 * Start the activity at a place reached on foot or by a drop.
 */
function beginAt(
  state: FigureState,
  place: NonNullable<FigureState["place"]>,
  random: () => number,
): FigureState {
  const { activity } = place;
  const lasts = BEHAVIOUR.character[activity]?.lasts ?? BEHAVIOUR.character.idle!.lasts!;
  return {
    ...state,
    activity,
    elapsed: 0,
    length: state.focus ? Infinity : between(random, lasts),
    to: undefined,
    waypoints: undefined,
    clearing: false,
    travelled: 0,
    pending: undefined,
    out: undefined,
    place,
  };
}

/**
 * Whether a bump or a click may start this activity now: only while the
 * figure goes about its own life, and only a free activity that needs no
 * place.
 */
function mayStart(body: FigureState, activity: Activity, context: Context): boolean {
  if (activity === "bounce" && (!context.canSpring || context.still)) return false;
  if (activity === "walk" && context.canWalk === false) return false;
  return (
    RULES.free.includes(body.activity) &&
    !body.pinned &&
    !body.clearing &&
    RULES.free.includes(activity) &&
    !BEHAVIOUR.character[activity]?.at
  );
}

/** How long an activity takes to get out of (a pose change); 0 for most. */
function outOf(body: FigureState, context: Context): number {
  if (body.length <= 0 || body.elapsed >= body.length) return 0;
  return rowOf(body.activity, context).out;
}
/**
 * Hold an event while the activity plays its `out`, shortened to at most
 * `INTERRUPT_OUT`; already partway out, it carries on from there.
 */
function beginOut(body: FigureState, event: FigureEvent, out: number): FigureState {
  const left = body.length - body.elapsed;
  const done = left < out ? 1 - left / out : 0;
  const shortened = Math.min(left, out, INTERRUPT_OUT);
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
  if (event.type === "focusEnd" || event.type === "focusInterrupt") {
    if (before.focus?.sessionId !== event.sessionId ||
        (before.pending?.type === "focusEnd" && event.type === "focusEnd"))
      return { ...figure, effects: [] };
    if (figure.voice.speaking)
      return { body: endFocus(before, context.area), voice: silent(), effects: ["hush"] };
    const out = event.type === "focusEnd" && !context.still ? Math.min(before.elapsed, outOf(before, context)) : 0;
    const body = out > 0
      ? { ...before, length: before.elapsed + out, out, pending: event }
      : endFocus(before, context.area);
    return { ...figure, body, effects: [] };
  }
  if (before.focus && !["tick", "resize", "exit", "reframe"].includes(event.type))
    return { ...figure, effects: [] };
  // A bump never replaces an event already waiting: the figure is busy.
  if (event.type === "meet" && before.pending) return { ...figure, effects: [] };
  const interrupts = !before.focus && INTERRUPTING.includes(event.type) && !context.still;
  if (interrupts && before.pending)
    return { ...figure, body: { ...before, pending: event }, effects: [] };
  let result = apply(figure, event, context);
  if (interrupts && result.body.activity !== before.activity) {
    const out = outOf(before, context);
    if (out > 0) result = { ...figure, body: beginOut(before, event, out), effects: [] };
  }
  let { body } = result;
  // A directed move or departure can interrupt a pull, even during a shortened out.
  if (body.pullFrom && (body.pending || body.activity !== before.activity || body.to !== before.to))
    body = { ...body, pullFrom: undefined };
  // One impulse per route change. Resizing or replacing a model only refits it.
  if (
    context.canSpring && !context.still && before.to !== body.to &&
    (event.type === "tick" || event.type === "pin" || event.type === "unpin" || event.type === "clear")
  )
    body = walkInertia(before, body);
  // A new activity starts afresh: no waiting event, no shortened `out`.
  if (body.activity !== before.activity && body.pending === before.pending)
    body = { ...body, pending: undefined, out: undefined };
  // And draws the number its face is picked with, if given by weight.
  if (body.activity !== before.activity) body = { ...body, roll: context.random() };
  // Focus also holds its place while speaking before departure.
  if (
    body.place && !body.focus &&
    (body.pinned ||
      body.clearing ||
      (body.activity !== "walk" && body.activity !== body.place.activity))
  )
    body = { ...body, place: undefined };
  // A disappearing place, exit or reframe can cancel the opening line.
  if (before.focus && !body.focus && result.voice.speaking)
    return { body, voice: silent(), effects: [...result.effects, "hush"] };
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
  // A rebound belongs to one picture, even when both looks have a base.
  const canSpring = !!context.canSpring && !context.still;
  const switched = event.type === "reframe" || (event.type === "resize" && event.modelChanged);
  if (!canSpring || switched) {
    if (body.activity === "bounce") body = settled(body);
    if (body.spring || body.pullFrom) body = { ...body, spring: undefined, pullFrom: undefined };
  }
  // A model switch or a removed base ends a free walk before its next step,
  // even when the figure is paused under the pointer.
  if (context.canWalk === false && body.activity === "walk" && !body.focus && !body.pinned && !body.clearing) {
    body = { ...settled(body), travelled: 0, flourish: undefined };
  }
  switch (event.type) {
    case "focusStart":
      body = startFocus(body, event, context);
      if (body.focus) {
        if (voice.speaking) effects.push("hush");
        if (voice.face) effects.push("resetFace");
        voice = { ...silent(), speaking: speechLength(event.opening) };
      }
      break;
    case "focusEnd":
    case "focusInterrupt":
      body = endFocus(body, context.area);
      break;
    case "tick": {
      // Hovering and speaking pause free activities, but a push still settles.
      if (!body.pullFrom && (body.spring || body.activity === "bounce"))
        body = { ...body, spring: advancePicture(body, event.dt) };
      // The voice and face count down whether or not the body moves.
      const speechDt = event.holdSpeech && !body.focus ? 0 : event.dt;
      if (voice.speaking > 0 && voice.speaking <= speechDt) effects.push("hush");
      if (voice.face > 0 && voice.face - event.dt <= 0) effects.push("resetFace");
      voice = {
        speaking: Math.max(0, voice.speaking - speechDt),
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
      // The pointer owns the picture until release. Freeze the feet and any hop too.
      if (body.pullFrom) break;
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
      const free = !body.focus && RULES.free.includes(body.activity) && !body.pinned;
      const paused =
        free && (context.held || (RULES.stillWhileSpeaking && voice.speaking > 0));
      // With reduced motion only appearing and disappearing run (a short fade).
      const arriving = body.activity === "enter" || body.activity === "exit";
      const hold = (context.still && !arriving) || body.activity === "carried" || paused;
      if (body.place && context.places) body = keepPlace(body, context, voice);
      if (figure.body.focus && !body.focus) break;
      if (body.focus && voice.speaking > 0) break;
      // Finish the bounce under a pointer or speech bubble, then wait on the floor.
      if (paused && body.activity === "bounce") {
        const elapsed = body.elapsed + event.dt;
        body = elapsed >= body.length ? settled(body) : { ...body, elapsed };
      } else if (!hold)
        body = stepFigure(
          body,
          body.focus ? event.dt - figure.voice.speaking : event.dt,
          context.area,
          context.random,
          context.avoid,
          context.canWalk,
          canSpring,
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
      if (body.pullFrom || NO_REACTION.includes(body.activity)) break;
      if (canSpring) body = { ...body, spring: pushPicture(body, FIGURE.push) };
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
      voice = { ...voice, face: event.lasts ?? RULES.expression, faceName: event.face };
      break;
    case "meet":
    case "start":
      // When a meeting ends, a picture without a base stays where it stood.
      if (event.type === "start" && event.activity === "walk" && context.canWalk === false && isMeeting(body.activity)) {
        body = settled(body);
        break;
      }
      if (!mayStart(body, event.activity, context)) break;
      body = begin(
        body,
        event.activity,
        context.area,
        context.random,
        context.avoid,
        context.places,
      );
      break;
    case "pin":
      if (body.activity === "exit" || body.activity === "gone") break;
      if (context.still)
        // No walking: it is simply there.
        body = {
          ...settled(body), ...nearestFreePoint(context.area, event.spot),
          pinned: true, activity: "stay",
        };
      // Still appearing: it comes over once it has.
      else if (body.activity === "enter" && body.elapsed < body.length)
        body = { ...body, pending: event };
      else body = pinFigure(body, event.spot, context.area);
      break;
    case "unpin":
      if (body.pending?.type === "pin") body = { ...body, pending: undefined };
      if (body.pinned) body = unpinFigure(body);
      break;
    case "clear":
      if (body.activity === "carried") break;
      body = clearOf(body, event.avoid, context.area, context.random);
      if (context.still && body.clearing) body = { ...settled(body), ...destination(body) };
      break;
    case "exit":
      if (body.activity === "exit" || body.activity === "gone") break;
      body = exitFigure(body.focus ? endFocus(body, context.area) : body, context.still);
      if (!context.still) effects.push("poof");
      break;
    case "recall":
      if (body.pending?.type === "exit") body = { ...body, pending: undefined };
      // Partway gone: it comes back from as far as it went.
      if (body.activity === "exit")
        body = { ...body, activity: "enter", elapsed: Math.max(0, body.length - body.elapsed) };
      break;
    case "resize": {
      if (body.activity === "carried" || body.activity === "gone") break;
      if (event.scale) {
        const { x, y } = event.scale;
        const goal = destination(body);
        body = {
          ...body, x: body.x * x, y: body.y * y,
          to: goal && { x: goal.x * x, y: goal.y * y }, waypoints: undefined,
        };
      }
      body = keepInside(body, context.area);
      if (body.focus && body.place && context.places) body = keepPlace(body, context, voice);
      break;
    }
    case "reframe":
      body = keepInside(body.focus ? endFocus(body, context.area) : settled(body), context.area);
      break;
    case "pull": {
      if (!canSpring || body.pending || !(RULES.free.includes(body.activity) || body.activity === "stay"))
        break;
      const pullFrom = body.pullFrom ?? body.spring ?? SPRING_REST;
      body = { ...body, pullFrom, spring: updateSpring(pullFrom, event) };
      break;
    }
    case "release": {
      if (!body.pullFrom) break;
      const spring = event.cancelled ? body.pullFrom : body.spring;
      body = { ...body, pullFrom: undefined, spring: spring === SPRING_REST ? undefined : spring };
      break;
    }
    case "grab": {
      if (!RULES.free.includes(body.activity) || body.pinned) break;
      const before = body.activity;
      body = {
        ...body,
        activity: "carried",
        elapsed: 0,
        to: undefined,
        waypoints: undefined,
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
      if (place && here) {
        const spot = nearestFreePoint(context.area, place);
        body = beginAt({ ...body, ...spot }, { id: place.id, activity: here }, context.random);
      }
      ({ body, voice } = applyReaction(body, voice, picked, context, effects, here));
      break;
    }
    case "return":
      if (body.activity !== "carried") break;
      body = keepInside({ ...settled(body), ...body.home }, context.area);
      break;
    case "appear":
      body = keepInside(
        {
          ...body, x: event.x, y: event.y, to: undefined, waypoints: undefined,
          facing: event.facing ?? body.facing,
        },
        context.area,
      );
      break;
  }
  return { body, voice, effects };
}
