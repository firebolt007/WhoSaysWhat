// Backstage figures (doc/CHARACTER_PAGE_V2.md §3): how big each one is and
// what it does. Pure: the scene (home/scene.ts) draws what these decide.
// Randomness comes in as a function, so tests can repeat a walk. Distances
// are in scene pixels, times in milliseconds. The numbers are provisional.
//
// Each figure is a state machine with two layers side by side: the body
// (idle, walk, hop, sleep, leave, stay, drop) and the voice and face (a line
// being said, a passing expression). Everything that happens to a figure is
// an event passed to `update`: time passing, a click, the card opening or
// closing, being sent away or called back, a resize. `update` returns the
// next state and the effects for the scene to carry out (react, hush, reset
// the face, remove). The rules live in `RULES` and in `update` only.

/**
 * "leave": walking off the side (gone on stage, or unchecked); then "gone".
 * "stay": pinned beside the open card; "drop": a new character falls in.
 * "carried": held by the pointer (a drag), until it is put down.
 */
export type Activity =
  | "idle"
  | "walk"
  | "hop"
  | "sleep"
  | "leave"
  | "gone"
  | "stay"
  | "drop"
  | "carried";

export const FIGURE = {
  /** Target width: a share of the scene's width, within these bounds. */
  width: { share: 0.085, min: 64, max: 140, margin: 0.2 },
  /**
   * Height band: at most this share of the scene's height (before the
   * room's 112%), so a resting figure's head stays below the door's rail.
   */
  height: { maxShare: 0.2, minOfWidth: 0.7 },
  /** Walking speed; leaving and coming to the card are faster. */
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
  /**
   * The open card (style.css .sliding-door.carded): the door's exposed strip
   * (cqw, wide and portrait) plus min(87cqw, clamp(340px, 27cqw, 430px)),
   * and the gap kept to it.
   */
  card: { lip: { wide: 5.7, portrait: 9.5 }, gap: 36 },
  /** Others keep this many shared widths away from a pinned figure. */
  clearance: 1.4,
  /** A new character's fall. */
  drop: { length: 750 },
} as const;

/**
 * The room (doc/UI_IMPLEMENTATION_V2.md "Character page" and "Half-body
 * models"), in shares of the scene. Whole bodies stand on the floor in the
 * lower part of the scene, their heads below the sliding door's lower rail.
 * Half bodies stand behind the folding screen (the first, third…) and the
 * low table (the second, fourth…), which hide where they are cut off.
 */
export const ROOM = {
  /** Backstage figures are drawn at 112% of their base size. */
  scale: 1.12,
  /** A resting head stays below this (the door's lower rail). */
  rail: 0.65,
  /** The nearest feet. */
  front: 0.98,
  /** Each side of the floor kept free. */
  side: { share: 0.08, max: 120 },
  /** A half body fits within these shares of the room (112% included). */
  half: {
    wide: { width: 0.1254, height: 0.1747 },
    portrait: { width: 0.2307, height: 0.1568 },
    /** At most this share of its own slot's width. */
    slot: 0.9,
  },
  /** Scenes up to this height use the portrait's lower height limit. */
  short: 370,
  /**
   * Left, top, width, height; the stretch a portrait walks along (shares
   * of the piece's width). The screen's long leaf slopes (svg units of
   * scenery/byobu.svg, 400 × 170): its edge runs from y 52 at the hinge
   * (x 94) to y 0 at x 394, and the cut is buried 9 units below it. The
   * table's cut sits 18% down, inside its solid top.
   */
  screen: {
    wide: [-0.046, 0.795, 0.35, 0.164],
    portrait: [-0.046, 0.795, 0.435, 0.118],
    walk: [0.26, 0.96],
  },
  table: {
    wide: [0.746, 0.748, 0.216, 0.08],
    portrait: [0.64, 0.748, 0.337, 0.072],
    walk: [0.105, 0.87],
    cut: 0.18,
  },
} as const;

/** The scene's size, in pixels. */
export interface Stage {
  width: number;
  height: number;
}
export interface Area {
  left: number;
  right: number;
  /** Feet between these heights (equal for a half body's line). */
  top: number;
  bottom: number;
}

/** The portrait composition: ≤660px portrait, or 9:10 and narrower. */
export function isPortrait(stage: Stage): boolean {
  return (
    (stage.width <= 660 && stage.height >= stage.width) ||
    stage.width / stage.height <= 0.9
  );
}

