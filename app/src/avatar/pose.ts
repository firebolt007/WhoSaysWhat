// What a model is asked to show in one frame (doc/BACKSTAGE_BEHAVIOUR.md
// §2.3, names from §2.8). Generic: nothing here knows about figures or the
// backstage; the figures' rules translate their state into a `Pose`
// (figures/motion.ts `poseOf`), and `avatar/scene.ts` applies it: the outer
// layer on every model's root, the inner layer inside models that can
// (`Poseable`).

import type { Container } from "pixi.js";

/** What the body shows. Falls back down `POSE_FALLBACK` when a model cannot. */
export type PoseName = "side" | "stand" | "walk" | "sit" | "lie";
/** A drawing registered by the chibi renderer. */
export type DrawingName = "stand" | "sit" | "lie" | "bookreading" | "musicplaying" | "letterwriting" | "swordtraining" | "takasugiSit";
/** Which side faces the viewer. */
export type ViewName = "front" | "back";
/** Where an activity is: coming in, holding, going out. */
export type PhaseName = "in" | "loop" | "out";
/**
 * A feeling the face shows (doc/BACKSTAGE_BEHAVIOUR.md §2.8 "Faces"). Each
 * model type chooses its look: the chibi draws its eyes and mouth
 * (`sleepy`: closed eyes), a picture plays the movement of the state the
 * face borrows (avatar/faces.ts); a model with no faces ignores them.
 */
export type FaceName =
  | "neutral"
  | "happy"
  | "surprised"
  | "sleepy"
  | "angry"
  | "speechless"
  | "serious"
  | "smug"
  | "touched";

/** The next pose to try when a model cannot show one; `stand` is last. */
export const POSE_FALLBACK: Readonly<Record<PoseName, PoseName | null>> = {
  side: "stand",
  lie: "sit",
  sit: "stand",
  walk: "stand",
  stand: null,
};
/**
 * The next face to try when a model cannot show one; `neutral` is last.
 * `smug` falls back to `happy`, the others straight to `neutral`; a face
 * only one character has (later) would go here, for example `mask` →
 * `sleepy`.
 */
export const FACE_FALLBACK: Readonly<Record<FaceName, FaceName | null>> = {
  happy: "neutral",
  surprised: "neutral",
  sleepy: "neutral",
  angry: "neutral",
  speechless: "neutral",
  serious: "neutral",
  touched: "neutral",
  smug: "neutral",
  neutral: null,
};
/** Every face word, for a model that can show them all. */
export const FACE_NAMES = Object.keys(FACE_FALLBACK) as readonly FaceName[];

/**
 * One frame of a model. The outer layer reads `lift` to `fade`; the inner
 * layer reads `view` to `nod`.
 */
export interface Pose {
  /** Raised off the ground, in scene pixels. */
  lift: number;
  /** Tilt, in radians. */
  lean: number;
  /** Height over rest height: 1 at rest, below 1 squashed. */
  squash: number;
  /** Facing: 1 or −1 (a turn animation is later). */
  flip: number;
  /** 1 fully shown, 0 gone. */
  fade: number;
  /** Picture only, about its hem. Lean is in screen radians, stretch is fractional. */
  spring?: { lean: number; stretch: number };
  view: ViewName;
  pose: PoseName;
  drawing?: DrawingName;
  phase: PhaseName;
  /** Phase progress, 0–1. A periodic loop wraps to zero each cycle. */
  progress: number;
  /** Where in a stride (two steps), 0–1, while walking. */
  gait?: number;
  /** Rise from the stride alone, as a fraction of height. A hop lifts both feet. */
  stepRise?: number;
  /** Missing: the model's own current expression shows. */
  face?: FaceName;
  /** The head nods slowly (dozing). */
  nod?: boolean;
}

/** Resting footprint of the active drawing, in model units about the feet.
 * The standing measurement used to fit the model stays fixed. */
export interface PoseLayout {
  width: number;
  height: number;
  headX: number;
  /** Props on a tabletop, drawn over it. The table's far edge crosses the
   * figure at this height above the feet. */
  desk?: { art: Container; edge: number };
}

/**
 * A model with an inner layer: it moves its own parts for a `Pose` and says
 * what it can show. `setPose` sets the parts at once; the model's own ticker
 * keeps only self-timed things (blinking, breathing).
 */
export interface Poseable {
  poses: readonly PoseName[];
  views: readonly ViewName[];
  faces: readonly FaceName[];
  setPose(pose: Pose): PoseLayout | void;
}
/** What a model can show; a model without an inner layer has none. */
export type Capabilities = Pick<Poseable, "poses" | "views" | "faces">;

/** Can this instance take poses? */
export function isPoseable(instance: object): instance is Poseable {
  return typeof (instance as Partial<Poseable>).setPose === "function";
}
