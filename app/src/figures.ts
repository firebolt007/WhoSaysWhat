// Backstage figures (doc/CHARACTER_PAGE_V2.md §3): how big each one is and
// what it does next. Pure: the scene (home/scene.ts) draws what these decide.
// Randomness comes in as a function, so tests can repeat a walk. Distances
// are in scene pixels, times in milliseconds. The numbers are provisional.

/** "leave": walking off the side (gone on stage, or unchecked); then "gone". */
export type Activity = "idle" | "walk" | "hop" | "sleep" | "leave" | "gone";

export const FIGURE = {
  /** Target width: a share of the scene's width, within these bounds. */
  width: { share: 0.085, min: 64, max: 140, margin: 0.2 },
  /** Height band: at most this share of the scene's height. */
  height: { maxShare: 0.42, minOfWidth: 0.7 },
  /** Walking speed; leaving is faster. */
  speed: 42,
  leaveSpeed: 160,
  /** How far beyond the scene's edge a figure enters from or leaves to. */
  offstage: 80,
  idle: [1800, 5200],
  sleep: [6000, 14000],
  hop: { length: 480, height: 18 },
  /** How likely each next activity is after one ends. */
  chances: { walk: 0.55, idle: 0.27, hop: 0.12, sleep: 0.06 },
  /** A sleeper leans this far (radians). */
  lean: 0.14,
} as const;

/**
 * Where figures stand: whole bodies roam the floor; half bodies keep to the
 * line behind the obstacle, which hides where they are cut off.
 */
export interface Stage {
  width: number;
  height: number;
}
export interface Area {
  left: number;
  right: number;
  /** Feet between these heights (equal for the obstacle line). */
  top: number;
  bottom: number;
}
export function areas(stage: Stage): { floor: Area; band: Area; obstacle: { top: number; bottom: number } } {
  const side = Math.min(stage.width * 0.08, 120);
  const line = stage.height * 0.56;
  return {
    floor: {
      left: side,
      right: stage.width - side,
      top: stage.height * 0.7,
      bottom: stage.height * 0.94,
    },
    band: { left: side, right: stage.width - side, top: line, bottom: line },
    // The obstacle covers the line, so a half body's cut is behind it.
    obstacle: { top: line - stage.height * 0.04, bottom: line + stage.height * 0.03 },
  };
}

/**
 * A figure's scale: its drawing is fitted to a shared width, then kept
 * inside the height band. Too tall shrinks (narrower than the width is
 * fine); too short grows, but never wider than the width's margin allows.
 */
export function figureScale(
  drawing: { width: number; height: number },
  stage: Stage,
): number {
  const w = FIGURE.width;
  const target = Math.min(w.max, Math.max(w.min, stage.width * w.share));
  const maxHeight = stage.height * FIGURE.height.maxShare;
  const minHeight = Math.min(maxHeight, target * FIGURE.height.minOfWidth);
  let scale = target / drawing.width;
  if (drawing.height * scale > maxHeight) scale = maxHeight / drawing.height;
  else if (drawing.height * scale < minHeight)
    scale = Math.min(
      minHeight / drawing.height,
      (target * (1 + w.margin)) / drawing.width,
    );
  return scale;
}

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
}

const between = (random: () => number, [low, high]: readonly [number, number]) =>
  low + random() * (high - low);
const pointIn = (area: Area, random: () => number) => ({
  x: between(random, [area.left, area.right]),
  y: between(random, [area.top, area.bottom]),
});

/** A new figure: somewhere in its area, idling. */
export function placeFigure(area: Area, random: () => number): FigureState {
  const { x, y } = pointIn(area, random);
  return {
    x,
    y,
    facing: random() < 0.5 ? -1 : 1,
    activity: "idle",
    elapsed: 0,
    length: between(random, FIGURE.idle),
  };
}

/** A figure arriving during the visit: it walks in from a side. */
export function enterFigure(
  area: Area,
  stage: Stage,
  random: () => number,
): FigureState {
  const left = random() < 0.5;
  const to = pointIn(area, random);
  return {
    x: left ? -FIGURE.offstage : stage.width + FIGURE.offstage,
    y: to.y,
    facing: left ? 1 : -1,
    activity: "walk",
    elapsed: 0,
    length: 0,
    to,
  };
}

/** A figure leaving: it walks off by the nearer side, then is gone. */
export function leaveFigure(state: FigureState, stage: Stage): FigureState {
  const left = state.x < stage.width / 2;
  return {
    ...state,
    activity: "leave",
    elapsed: 0,
    length: 0,
    facing: left ? -1 : 1,
    to: {
      x: left ? -FIGURE.offstage : stage.width + FIGURE.offstage,
      y: state.y,
    },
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

/** What comes after an activity ends: chosen by `FIGURE.chances`. */
function next(state: FigureState, area: Area, random: () => number): FigureState {
  const roll = random();
  const { walk, idle, hop } = FIGURE.chances;
  const base = { ...state, elapsed: 0, to: undefined };
  if (roll < walk) {
    const to = pointIn(area, random);
    return {
      ...base,
      activity: "walk",
      length: 0,
      to,
      facing: to.x < state.x ? -1 : 1,
    };
  }
  if (roll < walk + idle)
    return { ...base, activity: "idle", length: between(random, FIGURE.idle) };
  if (roll < walk + idle + hop)
    return { ...base, activity: "hop", length: FIGURE.hop.length };
  return { ...base, activity: "sleep", length: between(random, FIGURE.sleep) };
}

/** Advance a figure by `dt` milliseconds. */
export function stepFigure(
  state: FigureState,
  dt: number,
  area: Area,
  random: () => number,
): FigureState {
  if (state.activity === "gone") return state;
  if ((state.activity === "walk" || state.activity === "leave") && state.to) {
    const leaving = state.activity === "leave";
    const dx = state.to.x - state.x,
      dy = state.to.y - state.y;
    const distance = Math.hypot(dx, dy);
    const travel =
      ((leaving ? FIGURE.leaveSpeed : FIGURE.speed) * dt) / 1000;
    if (distance <= travel)
      return leaving
        ? { ...state, ...state.to, activity: "gone" }
        : next({ ...state, ...state.to }, area, random);
    return {
      ...state,
      x: state.x + (dx / distance) * travel,
      y: state.y + (dy / distance) * travel,
      elapsed: state.elapsed + dt,
    };
  }
  const elapsed = state.elapsed + dt;
  if (elapsed >= state.length) return next(state, area, random);
  return { ...state, elapsed };
}

/** How high a hopping figure is off the ground. */
export function lift(state: FigureState): number {
  if (state.activity !== "hop") return 0;
  const t = Math.min(1, state.elapsed / state.length);
  return Math.sin(t * Math.PI) * FIGURE.hop.height;
}
/** How far a sleeping figure leans, eased in and out. */
export function lean(state: FigureState): number {
  if (state.activity !== "sleep") return 0;
  const ease = Math.min(1, state.elapsed / 600, (state.length - state.elapsed) / 600);
  return FIGURE.lean * Math.max(0, ease) * state.facing;
}