/**
 * Where whole bodies stand. A figure of this height keeps its head below
 * the rail, so a tall one stands nearer the front.
 */
export function areas(stage: Stage, height = 0): { floor: Area } {
  const side = Math.min(stage.width * ROOM.side.share, ROOM.side.max);
  const bottom = stage.height * ROOM.front;
  return {
    floor: {
      left: side,
      right: stage.width - side,
      top: Math.min(bottom, stage.height * ROOM.rail + height),
      bottom,
    },
  };
}

/** A piece of indoor furniture, in scene pixels. */
export interface Piece {
  kind: "screen" | "table";
  left: number;
  top: number;
  width: number;
  height: number;
  /** Where portraits walk: from and to, in pixels. */
  from: number;
  to: number;
}

/** The furniture for this many half bodies: the screen, then the table. */
export function furniture(stage: Stage, halves: number): Piece[] {
  const shape = isPortrait(stage) ? "portrait" : "wide";
  return (["screen", "table"] as const)
    .slice(0, Math.min(2, halves))
    .map((kind) => {
      const [l, t, w, h] = ROOM[kind][shape];
      const [from, to] = ROOM[kind].walk;
      const left = l * stage.width;
      const width = w * stage.width;
      return {
        kind,
        left,
        top: t * stage.height,
        width,
        height: h * stage.height,
        from: left + width * from,
        to: left + width * to,
      };
    });
}

/** How big a half body may be: a share of the room's width and height. */
export function halfLimit(stage: Stage): { width: number; height: number } {
  const limit = isPortrait(stage) ? ROOM.half.portrait : ROOM.half.wide;
  const height =
    stage.height <= ROOM.short ? ROOM.half.portrait.height : limit.height;
  return { width: limit.width * stage.width, height: height * stage.height };
}

/**
 * Where the n-th half body stands: its piece (alternating), its share of
 * that piece's walk, the widest it may be there, and its line.
 */
export interface HalfSlot {
  piece: Piece;
  area: Area;
  width: number;
}
export function halfSlots(stage: Stage, count: number): HalfSlot[] {
  const pieces = furniture(stage, count);
  const limit = halfLimit(stage);
  return Array.from({ length: count }, (_, i) => {
    const piece = pieces[i % 2]!;
    const sharing = Math.ceil((count - (i % 2)) / 2);
    const k = Math.floor(i / 2);
    const share = (piece.to - piece.from) / sharing;
    const width = Math.min(limit.width, share * ROOM.half.slot);
    const start = piece.from + k * share;
    let left = start + width / 2;
    let right = start + share - width / 2;
    if (left > right) left = right = start + share / 2;
    const y = cutAt(piece, (left + right) / 2, width);
    return { piece, area: { left, right, top: y, bottom: y }, width };
  });
}

/**
 * Where a portrait of this width, centred at x, is cut off: behind the
 * screen, just below the sloping edge of the long leaf at its left side;
 * behind the table, inside the top.
 */
export function cutAt(piece: Piece, x: number, width: number): number {
  if (piece.kind === "table") return piece.top + piece.height * ROOM.table.cut;
  const edge = (x - width / 2 - piece.left) / piece.width;
  const units = Math.min(52, Math.max(0, 52 - ((400 * edge - 94) * 52) / 300)) + 9;
  return piece.top + (piece.height * units) / 170;
}

/** A half body's scale: within its slot's width and the height limit. */
export function halfScale(
  drawing: { width: number; height: number },
  stage: Stage,
  width: number,
): number {
  return Math.min(
    width / drawing.width,
    halfLimit(stage).height / drawing.height,
  );
}

/**
 * A whole body's scale: its drawing is fitted to the shared width (× 112%),
 * then kept inside the height band. Too tall shrinks (narrower than the width is
 * fine); too short grows, but never wider than the width's margin allows.
 */
export function figureScale(
  drawing: { width: number; height: number },
  stage: Stage,
): number {
  const w = FIGURE.width;
  const target = sharedWidth(stage) * ROOM.scale;
  const maxHeight = stage.height * FIGURE.height.maxShare * ROOM.scale;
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
  /** Pinned beside the open card: it walks there and stays. */
  pinned?: boolean;
  /** Making room for a pinned figure: a brisk walk. */
  clearing?: boolean;
  /** How far above its spot a dropping figure starts. */
  fall?: number;
  /** Where a carried figure was picked up (a cancelled drag returns it). */
  home?: { x: number; y: number };
}

