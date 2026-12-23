// What a model is asked to show in one frame (doc/BACKSTAGE_BEHAVIOUR.md
// §2.3, names from §2.8). Generic: nothing here knows about figures or the
// backstage; the figures' rules translate their state into a `Pose`, and
// `avatar/scene.ts` applies it (the outer layer on every model, the inner
// layer inside models that can). Types only for now; the outer layer and
// `Poseable` come with guide step 4.

/** What the body shows. Falls back down `POSE_FALLBACK` when a model cannot. */
export type PoseName = "stand" | "walk" | "sit" | "lie";
/** Which side faces the viewer. */
export type ViewName = "front" | "back";
/** Where an activity is: coming in, holding, going out. */
export type PhaseName = "in" | "loop" | "out";
/** The chibi's eye and mouth shapes; other models ignore them. */
export type FaceName = "neutral" | "happy" | "surprised" | "closed" | "cross";

/** The next pose to try when a model cannot show one; `stand` is last. */
export const POSE_FALLBACK: Readonly<Record<PoseName, PoseName | null>> = {
  lie: "sit",
  sit: "stand",
  walk: "stand",
  stand: null,
};

/**
 * One frame of a model. The outer layer reads `lift` to `fade` (and `view`
 * for the silhouette); the inner layer reads `view` to `face`.
 */
export interface Pose {
  /** Raised off the ground, in scene pixels. */
  lift: number;
  /** Tilt, in radians. */
  lean: number;
  /** Height over rest height: 1 at rest, below 1 squashed. */
  squash: number;
  /** Facing: 1 … −1, passing 0 while turning. */
  flip: number;
  /** 1 fully shown, 0 gone. */
  fade: number;
  view: ViewName;
  pose: PoseName;
  phase: PhaseName;
  /** How far through the phase, 0–1. */
  progress: number;
  /** Where in a step, 0–1, while walking. */
  gait?: number;
  face?: FaceName;
}
