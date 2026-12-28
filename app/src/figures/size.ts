// How big a backstage figure is drawn. Pure; in scene pixels. Part of
// ./index.ts.

import { halfLimit, ROOM, type Stage } from "./room";

export const FIGURE_SIZE = {
  /** Target width: a share of the scene's width, within these bounds. */
  width: { share: 0.1, min: 64, max: 140, margin: 0.2 },
  /**
   * Height band: at most this share of the scene's height (before the
   * room's 112%).
   */
  height: { maxShare: 0.2, minOfWidth: 0.7 },
  /**
   * Pictures (image models), by their framing (avatar/framing.ts `half`).
   * Either way a picture stands on its base; only its size differs.
   */
  image: {
    /**
     * Cut off at the bottom: sized like a chibi, by width, this many times
     * (its width and its height limit both). A picture leaves room around
     * the character, so at a chibi's width it reads smaller.
     */
    half: 1.0,
    /** A whole body: as tall as a chibi is drawn here, this many times. */
    full: 1.4,
    /** A chibi's height to its width (its standing drawing is 170 × 220). */
    chibi: 220 / 170,
    /** A whole body at most this many chibi widths wide (× `full`). */
    maxWidth: 2,
  },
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
  /** This figure's own multiplier: `FIGURE_SIZE.image.half` for a half body picture. */
  factor = 1,
): number {
  const w = FIGURE_SIZE.width;
  const target = sharedWidth(stage) * ROOM.scale * factor;
  const maxHeight = stage.height * FIGURE_SIZE.height.maxShare * ROOM.scale * factor;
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

/**
 * A picture's scale. A half body is sized as a chibi is, by width
 * (`figureScale`, × `image.half`). A whole body by height: as tall as a
 * chibi is drawn on this stage (within the same height band), × `image.full`,
 * and never wider than `image.maxWidth` chibis.
 */
export function imageScale(
  drawing: { width: number; height: number },
  stage: Stage,
  half: boolean,
): number {
  const image = FIGURE_SIZE.image;
  if (half) return figureScale(drawing, stage, image.half);
  const width = sharedWidth(stage) * ROOM.scale;
  const maxHeight = stage.height * FIGURE_SIZE.height.maxShare * ROOM.scale;
  const height = Math.min(width * image.chibi, maxHeight) * image.full;
  return Math.min(
    height / drawing.height,
    (width * image.maxWidth * image.full) / drawing.width,
  );
}

/** The shared width figures are sized to (see `figureScale`). */
export function sharedWidth(stage: Stage): number {
  const w = FIGURE_SIZE.width;
  return Math.min(w.max, Math.max(w.min, stage.width * w.share));
}
