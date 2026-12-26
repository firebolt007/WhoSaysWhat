import { Graphics } from "pixi.js";
import type { FaceName } from "../avatar/pose";
import { RIG, type ChibiParts } from "./draw";

// The user-made chibi's faces (doc/BACKSTAGE_BEHAVIOUR.md §2.8 "Faces";
// guide step 6a). Until its face is designed, simple emoticon strokes in
// place of the designed eyes and mouth: `neutral` is the designed face,
// every other face word has its own eyes and mouth. Drawn once, shown one
// face at a time.

/** Faces with open eyes: only these blink. */
export const BLINKING: readonly FaceName[] = ["neutral", "surprised", "speechless"];

const TEAR = 0x7fb6d8;

type Draw = (g: Graphics, x: number) => void;
/** Per face: each eye (drawn at `x`, ±the eyes' spread) and the mouth. */
const EMOTICONS: Record<Exclude<FaceName, "neutral">, { eye: Draw; mouth: (g: Graphics) => void }> = {
  // ^ ^ and a wide smile.
  happy: {
    eye: (g, x) => g.moveTo(x - 5, 2).quadraticCurveTo(x, -4, x + 5, 2),
    mouth: (g) => g.moveTo(-4.5, 0).quadraticCurveTo(0, 4.5, 4.5, 0),
  },
  // o o and a small o.
  surprised: {
    eye: (g, x) => g.circle(x, 0, 4.2),
    mouth: (g) => g.circle(0, 1.6, 2.2),
  },
  // – – (a soft downward curve) and a small line.
  sleepy: {
    eye: (g, x) => g.moveTo(x - 5, 0.5).quadraticCurveTo(x, 3.5, x + 5, 0.5),
    mouth: (g) => g.moveTo(-2.5, 1).lineTo(2.5, 1),
  },
  // > < and a frown.
  angry: {
    eye: (g, x) => {
      const inward = x < 0 ? 1 : -1;
      g.moveTo(x - 3.5 * inward, -3).lineTo(x + 3.5 * inward, 0).lineTo(x - 3.5 * inward, 3);
    },
    mouth: (g) => g.moveTo(-3.5, 2).quadraticCurveTo(0, -2, 3.5, 2),
  },
  // • • and a flat line.
  speechless: {
    eye: () => {},
    mouth: (g) => g.moveTo(-3, 1).lineTo(3, 1),
  },
  // \ / (eyes set, slanting in) and a firm line.
  serious: {
    eye: (g, x) => {
      const inward = x < 0 ? 1 : -1;
      g.moveTo(x - 4 * inward, -1).lineTo(x + 4 * inward, 1);
    },
    mouth: (g) => g.moveTo(-3.5, 1.5).lineTo(3.5, 1.5),
  },
  // ¬ ¬ (half-lidded) and a one-sided smile.
  smug: {
    eye: (g, x) => g.moveTo(x - 5.5, -0.5).lineTo(x + 5.5, -0.5),
    mouth: (g) => g.moveTo(-3.5, 1).quadraticCurveTo(1, 2.6, 4, -1.2),
  },
  // ; ; (closed, with a tear) and a wobbly smile.
  touched: {
    eye: (g, x) => g.moveTo(x - 5, 2).quadraticCurveTo(x, -3, x + 5, 2),
    mouth: (g) =>
      g.moveTo(-4, 0.5).quadraticCurveTo(-2, 2.5, 0, 1).quadraticCurveTo(2, 2.5, 4, 0.5),
  },
};

/**
 * Draw the emoticon faces into a user-made chibi's eyes and mouth (hidden)
 * and return how to show one: the designed eyes and mouth for `neutral`.
 */
export function emoticonFaces(parts: ChibiParts): (face: FaceName) => void {
  const r = RIG.stick;
  const stroke = { width: r.line.width, color: r.line.color, cap: "round", join: "round" } as const;
  const designed = {
    eyes: [...parts.eyes.children],
    mouth: [...(parts.mouth?.children ?? [])],
  };
  const drawn = new Map<FaceName, Graphics[]>();
  for (const [face, { eye, mouth }] of Object.entries(EMOTICONS) as [
    Exclude<FaceName, "neutral">,
    (typeof EMOTICONS)["happy"],
  ][]) {
    const eyes = new Graphics();
    for (const side of [-1, 1]) eye(eyes, side * r.eyes.dx);
    eyes.stroke(stroke);
    if (face === "speechless")
      for (const side of [-1, 1]) eyes.circle(side * r.eyes.dx, 0.5, 2.2).fill(r.line.color);
    if (face === "smug")
      // The pupil under the lid (each its own shape, or the arcs would join).
      for (const side of [-1, 1]) {
        const x = side * r.eyes.dx;
        eyes.moveTo(x + 4, -0.5).arc(x, -0.5, 4, 0, Math.PI).closePath().fill(r.line.color);
      }
    if (face === "touched")
      for (const side of [-1, 1]) {
        const tx = side * (r.eyes.dx + 3.5);
        eyes.moveTo(tx, 2.2).lineTo(tx - 1.6, 5.4).lineTo(tx + 1.6, 5.4).fill(TEAR);
        eyes.circle(tx, 5.8, 1.6).fill(TEAR);
      }
    const lips = new Graphics();
    mouth(lips);
    lips.stroke({ ...stroke, width: stroke.width * 0.75 });
    for (const g of [eyes, lips]) {
      g.visible = false;
      g.label = `face:${face}`;
    }
    parts.eyes.addChild(eyes);
    parts.mouth?.addChild(lips);
    drawn.set(face, [eyes, lips]);
  }
  return (face) => {
    for (const child of [...designed.eyes, ...designed.mouth]) child.visible = face === "neutral";
    for (const [name, graphics] of drawn) for (const g of graphics) g.visible = name === face;
  };
}
