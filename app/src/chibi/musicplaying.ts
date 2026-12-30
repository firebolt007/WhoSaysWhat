import { Container, Graphics } from "pixi.js";
import { paintLayer } from "./artwork";
import { RIG } from "./draw";
import type { ChibiDrawing } from "./drawings";
import type { ChibiLook } from "./id";
import { takasugiSit } from "./seated";
import { shamisenArt } from "./shamisen";
import { shamisenWingsArt } from "./shamisen-wings";
import { takasugiSitArt } from "./takasugi-sit";

// Takasugi only for now (figures/focus.ts). Edit the art in
// /takasugi-sit.html?art=shamisen and ?art=wings.

/** Where the instrument's body rests on the folded leg, and the slope of its neck. */
const HOLD = { x: 67, y: 148, angle: -21 * Math.PI / 180, scale: 0.92 };
const SHOULDER = { x: 38, y: 122 };
/** The playing wings replace these two. */
const RESTING = ["support-shadow", "support-wing", "wing-shadow", "wing", "wing-light"];
/** One loop: how hard each beat is struck, and where the other wing presses the neck. */
const STROKES = [1, 0.6, 1, 0.4];
const PRESSES = [0, -22, -10, -16];

const ease = (t: number) => t * t * (3 - 2 * t);
const between = (t: number, from: number, to: number) => ease(Math.max(0, Math.min(1, (t - from) / (to - from))));

export function musicplaying(look: ChibiLook, instrument = shamisenArt, wings = shamisenWingsArt): ChibiDrawing {
  // The wings are drawn for his body. Any other look sits without the instrument.
  if (look.base !== "elizabeth" || look.outfit !== "takasugi") return takasugiSit(look);
  const { parts } = takasugiSit(look, takasugiSitArt.layers.filter(({ id }) => !RESTING.includes(id)));
  const bounds = parts.view.getLocalBounds().rectangle.clone();
  const shamisen = new Graphics();
  for (const layer of instrument.layers) paintLayer(shamisen, layer);
  shamisen.position.set(HOLD.x, HOLD.y);
  shamisen.rotation = HOLD.angle;
  shamisen.scale.set(HOLD.scale);
  const pluck = new Container();
  pluck.pivot.set(SHOULDER.x, SHOULDER.y);
  pluck.position.copyFrom(pluck.pivot);
  const fret = new Container();
  // A layer added in the editor belongs to the wing it was drawn above.
  let wing = pluck;
  for (const layer of wings.layers) {
    if (layer.id.startsWith("fret")) wing = fret;
    else if (/^(pick|pluck)/.test(layer.id)) wing = pluck;
    wing.addChild(paintLayer(new Graphics(), layer));
  }
  parts.view.addChild(shamisen, fret, pluck);
  return {
    parts,
    bounds,
    animate(pose) {
      const time = pose?.phase === "loop" ? pose.progress * STROKES.length : 0;
      const beat = Math.floor(time) % STROKES.length;
      const t = time % 1;
      // Lift the pick, strike down through the strings, then settle.
      const swing = -0.3 * between(t, 0, 0.45) + 0.42 * between(t, 0.45, 0.6) - 0.12 * between(t, 0.6, 1);
      pluck.rotation = swing * STROKES[beat]!;
      const from = PRESSES[beat]!, to = PRESSES[(beat + 1) % PRESSES.length]!;
      const along = from + (to - from) * between(t, 0.62, 1);
      fret.position.set(along * Math.cos(HOLD.angle), along * Math.sin(HOLD.angle));
      parts.eyes.y = RIG.elizabeth.eyes.y + 2 + swing * 3;
    },
  };
}
