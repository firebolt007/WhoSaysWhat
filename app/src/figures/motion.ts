// How each activity looks (doc/BACKSTAGE_BEHAVIOUR.md §2.8a, the approved
// motion table): `MOTION` per species and activity, and `poseOf`, which
// turns a figure's state into this frame's `Pose`. Pure: it never changes
// the state, and the `Pose` is never stored. Distances in scene pixels,
// times in milliseconds, angles in radians. The numbers may be tuned.
//
// The outer layer (every model) gets the numbers: lift, lean, squash, flip,
// fade. The inner layer (models that can: the chibi from guide step 6) gets
// the names: pose, face, nod. Breathing belongs to each model, so no outer
// recipe breathes (BACKSTAGE_IMPLEMENTATION.md, "Outer layer and inner
// layer"); a model shows a `sleepy` face its own way, the chibi with slower
// breathing.

import {
  FACE_FALLBACK,
  POSE_FALLBACK,
  type Capabilities,
  type DrawingName,
  type FaceName,
  type PhaseName,
  type Pose,
  type PoseName,
  type ViewName,
} from "../avatar/pose";
import { faceLook } from "../avatar/faces";
import type { BackgroundName, SetName, SymbolName } from "../image/states";
import type { Activity, FigureState, Flourish, Species, Voice } from "./machine";

const DEGREE = Math.PI / 180;

/** A jump can drive an activity or be added to it as a short hop. */
export interface JumpMotion {
  recipe: "jump";
  /** Milliseconds from the start of the jump. */
  takeoff: number;
  landing: number;
  length: number;
  /** Crouch and land: squash to this; in the air: stretch to this. */
  squash: number;
  stretch: number;
  /** Scene pixels, or a fraction of the fitted height with pixel limits. */
  height: number | { rise: number; min: number; max: number };
}

/** The whole model's movement for an activity. None of them breathes. */
export type Outer =
  /** At rest: nothing. */
  | { recipe: "still" }
  | JumpMotion
  /**
   * Walking, by distance: each step rises `rise` × the drawn height and
   * squashes by `squash` as the foot lands; each stride rocks ±`rock`. A
   * lean forward of `start` over the first share `ease` of a stride, a
   * settle over the last.
   */
  | {
      recipe: "step";
      rise: number;
      rock: number;
      squash: number;
      start: number;
      settle: number;
      ease: number;
    }
  /**
   * A fixed tilt towards the facing side, eased over the phases; only when
   * the pose fell back (`onlyStanding`): a model that lies down does not
   * also lean.
   */
  | { recipe: "lean"; angle: number; onlyStanding: boolean }
  /** Carried: a slight swing, ±`angle` every `period` ms. */
  | { recipe: "sway"; angle: number; period: number }
  /**
   * Appearing (`in`) or disappearing (`out`) in a puff, over the whole
   * activity: fades, and grows from (or sinks to) `squash`. With reduced
   * motion, the fade only.
   */
  | { recipe: "fade"; way: "in" | "out"; squash: number };

/**
 * A face for an activity: one word, or words by weight (`{ speechless: 4,
 * angry: 1 }`), picked once when the activity starts (`FigureState.roll`).
 */
export type FaceChoice = FaceName | Partial<Record<FaceName, number>>;

/** One row of the motion table. */
export interface MotionRow {
  pose: PoseName;
  drawing?: DrawingName;
  /** Milliseconds per loop, starting after entry. */
  period?: number;
  /** Always face this way once in the pose. A held instrument must not mirror. */
  facing?: 1 | -1;
  /** Back views use the same silhouette on all models. */
  view?: ViewName;
  /** Overrides any passing face (the body wins). */
  face?: FaceChoice;
  /** For the inner layer: the head nods. */
  nod?: boolean;
  /** Getting into and out of it: a pose change (0: none). */
  in: number;
  out: number;
  outer: Outer;
}

const STILL: Outer = { recipe: "still" };
export const BOUNCE: JumpMotion = {
  recipe: "jump",
  takeoff: 120,
  landing: 480,
  length: 600,
  squash: 0.8,
  stretch: 1.1,
  height: { rise: 0.2, min: 22, max: 32 },
};
const WALK: Outer = {
  recipe: "step",
  rise: 0.04,
  rock: 3 * DEGREE,
  squash: 0.03,
  start: 4 * DEGREE,
  settle: 0.03,
  ease: 0.2,
};
const ASLEEP: Outer = { recipe: "lean", angle: 8 * DEGREE, onlyStanding: true };


