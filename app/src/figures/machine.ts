// What each backstage figure does: the state machine. Pure; see ./index.ts.
//
// Each figure is a state machine with two layers side by side: the body
// (its activity, and a flourish played over it) and the voice and face (a
// line being said, a passing expression). Everything that happens to a figure is
// an event passed to `update`: time passing, a click, the card opening or
// closing, being sent away or called back, a resize. `update` returns the
// next state and the effects for the scene to carry out (react, hush, reset
// the face, remove). The rules live in `RULES` and in `update` only; how
// each activity looks is in ./motion.ts.

import { BOUNCE, FLOURISH_MOTION, MOTION } from "./motion";
import { isPortrait, type Area, type Stage } from "./room";
import { FIGURE_SIZE, sharedWidth } from "./size";
import { SPRING_REST, updateSpring, type SpringEvent, type SpringState } from "./spring";

/**
 * A kind of figure with its own tables (doc/BACKSTAGE_BEHAVIOUR.md §2.8):
 * the characters, and the room's cat (guide step 12).
 */
export type Species = "character" | "cat";

/**
 * What the body is doing (BACKSTAGE_BEHAVIOUR.md §2.8).
 * Free: "idle", "walk", "bounce", "sit", "lie", "sleep" (lying down), "doze"
 * (sitting, nodding).
 * Directed: "enter" and "exit", appearing and disappearing in a puff where
 * it stands (design §2.2); "stay", pinned beside the open card; "carried",
 * held by the pointer (a drag) until it is put down. End: "gone".
 * Place activities ("fill", "pet") and the cat's come with their steps.
 */
export type Activity =
  | "idle"
  | "walk"
  | "bounce"
  | "sit"
  | "lie"
  | "sleep"
  | "doze"
  | "enter"
  | "exit"
  | "stay"
  | "carried"
  | "gone";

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
    chance: 0.08,
    length: 1800,
    impulses: [
      { at: BOUNCE.takeoff, lean: 0.8, stretch: 2.5 },
      { at: BOUNCE.landing, lean: 0, stretch: -1.6 },
    ],
  },
  /** Appearing or disappearing in a puff; a plain fade with reduced motion. */
  puff: { length: 400, still: 150 },
  idle: [1800, 5200],
  sleep: [6000, 14000],
  doze: [4000, 9000],
  /**
   * How likely each next activity is after one ends (the old hop share
   * spread over the rest; sleep's split with doze). Replaced by the
   * behaviour table in guide step 9.
   */
  chances: { walk: 0.62, idle: 0.31, sleep: 0.04, doze: 0.03 },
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
  /** Motion of the current picture relative to its base, absent at rest. */
  spring?: SpringState;
  /** Spring at the start of a pull. Pointer travel is measured from that instant. */
  pullFrom?: SpringState;
  /** A flourish playing over the activity, and how far through it is. */
  flourish?: { kind: Flourish; elapsed: number };
  /**
   * An event waiting for the activity's shortened `out` to end (an
   * interruption), and that `out`'s length (./motion.ts reads it).
   */
  pending?: FigureEvent;
  out?: number;
}

/**
 * Which flourishes each activity allows, and how often (per second).
 * Moves into the behaviour table in guide step 9.
 */
export const FLOURISHES: Partial<Record<Activity, Partial<Record<Flourish, number>>>> = {
  idle: { hop: 1 / 50 },
  walk: { hop: 1 / 120 },
};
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
  const pinned: [number, number][] = avoid
    ? [[avoid.x - avoid.radius, avoid.x + avoid.radius]]
    : [];
  const hidden = footprints
    .filter((footprint) => footprint.top <= y && y <= footprint.bottom)
    .map((footprint): [number, number] => [footprint.left, footprint.right]);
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
    length: between(random, FIGURE.idle),
  };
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

