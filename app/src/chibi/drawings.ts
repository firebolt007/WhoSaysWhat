import type { DrawingName, Pose } from "../avatar/pose";
import { drawChibi, RIG, type ChibiParts } from "./draw";
import type { ChibiLook } from "./id";

/** Each instance owns its parts. A missing pose resets animated joints to rest. */
export interface ChibiDrawing {
  parts: ChibiParts;
  animate?(pose: Pose | undefined, height: number): void;
}

type Builder = (look: ChibiLook) => ChibiDrawing;

export const DRAWINGS: Record<DrawingName, Builder> = {
  stand(look) {
    const parts = drawChibi(look);
    return {
      parts,
      animate(pose, height) {
        step(parts, look, height, pose?.pose === "walk" ? pose : undefined);
      },
    };
  },
  sit(look) {
    const parts = drawChibi(look, "sit");
    parts.head.pivot.set(parts.frame.width / 2, 112);
    parts.head.position.copyFrom(parts.head.pivot);
    return { parts };
  },
  lie: (look) => ({ parts: drawChibi(look, "lie") }),
};

/** Two opposite steps. The parent already rocks and lifts the whole figure.
 * Extend only the weight-bearing leg, leaving the lift from a hop intact. */
function step(parts: ChibiParts, look: ChibiLook, height: number, pose?: Pose) {
  const bird = look.base === "elizabeth";
  const { feet } = RIG[look.base];
  const swing = Math.sin((pose?.gait ?? 0) * Math.PI * 2) * (pose?.flip ?? 1);
  const tilt = (pose?.lean ?? 0) * (pose?.flip ?? 1);
  for (const [i, foot] of parts.legs.entries()) {
    const side = i === 0 ? -1 : 1;
    const raised = Math.max(0, -swing * side);
    const reach = feet.dx + raised * (bird ? 12 : 9);
    const drop = height * (pose?.stepRise ?? 0) - side * reach * Math.sin(tilt);
    foot.x = RIG.width / 2 + side * reach;
    foot.y = feet.y + (raised ? -raised * (bird ? 6 : 2) : drop);
    foot.rotation = raised ? side * raised * 0.26 : -tilt;
    // The trailing sleeve is behind the robe. A smaller arc keeps its cuff visible.
    parts.arms[i].rotation = swing * (raised ? (bird ? 0.56 : 0.21) : 0.05);
  }
}