/** The shared width figures are sized to (see `figureScale`). */
export function sharedWidth(stage: Stage): number {
  const w = FIGURE.width;
  return Math.min(w.max, Math.max(w.min, stage.width * w.share));
}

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
/** A new character falls onto the spot and stays there (its card is open). */
export function dropFigure(
  spot: { x: number; y: number },
  stage: Stage,
): FigureState {
  return {
    x: spot.x,
    y: spot.y,
    facing: 1,
    activity: "drop",
    elapsed: 0,
    length: FIGURE.drop.length,
    pinned: true,
    fall: spot.y + stage.height * 0.2,
  };
}
/** A figure too near a pinned one walks clear of it. */
export function clearOf(
  state: FigureState,
  avoid: Avoid,
  area: Area,
  random: () => number,
): FigureState {
  if (state.pinned || ["leave", "gone", "drop"].includes(state.activity))
    return state;
  const near = (x: number) => Math.abs(x - avoid.x) < avoid.radius;
  if (!near(state.x) && !(state.to && near(state.to.x))) return state;
  const to = pointIn(area, random, avoid);
  return {
    ...state,
    activity: "walk",
    elapsed: 0,
    length: 0,
    to,
    clearing: true,
    facing: to.x < state.x ? -1 : 1,
  };
}

const between = (random: () => number, [low, high]: readonly [number, number]) =>
  low + random() * (high - low);