/** What comes after an activity ends: chosen by `FIGURE.chances`. */
function next(
  state: FigureState,
  area: Area,
  random: () => number,
  canWalk: boolean,
  canSpring: boolean,
  avoid?: Avoid,
  footprints: readonly Area[] = [],
): FigureState {
  // A pinned figure that arrived, or landed, stays.
  if (state.pinned)
    return { ...state, activity: "stay", elapsed: 0, length: 0, to: undefined };
  const { walk, idle, sleep } = FIGURE.chances;
  // Skip the walk interval while preserving the other activities' relative weights.
  const roll = canWalk ? random() : walk + random() * (1 - walk);
  const base = {
    ...state,
    elapsed: 0,
    to: undefined,
    clearing: false,
    travelled: 0,
    pending: undefined,
    out: undefined,
  };
  if (roll < walk) {
    const to = pointIn(area, random, avoid, footprints);
    return {
      ...base,
      activity: "walk",
      length: 0,
      to,
      facing: to.x < state.x ? -1 : 1,
    };
  }
  if (roll < walk + idle) {
    // Split the idle interval only for pictures on a base. No consecutive bounces.
    const bounce = FIGURE.bounce;
    if (canSpring && state.activity !== "bounce" && roll >= walk + idle - bounce.chance) {
      return { ...base, activity: "bounce", length: bounce.length };
    }
    return { ...base, activity: "idle", length: between(random, FIGURE.idle) };
  }
  if (roll < walk + idle + sleep)
    return { ...base, activity: "sleep", length: between(random, FIGURE.sleep) };
  return { ...base, activity: "doze", length: between(random, FIGURE.doze) };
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
  canWalk = true,
  canSpring = false,
): FigureState {
  if (state.activity === "gone" || state.activity === "stay") return state;
  if (state.activity === "walk" && state.to) {
    const dx = state.to.x - state.x,
      dy = state.to.y - state.y;
    const distance = Math.hypot(dx, dy);
    // Coming over to the open card, or making room for it, is brisk.
    const travel = (walkSpeed(state) * dt) / 1000;
    if (distance <= travel)
      return next({ ...state, ...state.to }, area, random, canWalk, canSpring, avoid, footprints);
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
      : next(state, area, random, canWalk, canSpring, avoid, footprints);
  return { ...state, elapsed };
}

export type Reaction = "line" | "expression" | "motion" | "switch";
/**
 * What a click on a figure does: an off-stage line (always possible: 「……」
 * without lines), an expression or a motion the model offers, or a switch
 * to another checked model. Equal chances among what is possible.
 */
export function pickReaction(
  can: { expression: boolean; motion: boolean; switch: boolean },
  random: () => number,
): Reaction {
  const options: Reaction[] = ["line"];
  if (can.expression) options.push("expression");
  if (can.motion) options.push("motion");
  if (can.switch) options.push("switch");
  return options[Math.floor(random() * options.length)]!;
}

// ---- The state machine -------------------------------------------------

/** Rules that decide how a figure answers events. Switches, so they can be tuned. */
export const RULES = {
  /** Activities in which a click gets no reaction. */
  deaf: ["exit", "gone", "carried"] as readonly Activity[],
  /** A click wakes a sleeping figure. Off: it reacts while asleep. */
  clickWakes: false,
  /**
   * A figure going about its own life pauses while it speaks and while the
   * pointer or keyboard focus is on it (UI_IMPLEMENTATION_V2 "Half-body
   * models"). Walks to the card, departures and drops carry on.
   */
  stillWhileSpeaking: true,
  free: ["idle", "walk", "bounce", "sit", "lie", "sleep", "doze"] as readonly Activity[],
  /** How long a passing expression lasts. */
  expression: 3000,
  /** How long a line stays: a base, a little per character, a ceiling. */
  speech: { base: 2500, perCharacter: 120, max: 8000 },
} as const;

/** The voice and face layer: time left on a line and on an expression. */
export interface Voice {
  speaking: number;
  face: number;
}
export const silent = (): Voice => ({ speaking: 0, face: 0 });

/** Everything that can happen to a figure. */
export type FigureEvent =
  /** Time passed. */
  | { type: "tick"; dt: number; holdSpeech?: boolean }
  /** The user clicked the figure (or pressed Enter on it). */
  | { type: "click" }
  /** Its reaction is a line: it speaks for a while. */
  | { type: "say"; text: string }
  /** Its reaction is an expression: it passes after a while. */
  | { type: "express" }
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
  /** A drag picked it up (only a figure going about its own life). */
  | { type: "grab" }
  /** Carried to this place (a half body only along its line). */
  | { type: "carry"; x: number; y: number }
  /** Put down where it is, kept inside its area. */
  | { type: "put" }
  /** The drag was cancelled, or ended on the lantern: back where it was. */
  | { type: "return" };

/** What the scene carries out after an event. */
export type FigureEffect =
  /** React to the click: a line, an expression, a motion or another model. */
  | "react"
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
  /** Free walks only. The card can still position the figure or move it aside. */
  canWalk: boolean;
  /** The current model has a spring-capable base. */
  canSpring: boolean;
  /** A place kept clear while another figure is pinned there. */
  avoid?: Avoid;
  /** Where the furniture would hide its feet (none for a half body). */
  footprints?: readonly Area[];
  /** The pointer or keyboard focus is on the figure. */
  held?: boolean;
}

/**
 * A flourish plays to its end; a new one may start at any moment of an
 * activity that allows it, at its rate per second, whatever the frame rate.
 * Not while still, held or speaking, nor on the way to the card or making
 * room for it.
 */
function flourishes(
  body: FigureState,
  dt: number,
  context: Context,
  paused: boolean,
): FigureState {
  if (body.flourish) {
    const { kind } = body.flourish;
    const elapsed = body.flourish.elapsed + dt;
    return {
      ...body,
      flourish: elapsed >= FLOURISH_MOTION[kind].length ? undefined : { kind, elapsed },
    };
  }
  if (context.still || paused || body.pinned || body.clearing) return body;
  for (const [kind, rate] of Object.entries(FLOURISHES[body.activity] ?? {}))
    if (context.random() < 1 - Math.exp((-rate! * dt) / 1000))
      return { ...body, flourish: { kind: kind as Flourish, elapsed: 0 } };
  return body;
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
const INTERRUPTING: readonly FigureEvent["type"][] = ["pin", "exit", "clear"];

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
  const interrupts = INTERRUPTING.includes(event.type) && !context.still;
  if (interrupts && before.pending)
    return { ...figure, body: { ...before, pending: event }, effects: [] };
  let result = apply(figure, event, context);
  if (interrupts && result.body.activity !== before.activity && outOf(before) > 0)
    result = { ...figure, body: beginOut(before, event), effects: [] };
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
  // A flourish ends where the new activity does not allow it.
  if (body.flourish && (context.still || !FLOURISHES[body.activity]?.[body.flourish.kind]))
    body = { ...body, flourish: undefined };
  return { ...result, body };
}

