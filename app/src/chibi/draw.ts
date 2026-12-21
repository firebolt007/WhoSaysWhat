import { Container, Graphics } from "pixi.js";
import type { ChibiLook } from "./id";

// The chibi drawn with Pixi Graphics (step 7a: a plain placeholder; the art
// comes in 7b, doc/ART_DIRECTION_V2.md "Chibi poses"). Every size and offset
// is in RIG, in units of a 200 × 240 box, so the artwork is tuned by editing
// numbers. Parts are separate containers so the adapter can move them.

export const RIG = {
  width: 200,
  height: 240,
  ink: 0x403b56,
  outline: 3,
  skin: 0xfbf6ee,
  cheek: 0xf2b8b0,
  stick: {
    head: { x: 100, y: 88, r: 58 },
    eyes: { dx: 20, y: 94, rx: 5, ry: 7 },
    cheeks: { dx: 36, y: 112, r: 8 },
    body: { x: 100, top: 132, width: 84, height: 82, radius: 38 },
    arms: { dx: 46, y: 172, width: 18, height: 34, angle: 0.35 },
    feet: { dx: 20, y: 222, rx: 15, ry: 9 },
    scarf: { y: 138, width: 98, height: 17, tail: { dx: 22, length: 38, width: 15 } },
  },
  elizabeth: {
    body: { x: 100, top: 24, width: 132, height: 192, radius: 62 },
    eyes: { dx: 24, y: 78, r: 14, pupil: 5 },
    beak: { y: 116, rx: 30, ry: 11, color: 0xf2c14e },
    feet: { dx: 26, y: 224, rx: 16, ry: 8, color: 0xf2c14e },
    sash: { y: 150, width: 18 },
  },
} as const;

/** The parts the adapter animates; `view` holds them all. */
export interface ChibiParts {
  view: Container;
  /** Rises when speaking. */
  head: Container;
  /** Squashed to blink. */
  eyes: Container;
  /** Scaled from its feet to breathe. */
  body: Container;
}

const color = (hex: string) => Number.parseInt(hex.slice(1), 16);

export function drawChibi(look: ChibiLook): ChibiParts {
  return look.base === "elizabeth" ? elizabeth(look) : stick(look);
}

/** The rounded figure with a scarf in the character's colour. */
function stick(look: ChibiLook): ChibiParts {
  const r = RIG.stick;
  const line = { width: RIG.outline, color: RIG.ink };
  const view = new Container();
  const body = new Container();
  const feet = new Graphics();
  for (const side of [-1, 1])
    feet.ellipse(r.body.x + side * r.feet.dx, r.feet.y, r.feet.rx, r.feet.ry);
  feet.fill(RIG.skin).stroke(line);
  const arms = new Container();
  for (const side of [-1, 1]) {
    const arm = new Graphics()
      .roundRect(-r.arms.width / 2, 0, r.arms.width, r.arms.height, r.arms.width / 2)
      .fill(RIG.skin)
      .stroke(line);
    arm.position.set(r.body.x + side * r.arms.dx, r.arms.y - r.arms.height / 2);
    arm.rotation = -side * r.arms.angle;
    arms.addChild(arm);
  }
  const torso = new Graphics()
    .roundRect(r.body.x - r.body.width / 2, r.body.top, r.body.width, r.body.height, r.body.radius)
    .fill(RIG.skin)
    .stroke(line);
  const scarf = new Graphics()
    .roundRect(
      r.body.x + r.scarf.tail.dx - r.scarf.tail.width / 2,
      r.scarf.y,
      r.scarf.tail.width,
      r.scarf.tail.length,
      r.scarf.tail.width / 2,
    )
    .roundRect(r.body.x - r.scarf.width / 2, r.scarf.y - r.scarf.height / 2, r.scarf.width, r.scarf.height, r.scarf.height / 2)
    .fill(color(look.color))
    .stroke(line);
  body.addChild(feet, arms, torso, scarf);
  // Breathing scales the body from the ground up.
  body.pivot.set(r.body.x, r.feet.y);
  body.position.set(r.body.x, r.feet.y);

  const head = new Container();
  const face = new Graphics()
    .circle(r.head.x, r.head.y, r.head.r)
    .fill(RIG.skin)
    .stroke(line);
  const cheeks = new Graphics();
  for (const side of [-1, 1])
    cheeks.circle(r.head.x + side * r.cheeks.dx, r.cheeks.y, r.cheeks.r);
  cheeks.fill({ color: RIG.cheek, alpha: 0.7 });
  const eyes = new Container();
  const eyeShapes = new Graphics();
  for (const side of [-1, 1])
    eyeShapes.ellipse(side * r.eyes.dx, 0, r.eyes.rx, r.eyes.ry);
  eyeShapes.fill(RIG.ink);
  eyes.addChild(eyeShapes);
  eyes.position.set(r.head.x, r.eyes.y);
  head.addChild(face, cheeks, eyes);
  view.addChild(body, head);
  return { view, head, eyes, body };
}

/** A built-in's placeholder: a tall white figure with a sash in its colour. */
function elizabeth(look: ChibiLook): ChibiParts {
  const e = RIG.elizabeth;
  const line = { width: RIG.outline, color: RIG.ink };
  const view = new Container();
  const body = new Container();
  const feet = new Graphics();
  for (const side of [-1, 1])
    feet.ellipse(e.body.x + side * e.feet.dx, e.feet.y, e.feet.rx, e.feet.ry);
  feet.fill(e.feet.color).stroke(line);
  const left = e.body.x - e.body.width / 2;
  const torso = new Graphics()
    .roundRect(left, e.body.top, e.body.width, e.body.height, e.body.radius)
    .fill(0xffffff)
    .stroke(line);
  const sash = new Graphics()
    .poly([
      left + 6, e.sash.y - 34,
      left + 6 + e.sash.width, e.sash.y - 34,
      left + e.body.width - 4, e.sash.y + 30,
      left + e.body.width - 4 - e.sash.width, e.sash.y + 30,
    ])
    .fill(color(look.color))
    .stroke(line);
  body.addChild(feet, torso, sash);
  body.pivot.set(e.body.x, e.feet.y);
  body.position.set(e.body.x, e.feet.y);

  const head = new Container();
  const eyes = new Container();
  const whites = new Graphics();
  for (const side of [-1, 1]) whites.circle(side * e.eyes.dx, 0, e.eyes.r);
  whites.fill(0xffffff).stroke(line);
  const pupils = new Graphics();
  for (const side of [-1, 1]) pupils.circle(side * e.eyes.dx, 2, e.eyes.pupil);
  pupils.fill(RIG.ink);
  eyes.addChild(whites, pupils);
  eyes.position.set(e.body.x, e.eyes.y);
  const beak = new Graphics()
    .ellipse(e.body.x, e.beak.y, e.beak.rx, e.beak.ry)
    .fill(e.beak.color)
    .stroke(line);
  head.addChild(eyes, beak);
  view.addChild(body, head);
  return { view, head, eyes, body };
}
