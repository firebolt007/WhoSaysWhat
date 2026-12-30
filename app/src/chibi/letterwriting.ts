import { Container, Graphics } from "pixi.js";
import { paintLayer } from "./artwork";
import { RIG } from "./draw";
import type { ChibiDrawing } from "./drawings";
import type { ChibiLook } from "./id";
import { letterArt } from "./letter";
import { seated } from "./seated";

// For the Elizabeth body, whichever wig. Edit the art in /takasugi-sit.html?art=letter.

/** The table's far edge crosses the seated figure here. The scene draws `desk` over the table. */
export const TABLE_EDGE = 133;
const SHOULDER = { x: 40, y: 124 };
/** Finished columns move towards the roll, one place each loop. */
const PITCH = 8.5;
const COLUMNS = 4;

const ease = (t: number) => t * t * (3 - 2 * t);
const between = (t: number, from: number, to: number) => ease(Math.max(0, Math.min(1, (t - from) / (to - from))));

export function letterwriting(look: ChibiLook, art = letterArt): ChibiDrawing {
  const { parts } = seated(look);
  // The writing wings fit only this body. The figure sits without them.
  if (look.base !== "elizabeth") return { parts };
  const bounds = parts.view.getLocalBounds().rectangle.clone();
  const desk = new Container();
  const hold = new Container();
  const write = new Container();
  write.pivot.set(SHOULDER.x, SHOULDER.y);
  write.position.copyFrom(write.pivot);
  const written = new Container();
  const sheet = new Container();
  let fresh: Graphics | undefined;
  // A layer added in the editor belongs with the layer it was drawn above.
  let group = sheet;
  for (const layer of art.layers) {
    if (layer.id === "column") {
      for (let i = COLUMNS; i >= 0; i--) {
        const column = paintLayer(new Graphics(), layer);
        column.x = -PITCH * i;
        written.addChild(column);
        if (i === 0) fresh = column;
      }
      sheet.addChild(written);
      continue;
    }
    if (layer.id.startsWith("hold")) group = hold;
    else if (/^(write|brush)/.test(layer.id)) group = write;
    else if (!layer.id.startsWith("layer-")) group = sheet;
    group.addChild(paintLayer(new Graphics(), layer));
    if (layer.id === "paper") {
      // Nothing is written past the edge of the paper.
      const edge = paintLayer(new Graphics(), layer);
      sheet.addChild(edge);
      written.mask = edge;
    }
  }
  desk.addChild(sheet, hold, write);
  parts.view.addChild(desk);
  for (const arm of parts.arms) arm.visible = false;
  return {
    parts,
    bounds,
    desk: { art: desk, edge: TABLE_EDGE },
    animate(pose) {
      const t = pose?.phase === "loop" ? pose.progress : 0;
      // Write one column in three strokes, stop to think, then draw the paper along.
      const down = between(t, 0.04, 0.52);
      const busy = t > 0.04 && t < 0.52 ? Math.sin((t - 0.04) / 0.48 * Math.PI * 6) : 0;
      const think = between(t, 0.54, 0.64) - between(t, 0.86, 0.98);
      const pull = between(t, 0.64, 0.78);
      const rest = 1 - between(t, 0.8, 0.96);
      write.position.set(SHOULDER.x + busy * 1.2 - think * 2, SHOULDER.y - 9 * down * rest - think * 4 - Math.max(0, busy) * 1.2);
      write.rotation = -0.1 * think;
      written.x = -PITCH * pull;
      hold.x = -PITCH * pull * rest;
      if (fresh) fresh.alpha = pose?.phase === "loop" ? down : 1;
      parts.eyes.position.set(RIG.width / 2 - 1.5 * (1 - think), RIG.elizabeth.eyes.y + 3 - 4 * think);
    },
  };
}