/** The motion table (BACKSTAGE_BEHAVIOUR.md §2.8a). */
export const MOTION: { character: Record<Activity, MotionRow> } = {
  character: {
    idle: { pose: "stand", face: "neutral", in: 0, out: 0, outer: STILL },
    bounce: { pose: "stand", face: "happy", in: 0, out: 0, outer: BOUNCE },
    walk: { pose: "walk", face: "neutral", in: 0, out: 0, outer: WALK },
    bookreading: {
      pose: "sit", drawing: "bookreading", period: 12000,
      face: "neutral", in: 400, out: 400, outer: STILL,
    },
    letterwriting: { pose: "sit", facing: 1, face: "neutral", in: 400, out: 400, period: 6000, outer: STILL },
    musicplaying: { pose: "sit", facing: 1, face: "neutral", in: 400, out: 400, period: 4000, outer: STILL },
    swordtraining: { pose: "side", drawing: "swordtraining", facing: 1, face: "serious", in: 400, out: 400, period: 3200, outer: STILL },
    sit: { pose: "sit", face: "neutral", in: 300, out: 300, outer: STILL },
    lie: { pose: "lie", face: "neutral", in: 400, out: 400, outer: STILL },
    // At the bowl (guide step 11), where its look is designed.
    fill: { pose: "stand", face: "neutral", in: 0, out: 0, outer: STILL },
    // A meeting of two who form no group (guide step 10d): still beside the
    // other; the scene draws the heart above the two. Its face is to set by
    // hand, apart from `together`'s.
    greet: { pose: "stand", face: "neutral", in: 0, out: 0, outer: STILL },
    // A group's meeting (guide step 10d): still beside its partner; in group
    // mode the scene draws the pink ♡ bubble above the two. A group's own face.
    together: { pose: "stand", face: "neutral", in: 0, out: 0, outer: STILL },
    // At the table's long side, facing the viewer behind it (guide step 10).
    table: { pose: "sit", face: "neutral", in: 300, out: 300, outer: STILL },
    sleep: {
      pose: "lie",
      face: "sleepy",
      in: 400,
      out: 400,
      outer: ASLEEP,
    },
    doze: {
      pose: "sit",
      face: "sleepy",
      nod: true,
      in: 300,
      out: 300,
      outer: ASLEEP,
    },
    stay: { pose: "stand", face: "neutral", in: 0, out: 0, outer: STILL },
    carried: {
      pose: "stand",
      face: "neutral",
      in: 0,
      out: 0,
      outer: { recipe: "sway", angle: 3 * DEGREE, period: 1600 },
    },
    // In a puff, in place (design §2.2); the length is the activity's.
    enter: {
      pose: "stand",
      face: "neutral",
      in: 0,
      out: 0,
      outer: { recipe: "fade", way: "in", squash: 0.7 },
    },
    exit: {
      pose: "stand",
      face: "neutral",
      in: 0,
      out: 0,
      outer: { recipe: "fade", way: "out", squash: 0.7 },
    },
    gone: { pose: "stand", in: 0, out: 0, outer: STILL },
  },
};

/** A flourish's movement, added on top of the activity's. */
export type FlourishMotion = JumpMotion;
export const FLOURISH_MOTION = {
  hop: { recipe: "jump", takeoff: 96, landing: 384, length: 480, squash: 0.85, stretch: 1.15, height: 18 },
} satisfies Record<Flourish, FlourishMotion>;

/** A row's fields a style may change; the outer recipe's numbers too. */
export type RowStyle = Partial<Omit<MotionRow, "outer">> & {
  outer?: Partial<Record<string, number | boolean>>;
};
/** Overrides of motion rows, per activity (figures/styles.ts). */
export interface Style {
  poses?: Partial<Record<PoseName, { drawing: DrawingName }>>;
  activities?: Partial<Record<Activity, RowStyle>>;
}

/** A row with styles laid over it in order: the later one wins, field by field. */
export function styled(row: MotionRow, ...styles: (RowStyle | undefined)[]): MotionRow {
  let result = row;
  for (const style of styles) {
    if (!style) continue;
    const { outer, ...fields } = style;
    result = {
      ...result,
      ...fields,
      outer: outer ? ({ ...result.outer, ...outer } as Outer) : result.outer,
    };
  }
  return result;
}

/** What `poseOf` needs to know about the figure itself. */
export interface Figure {
  species?: Species;
  /** When false, a directed move glides in the standing pose. */
  canWalk?: boolean;
  /** Two steps, in scene pixels (a share of the drawn width). */
  stride: number;
  /** The drawn height, in scene pixels. */
  height: number;
  /** What the model can show; none: `stand`, `walk`, `front` only. */
  caps?: Capabilities;
  /** The figure's styles, body first, then character. */
  styles?: readonly (Style | undefined)[];
}

/** Without an inner layer a model shows only these. */
const PLAIN: Capabilities = { poses: ["stand", "walk"], views: ["front"], faces: [] };