/** A random point in an area, outside the avoided place when there is room. */
function pointIn(
  area: Area,
  random: () => number,
  avoid?: Avoid,
): { x: number; y: number } {
  const y = between(random, [area.top, area.bottom]);
  if (!avoid) return { x: between(random, [area.left, area.right]), y };
  // The free stretches either side of the avoided place.
  const stretches = [
    [area.left, Math.min(area.right, avoid.x - avoid.radius)],
    [Math.max(area.left, avoid.x + avoid.radius), area.right],
  ].filter(([low, high]) => high! > low!) as [number, number][];
  const total = stretches.reduce((sum, [low, high]) => sum + high - low, 0);
  if (!total) return { x: between(random, [area.left, area.right]), y };
  let at = random() * total;
  for (const [low, high] of stretches) {
    if (at <= high - low) return { x: low + at, y };
    at -= high - low;
  }
  return { x: stretches.at(-1)![1], y };
}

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
function next(
  state: FigureState,
  area: Area,
  random: () => number,
  avoid?: Avoid,
): FigureState {
  // A pinned figure that arrived, or landed, stays.
  if (state.pinned)
    return { ...state, activity: "stay", elapsed: 0, length: 0, to: undefined };
  const roll = random();
  const { walk, idle, hop } = FIGURE.chances;
  const base = { ...state, elapsed: 0, to: undefined, clearing: false };
  if (roll < walk) {
    const to = pointIn(area, random, avoid);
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

/**
 * Advance a figure by `dt` milliseconds. `avoid`: a place kept clear while
 * another figure is pinned there.
 */
export function stepFigure(
  state: FigureState,
  dt: number,
  area: Area,
  random: () => number,
  avoid?: Avoid,
): FigureState {
  if (state.activity === "gone" || state.activity === "stay") return state;
  if ((state.activity === "walk" || state.activity === "leave") && state.to) {
    const leaving = state.activity === "leave";
    const dx = state.to.x - state.x,
      dy = state.to.y - state.y;
    const distance = Math.hypot(dx, dy);
    // Leaving, or coming over to the open card, is brisk.
    const travel =
      ((leaving || state.pinned || state.clearing
        ? FIGURE.leaveSpeed
        : FIGURE.speed) *
        dt) /
      1000;
    if (distance <= travel)
      return leaving
        ? { ...state, ...state.to, activity: "gone" }
        : next({ ...state, ...state.to }, area, random, avoid);
    return {
      ...state,
      x: state.x + (dx / distance) * travel,
      y: state.y + (dy / distance) * travel,
      elapsed: state.elapsed + dt,
    };
  }
  const elapsed = state.elapsed + dt;
  if (elapsed >= state.length) return next(state, area, random, avoid);
  return { ...state, elapsed };
}

/** How high a figure is off the ground: hopping, or falling in. */
export function lift(state: FigureState): number {
  if (state.activity === "drop") {
    const t = Math.min(1, state.elapsed / state.length);
    return (state.fall ?? 0) * (1 - bounce(t));
  }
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

/** An ease that lands with a small bounce. */
function bounce(t: number): number {
  const n = 7.5625,
    d = 2.75;
  if (t < 1 / d) return n * t * t;
  if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
  if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
  return n * (t -= 2.625 / d) * t + 0.984375;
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
  deaf: ["leave", "gone", "carried"] as readonly Activity[],
  /** A click wakes a sleeping figure. Off: it reacts while asleep. */
  clickWakes: false,
  /**
   * A figure going about its own life pauses while it speaks and while the
   * pointer or keyboard focus is on it (UI_IMPLEMENTATION_V2 "Half-body
   * models"). Walks to the card, departures and drops carry on.
   */
  stillWhileSpeaking: true,
  free: ["idle", "walk", "hop", "sleep"] as readonly Activity[],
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
  | { type: "tick"; dt: number }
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
  /** It no longer belongs on the veranda: it walks off. */
  | { type: "leave"; stage: Stage }
  /** Called back while it was leaving: it turns round. */
  | { type: "recall" }
  /** The scene changed size. */
  | { type: "resize" }
  /** Its new model has another framing: it moves to the other area. */
  | { type: "reframe" }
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
  /** It walked off (or leaves at once): remove it. */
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
  /** The pointer or keyboard focus is on the figure. */
  held?: boolean;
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

/**
 * The state machine: a figure (body and voice) and an event in, the next
 * figure and its effects out.
 */
export function update(
  figure: { body: FigureState; voice: Voice },
  event: FigureEvent,
  context: Context,
): { body: FigureState; voice: Voice; effects: FigureEffect[] } {
  let { body, voice } = figure;
  const effects: FigureEffect[] = [];
  const moving = ["walk", "leave", "gone", "drop", "carried"].includes(body.activity);
  switch (event.type) {
    case "tick": {
      // The voice and face count down whether or not the body moves.
      if (voice.speaking > 0 && voice.speaking - event.dt <= 0) effects.push("hush");
      if (voice.face > 0 && voice.face - event.dt <= 0) effects.push("resetFace");
      voice = {
        speaking: Math.max(0, voice.speaking - event.dt),
        face: Math.max(0, voice.face - event.dt),
      };
      const free = RULES.free.includes(body.activity) && !body.pinned;
      const hold =
        context.still ||
        body.activity === "carried" ||
        (free &&
          (context.held ||
            (RULES.stillWhileSpeaking && voice.speaking > 0)));
      if (!hold)
        body = stepFigure(body, event.dt, context.area, context.random, context.avoid);
      if (body.activity === "gone") effects.push("gone");
      break;
    }
    case "click":
      if (RULES.deaf.includes(body.activity)) break;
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
      if (body.activity === "leave" || body.activity === "gone") break;
      if (context.still)
        // No walking: it is simply there.
        body = { ...body, ...event.spot, pinned: true, activity: "stay", to: undefined };
      else if (body.activity === "drop") body = { ...body, pinned: true };
      else body = pinFigure(body, event.spot);
      break;
    case "unpin":
      if (body.pinned) body = unpinFigure(body);
      break;
    case "clear":
      if (body.activity === "carried") break;
      body = clearOf(body, event.avoid, context.area, context.random);
      break;
    case "leave":
      if (context.still) effects.push("gone");
      else if (body.activity !== "leave" && body.activity !== "gone")
        body = leaveFigure(body, event.stage);
      break;
    case "recall":
      if (body.activity === "leave")
        body = { ...body, activity: "idle", elapsed: 0, length: 0, to: undefined };
      break;
    case "resize":
      // Figures walking in or off may be outside the area for now.
      if (!moving) body = keepInside(body, context.area);
      break;
    case "reframe":
      body = keepInside({ ...body, to: undefined, activity: "idle" }, context.area);
      break;
    case "grab":
      if (!RULES.free.includes(body.activity) || body.pinned) break;
      body = {
        ...body,
        activity: "carried",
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