function apply(figure: Figure, event: FigureEvent, context: Context): Result {
  let { body, voice } = figure;
  const effects: FigureEffect[] = [];
  // A rebound belongs to one picture, even when both looks have a base.
  const canSpring = context.canSpring && !context.still;
  const switched = event.type === "reframe" || (event.type === "resize" && event.modelChanged);
  if (!canSpring || switched) {
    if (body.activity === "bounce") body = settled(body);
    if (body.spring || body.pullFrom) body = { ...body, spring: undefined, pullFrom: undefined };
  }
  // A model switch or a removed base ends a free walk before its next step,
  // even when the figure is paused under the pointer.
  if (!context.canWalk && body.activity === "walk" && !body.pinned && !body.clearing) {
    body = { ...settled(body), to: undefined, travelled: 0, flourish: undefined };
  }
  const moving = ["walk", "gone", "carried"].includes(body.activity);
  switch (event.type) {
    case "tick": {
      // Hovering and speaking pause free activities, but a push still settles.
      if (!body.pullFrom && (body.spring || body.activity === "bounce"))
        body = { ...body, spring: advancePicture(body, event.dt) };
      // The voice and face count down whether or not the body moves.
      const speechDt = event.holdSpeech ? 0 : event.dt;
      if (voice.speaking > 0 && voice.speaking <= speechDt) effects.push("hush");
      if (voice.face > 0 && voice.face - event.dt <= 0) effects.push("resetFace");
      voice = {
        speaking: Math.max(0, voice.speaking - speechDt),
        face: Math.max(0, voice.face - event.dt),
      };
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
      const free = RULES.free.includes(body.activity) && !body.pinned;
      const paused =
        free && (context.held || (RULES.stillWhileSpeaking && voice.speaking > 0));
      // With reduced motion only appearing and disappearing run (a short fade).
      const arriving = body.activity === "enter" || body.activity === "exit";
      const hold = (context.still && !arriving) || body.activity === "carried" || paused;
      // Finish the bounce under a pointer or speech bubble, then wait on the floor.
      if (paused && body.activity === "bounce") {
        const elapsed = body.elapsed + event.dt;
        body = elapsed >= body.length ? settled(body) : { ...body, elapsed };
      } else if (!hold)
        body = stepFigure(
          body,
          event.dt,
          context.area,
          context.random,
          context.avoid,
          context.footprints,
          context.canWalk,
          canSpring,
        );
      // Carried: only its clock runs (the sway).
      if (body.activity === "carried" && !context.still)
        body = { ...body, elapsed: body.elapsed + event.dt };
      body = flourishes(body, event.dt, context, paused);
      if (body.activity === "gone") effects.push("gone");
      break;
    }
    case "click":
      if (body.pullFrom || RULES.deaf.includes(body.activity)) break;
      if (canSpring) body = { ...body, spring: pushPicture(body, FIGURE.push) };
      if (body.activity === "sleep" && RULES.clickWakes)
        body = { ...body, activity: "idle", elapsed: 0, length: 800 };
      effects.push("react");
      break;
    case "say":
      voice = { ...voice, speaking: speechLength(event.text) };
      break;
    case "express":
      voice = { ...voice, face: RULES.expression };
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
      if (event.scale && body.activity !== "carried" && body.activity !== "gone") {
        const { x, y } = event.scale;
        body = keepInside({
          ...body,
          x: body.x * x,
          y: body.y * y,
          to: body.to && { x: body.to.x * x, y: body.to.y * y },
        }, context.area);
        break;
      }
      // Figures walking in or off may be outside the area for now.
      if (!moving) body = keepInside(body, context.area);
      break;
    case "reframe":
      body = keepInside({ ...body, to: undefined, activity: "idle" }, context.area);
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
    case "grab":
      if (!RULES.free.includes(body.activity) || body.pinned) break;
      body = {
        ...body,
        activity: "carried",
        elapsed: 0,
        to: undefined,
        home: { x: body.x, y: body.y },
      };
      break;
    case "carry":
      if (body.activity !== "carried") break;
      // A half body stays on its line, behind its furniture.
      body =
        context.area.top === context.area.bottom
          ? keepInside({ ...body, x: event.x }, context.area)
          : { ...body, x: event.x, y: event.y };
      break;
    case "put":
      if (body.activity !== "carried") break;
      body = keepInside(settled(body), context.area);
      break;
    case "return":
      if (body.activity !== "carried") break;
      body = keepInside({ ...settled(body), ...body.home }, context.area);
      break;
  }
  return { body, voice, effects };
}