/** The first pose down the chain that the model can show. */
export function resolvePose(pose: PoseName, caps: Capabilities = PLAIN): PoseName {
  let current: PoseName | null = pose;
  while (current && !caps.poses.includes(current)) current = POSE_FALLBACK[current];
  return current ?? "stand";
}
/** The first face down the chain that the model can show; none if it shows no faces. */
export function resolveFace(face: FaceName, caps: Capabilities = PLAIN): FaceName | undefined {
  if (!caps.faces.length) return face;
  let current: FaceName | null = face;
  while (current && !caps.faces.includes(current)) current = FACE_FALLBACK[current];
  return current ?? undefined;
}

/**
 * The face a choice gives for this activity: the word itself, or the one
 * `roll` (0–1, drawn when the activity started) falls on among the weights.
 */
export function pickFace(choice: FaceChoice | undefined, roll: number): FaceName | undefined {
  if (choice === undefined || typeof choice === "string") return choice;
  const options = (Object.entries(choice) as [FaceName, number][]).filter(([, weight]) => weight > 0);
  let left = roll * options.reduce((sum, [, weight]) => sum + weight, 0);
  for (const [face, weight] of options) if ((left -= weight) < 0) return face;
  return options.at(-1)?.[0];
}

/** The row for this activity, with the figure's styles laid over it. */
export function rowOf(activity: Activity, figure: Pick<Figure, "species" | "styles">): MotionRow {
  const species = figure.species ?? "character";
  const row = MOTION[species === "cat" ? "character" : species][activity];
  const styles = figure.styles;
  if (!styles) return row;
  const result = styled(row, ...styles.map((style) => style?.activities?.[activity]));
  // A dedicated activity drawing takes precedence over a shared posture.
  if (result.drawing) return result;
  for (let i = styles.length - 1; i >= 0; i--) {
    const override = styles[i]?.poses?.[result.pose];
    if (override) return { ...result, drawing: override.drawing };
  }
  return result;
}

/**
 * Where an activity is: `in` for its first `in` ms, `out` for its last `out`
 * ms (or the shortened `out` of an interruption), `loop` between. A positive period repeats after entry.
 * An externally held activity uses an infinite length until released.
 */
function phaseOf(state: FigureState, row: MotionRow): { phase: PhaseName; progress: number } {
  if (state.length > 0) {
    const out = state.out ?? row.out;
    const left = state.length - state.elapsed;
    if (out > 0 && left <= out) return { phase: "out", progress: clamp01(1 - left / out) };
    if (row.in > 0 && state.elapsed < row.in)
      return { phase: "in", progress: clamp01(state.elapsed / row.in) };
  }
  const elapsed = state.elapsed - (state.length > 0 ? row.in : 0);
  const progress = row.period && row.period > 0 ? (elapsed % row.period) / row.period : 0;
  return { phase: "loop", progress };
}

/**
 * What a figure shows outside its model (design §2.9): beside its head the
 * symbol, and behind it the background, of the look its face borrows
 * (avatar/faces.ts) in its character's set; every model gets them. No
 * symbol while its speech bubble shows (they would share the space above
 * the head). Kept out of `Pose`: the model never sees them.
 */
export function marksOf(
  face: FaceName | undefined,
  voice: Voice,
  set: SetName,
): { symbol?: SymbolName; background?: BackgroundName } {
  const look = face && faceLook(face, set);
  return {
    ...(voice.speaking <= 0 && look?.symbol && { symbol: look.symbol }),
    ...(look?.background && { background: look.background }),
  };
}

/** This frame's pose for a figure: the activity, the flourish and the face together. */
export function poseOf(
  state: FigureState,
  voice: Voice,
  figure: Figure,
  still: boolean,
): Pose {
  const row = rowOf(state.activity, figure);
  const glide = state.activity === "walk" && figure.canWalk === false;
  const pose = resolvePose(glide ? "stand" : row.pose, figure.caps);
  // The body's own face wins; otherwise a passing face shows while it lasts:
  // its word (a bump), or none, so the model's own expression shows (a
  // click); then the row's.
  const own = pickFace(row.face, state.roll ?? 0);
  const face = own && own !== "neutral" ? own : voice.face > 0 ? voice.faceName : own;
  const base: Pose = {
    lift: 0,
    lean: 0,
    squash: 1,
    flip: (pose === row.pose && row.facing) || state.facing,
    fade: 1,
    view: row.view ?? "front",
    pose,
    phase: "loop",
    progress: 0,
    ...(pose === row.pose && row.drawing && { drawing: row.drawing }),
    ...(face && { face: resolveFace(face, figure.caps) }),
    ...(row.nod && { nod: true }),
  };
  // Reduced motion: a neutral pose; nothing moves, appearing only fades.
  if (still || glide) {
    if (row.outer.recipe === "fade") base.fade = faded(state, row.outer.way);
    return base;
  }
  const { phase, progress } = phaseOf(state, row);
  const result: Pose = { ...base, phase, progress };
  outer(result, state, row, figure, pose);
  if ((pose === "sit" || pose === "lie" || pose === "side") && phase !== "loop") {
    // Dip onto the feet, switch drawings at the bottom, then settle.
    // An interrupted rest uses the shorter out phase from the state machine.
    const t = phase === "in" ? progress : 1 - progress;
    if (t < 0.5) {
      result.pose = "stand";
      delete result.drawing;
      result.flip = state.facing;
    }
    const depth = t < 0.5 ? (pose === "lie" ? 0.23 : 0.15) : 0.09;
    result.squash *= 1 - depth * ease(1 - Math.abs(t * 2 - 1));
  }
  if (state.flourish) {
    const { kind, elapsed } = state.flourish;
    jump(result, FLOURISH_MOTION[kind], elapsed, figure.height);
  }
  // The picture can still be settling after its base has landed.
  if (state.spring) {
    result.spring = { lean: state.spring.lean.value, stretch: state.spring.stretch.value };
  }
  return result;
}

