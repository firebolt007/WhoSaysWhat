// How big a backstage figure is drawn. Pure; in scene pixels. Part of
// ./index.ts.

import { halfLimit, ROOM, type Stage } from "./room";

export const FIGURE_SIZE = {
  /** Target width: a share of the scene's width, within these bounds. */
  width: { share: 0.085, min: 64, max: 140, margin: 0.2 },
  /**
   * Height band: at most this share of the scene's height (before the
   * room's 112%), so a resting figure's head stays below the door's rail.
   */
  height: { maxShare: 0.2, minOfWidth: 0.7 },
} as const;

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
  const w = FIGURE_SIZE.width;
  const target = sharedWidth(stage) * ROOM.scale;
  const maxHeight = stage.height * FIGURE_SIZE.height.maxShare * ROOM.scale;
  const minHeight = Math.min(maxHeight, target * FIGURE_SIZE.height.minOfWidth);
  let scale = target / drawing.width;
  if (drawing.height * scale > maxHeight) scale = maxHeight / drawing.height;
  else if (drawing.height * scale < minHeight)
    scale = Math.min(
      minHeight / drawing.height,
      (target * (1 + w.margin)) / drawing.width,
    );
  return scale;
}

/** The shared width figures are sized to (see `figureScale`). */
export function sharedWidth(stage: Stage): number {
  const w = FIGURE_SIZE.width;
  return Math.min(w.max, Math.max(w.min, stage.width * w.share));
}