/** The activity's outer numbers. */
function outer(
  pose: Pose,
  state: FigureState,
  row: MotionRow,
  figure: Figure,
  shown: PoseName,
): void {
  const recipe = row.outer;
  switch (recipe.recipe) {
    case "still":
      return;
    case "jump":
      jump(pose, recipe, state.elapsed, figure.height);
      return;
    case "step": {
      const travelled = state.travelled ?? 0;
      const gait = (((travelled / figure.stride) % 1) + 1) % 1;
      pose.gait = gait;
      // Two steps per stride; each rises and lands.
      const step = (gait * 2) % 1;
      pose.stepRise = Math.sin(step * Math.PI) * recipe.rise;
      pose.lift = pose.stepRise * figure.height;
      pose.lean = Math.sin(gait * Math.PI * 2) * recipe.rock;
      const landing = Math.max(0, 1 - step / 0.25);
      pose.squash = 1 - recipe.squash * landing;
      // A lean forward to start; a settle on arriving.
      const ease = figure.stride * recipe.ease;
      if (travelled < ease) {
        pose.phase = "in";
        pose.progress = clamp01(travelled / ease);
        pose.lean += Math.sin(pose.progress * Math.PI) * recipe.start * state.facing;
      }
      const left = state.to && !state.waypoints?.length
        ? Math.hypot(state.to.x - state.x, state.to.y - state.y)
        : Infinity;
      if (left < ease) {
        pose.phase = "out";
        pose.progress = clamp01(1 - left / ease);
        pose.squash *= 1 - Math.sin(pose.progress * Math.PI) * recipe.settle;
      }
      return;
    }
    case "lean": {
      if (recipe.onlyStanding && shown === row.pose) return;
      const amount =
        pose.phase === "in" ? ease(pose.progress) : pose.phase === "out" ? ease(1 - pose.progress) : 1;
      pose.lean = recipe.angle * amount * state.facing;
      return;
    }
    case "sway":
      pose.lean = Math.sin((state.elapsed / recipe.period) * Math.PI * 2) * recipe.angle;
      return;
    case "fade": {
      pose.fade = faded(state, recipe.way);
      pose.squash = recipe.squash + (1 - recipe.squash) * ease(pose.fade);
      return;
    }
  }
}

/** Add lift and multiply squash so a hop preserves the underlying stride. */
function jump(pose: Pose, motion: JumpMotion, elapsed: number, figureHeight: number): void {
  const { takeoff, landing, length, height } = motion;
  if (elapsed >= length) return;
  const rise = typeof height === "number"
    ? height
    : Math.min(height.max, Math.max(height.min, height.rise * figureHeight));
  jumpPhase(pose, motion, elapsed / length, takeoff / length, landing / length, rise);
}

/** Shared crouch, rise and landing for a hop or a base jump. */
function jumpPhase(
  pose: Pose,
  motion: Pick<JumpMotion, "squash" | "stretch">,
  elapsed: number,
  takeoff: number,
  landing: number,
  height: number,
): void {
  if (elapsed >= takeoff && elapsed < landing) {
    const air = (elapsed - takeoff) / (landing - takeoff);
    pose.lift += Math.sin(air * Math.PI) * height;
    pose.squash *= 1 + (motion.stretch - 1) * Math.max(0, 1 - air * 2);
    return;
  }
  const compression = elapsed < takeoff ? elapsed / takeoff : (elapsed - landing) / (1 - landing);
  pose.squash *= 1 - (1 - motion.squash) * Math.sin(compression * Math.PI);
}

/** How much is shown while appearing or disappearing, 0–1. */
function faded(state: FigureState, way: "in" | "out"): number {
  const t = state.length > 0 ? clamp01(state.elapsed / state.length) : 1;
  return way === "in" ? t : 1 - t;
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const ease = (t: number) => 0.5 - Math.cos(clamp01(t) * Math.PI) / 2;
