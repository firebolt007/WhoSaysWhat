import { Container, FillGradient, Graphics } from "pixi.js";
import type { ChibiLook } from "./id";

// The chibi drawn with Pixi Graphics (doc/ART_DIRECTION_V2.md "Chibi poses";
// the user-made chibi after doc/BACKSTAGE_BEHAVIOUR.md §2.4, guide step 5).
// Every size and offset is in RIG, in units of a 200 × 240 box, so the
// artwork is tuned by editing numbers. Parts are separate containers so the
// adapter can move them.

export const RIG = {
  width: 200,
  height: 240,
  ink: 0x403b56,
  outline: 3,
  skin: 0xfbf6ee,
  cheek: 0xf2b8b0,
  /**
   * The user-made chibi (design §2.4, after two reference pictures), in the
   * scene's manner (ART_DIRECTION_V2 "Edges and curves", "Colour and
   * light"): flat fills built in planes, a pale edge on the side facing the
   * light (the left, towards the opening), a deeper plane on the side away
   * from it, one soft vertical wash on the coat, and the scene's ink for
   * the one even outline. The head is about 44% of the height.
   */
  stick: {
    line: { width: 3.4, color: 0x264b5b },
    paper: 0xfffaf0,
    paperShade: 0xf1e3cf,
    hair: 0x22343f,
    hairLight: 0x3c5664,
    cheek: 0xeb937f,
    legColour: 0x2e3f49,
    shoes: 0x1f2d36,
    /**
     * The face, mochi-shaped (after chibi head guides: a circle with more
     * mass in the lower half): a round crown down to the widest line at
     * `wide`, then full cheeks and a short, soft chin at `chin`.
     */
    head: { x: 100, top: 34, wide: 91, chin: 121, width: 45 },
    /** The bob: the face's outline grown by `scale`, cut bluntly at `cut`. */
    bob: { scale: 1.15, y: 84, cut: 110 },
    /** Bangs: a blunt cut with one shallow sag, like the curtain's hem. */
    bangs: { y: 62, sag: 4 },
    strands: [
      [97, 29, 90, 17, 79, 22],
      [104, 29, 109, 18, 119, 22],
    ],
    eyes: { dx: 17, y: 90, rx: 5, ry: 6.2, shine: 1.7 },
    cheeks: { dx: 27, y: 100, r: 7.5 },
    mouth: { y: 101, width: 6, depth: 2.6 },
    /** A short neck, joined to the face without a line. */
    neck: { width: 12, top: 112, bottom: 132 },
    /** A tall cone, after Monument Valley's robe: narrow collar, wide hem. */
    /**
     * A bell (after chibi dresses): soft shoulders at `shoulder`, a fitted
     * top, flanks flaring out (`flare`) to `hemWidth`, and a hem that rolls
     * round from the corners into one curve, `depth` lower in the middle.
     */
    coat: { top: 127, collar: 9, shoulder: { dx: 18, y: 142 }, hem: 210, hemWidth: 47, flare: 6, depth: 6 },
    buttons: { y: [152, 172], r: 2.6 },
    /** Soft sleeves hanging close to the cone, from the shoulders. */
    arms: { dx: 13, y: 139, length: 34, width: 6, swell: 10, angle: 0.44, hand: 6.5 },
    /**
     * Short legs tapering from the hem to the ankle (`width` to `ankle`), so
     * the figure narrows under the cone like a second, upside-down one.
     */
    legs: { dx: 11, top: 213, length: 19, width: 15, ankle: 7, shoe: { rx: 8.5, ry: 4.8 } },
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
  /** Rises when speaking; holds the face, the hair and the eyes. */
  head: Container;
  /** Squashed to blink. */
  eyes: Container;
  /** Scaled from its feet to breathe; holds the coat, arms and legs. */
  body: Container;
  /**
   * The user-made chibi's own parts, each a container at its pivot (hips,
   * shoulders), for poses (guide step 6). Elizabeth has none of these.
   */
  legs?: Container[];
  arms?: Container[];
  hair?: { back: Container; front: Container };
  mouth?: Container;
}

const color = (hex: string) => Number.parseInt(hex.slice(1), 16);
/** A colour mixed towards white (`amount` > 0) or towards the ink (< 0). */
function shade(base: number, amount: number): number {
  const target = amount > 0 ? 0xffffff : 0x1c2a33;
  const t = Math.abs(amount);
  const mix = (shift: number) => {
    const a = (base >> shift) & 0xff,
      b = (target >> shift) & 0xff;
    return Math.round(a + (b - a) * t) << shift;
  };
  return mix(16) | mix(8) | mix(0);
}

export function drawChibi(look: ChibiLook): ChibiParts {
  return look.base === "elizabeth" ? elizabeth(look) : stick(look);
}

/**
 * The user-made chibi: a dark bob with bangs, a white mochi-shaped face,
 * dot eyes with a shine, round cheeks and a small smile; a short neck; a
 * tall cone of a coat in the character's colour (after Monument Valley's
 * robe) with soft sleeves and small hands; short dark legs tapering down.
 */
function stick(look: ChibiLook): ChibiParts {
  const r = RIG.stick;
  const line = { ...r.line, cap: "round", join: "round" } as const;
  const coatColour = color(look.color);
  const view = new Container();
  const cx = r.head.x;

  // ---- Body: legs and neck behind the coat, then the coat, then the arms.
  const body = new Container();
  const legs = [-1, 1].map((side) => {
    const leg = new Container();
    leg.position.set(cx + side * r.legs.dx, r.legs.top);
    const { width: w, ankle, length } = r.legs;
    leg.addChild(
      new Graphics()
        .moveTo(-w / 2, 0)
        .lineTo(w / 2, 0)
        .quadraticCurveTo(w / 2 - 1, length * 0.6, ankle / 2, length)
        .lineTo(-ankle / 2, length)
        .quadraticCurveTo(-w / 2 + 1, length * 0.6, -w / 2, 0)
        .closePath()
        .fill(r.legColour)
        .stroke(line),
      new Graphics()
        .ellipse(side * 1.5, length + 1.5, r.legs.shoe.rx, r.legs.shoe.ry)
        .fill(r.shoes)
        .stroke(line),
    );
    return leg;
  });
  // The neck: a fill and its two sides only, so it flows out of the chin.
  const n = r.neck;
  const neck = new Graphics()
    .rect(cx - n.width / 2, n.top, n.width, n.bottom - n.top)
    .fill(r.paperShade)
    .moveTo(cx - n.width / 2, n.top)
    .lineTo(cx - n.width / 2, n.bottom)
    .moveTo(cx + n.width / 2, n.top)
    .lineTo(cx + n.width / 2, n.bottom)
    .stroke(line);
  const c = r.coat;
  // A bell, after chibi dresses: a rounded collar and soft shoulders, a
  // fitted top, flanks that flare out towards the hem, and the hem one
  // smile-shaped curve rolling round from the corners. The right half as
  // cubic curves from the collar's middle to the hem's; the left mirrors it.
  type Point = [number, number];
  type Curve = [Point, Point, Point, Point];
  const { dx: sx, y: sy } = c.shoulder;
  const bottom = c.hem + 4 + c.depth;
  const half: Curve[] = [
    [[cx, c.top - 0.5], [cx + c.collar * 0.45, c.top - 0.5], [cx + c.collar * 0.8, c.top + 1.2], [cx + c.collar, c.top + 3]],
    [[cx + c.collar, c.top + 3], [cx + c.collar + 6, c.top + 4.5], [cx + sx - 0.5, sy - 7], [cx + sx, sy]],
    [[cx + sx, sy], [cx + sx + 1.5, sy + 21], [cx + c.hemWidth - c.flare, c.hem - 26], [cx + c.hemWidth, c.hem - 8]],
    [[cx + c.hemWidth, c.hem - 8], [cx + c.hemWidth + 3, c.hem + 1], [cx + c.hemWidth * 0.5, bottom], [cx, bottom]],
  ];
  const mirror = (curve: Curve) => curve.map(([x, y]) => [2 * cx - x, y]) as Curve;
  const backwards = (curves: Curve[]) =>
    curves
      .slice()
      .reverse()
      .map(([p0, p1, p2, p3]) => [p3, p2, p1, p0] as Curve);
  const shift = (curve: Curve, by: number) => curve.map(([x, y]) => [x + by, y]) as Curve;
  const trace = (g: Graphics, curves: Curve[], move = true) => {
    if (move) g.moveTo(...curves[0][0]);
    for (const [, [ax, ay], [bx, by], [ex, ey]] of curves) g.bezierCurveTo(ax, ay, bx, by, ex, ey);
    return g;
  };
  const otherHalf = half.map(mirror);
  const cone = (g: Graphics) => trace(trace(g, half), backwards(otherHalf), false).closePath();
  // One soft vertical wash, lighter at the shoulders, like the sky.
  const wash = new FillGradient({
    start: { x: 0, y: 0 },
    end: { x: 0, y: 1 },
    colorStops: [
      { offset: 0, color: shade(coatColour, 0.26) },
      { offset: 0.6, color: coatColour },
      { offset: 1, color: shade(coatColour, -0.06) },
    ],
    textureSpace: "local",
  });
  const coat = cone(new Graphics()).fill(wash);
  // The plane away from the light: the right flank back to a line from the
  // collar to near the hem's middle.
  const away = trace(new Graphics(), half)
    .lineTo(cx + c.hemWidth * 0.45, bottom - 1)
    .lineTo(cx + c.collar * 0.2, c.top + 2)
    .closePath()
    .fill({ color: shade(coatColour, -0.22), alpha: 0.5 });
  // The pale edge facing the light: a strip just inside the left flank.
  const flank = otherHalf[2];
  const lit = trace(new Graphics(), [shift(flank, 2.5)])
    .lineTo(flank[3][0] + 7, flank[3][1]);
  trace(lit, backwards([shift(flank, 7)]), false)
    .closePath()
    .fill({ color: shade(coatColour, 0.5), alpha: 0.65 });
  const coatLine = cone(new Graphics()).stroke(line);
  const buttons = new Graphics();
  for (const y of r.buttons.y) buttons.circle(cx, y, r.buttons.r);
  buttons.fill(shade(coatColour, -0.45));
  const arms = [-1, 1].map((side) => {
    const arm = new Container();
    const a = r.arms;
    arm.position.set(cx + side * a.dx, a.y);
    // Hanging a little away from the cone.
    arm.rotation = -side * a.angle;
    // A soft sleeve: narrow at the shoulder, round and full at the wrist.
    const sleeve = new Graphics()
      .moveTo(-a.width / 2, 0)
      .quadraticCurveTo(-a.swell, a.length * 0.55, -a.swell * 0.8, a.length)
      .quadraticCurveTo(0, a.length + 4, a.swell * 0.8, a.length)
      .quadraticCurveTo(a.swell, a.length * 0.55, a.width / 2, 0)
      .quadraticCurveTo(0, -3, -a.width / 2, 0)
      .closePath()
      .fill(side < 0 ? shade(coatColour, 0.14) : shade(coatColour, -0.12))
      .stroke(line);
    const hand = new Graphics()
      .circle(0, a.length + a.hand * 0.7, a.hand)
      .fill(r.paper)
      .stroke(line);
    arm.addChild(hand, sleeve);
    return arm;
  });
  body.addChild(...legs, neck, coat, away, lit, coatLine, buttons, ...arms);
  // Breathing scales the body from the ground up.
  body.pivot.set(cx, RIG.height);
  body.position.set(cx, RIG.height);

  // ---- Head: the bob behind, the face, its features, the bangs in front.
  const head = new Container();
  const h = r.head;
  // The face's outline as points, from the chin round by the right.
  const outline = faceOutline(h);
  const flat = (points: number[][]) => points.flat();
  const b = r.bob;
  // Eased into the cut over the last `soft` units, so its corners are round.
  const soft = 9;
  const bob = outline.map(([x, y]) => {
    const grown = b.y + (y - b.y) * b.scale,
      from = b.cut - soft;
    return [
      cx + (x - cx) * b.scale,
      grown < from ? grown : from + soft * Math.tanh((grown - from) / soft),
    ];
  });
  const back = new Container();
  back.addChild(new Graphics().poly(flat(bob)).fill(r.hair).stroke(line));
  // The face: its shaded side (away from the light, and under the chin)
  // shows round a paler face set towards the light.
  const face = new Graphics()
    .poly(flat(outline))
    .fill(r.paperShade)
    .poly(flat(outline.map(([x, y]) => [cx - 4 + (x - cx) * 0.9, h.top + 1 + (y - h.top) * 0.94])))
    .fill(r.paper);
  // The outline, open where the neck joins the chin.
  const rim = outline.filter(([x, y]) => !(y > h.chin - 8 && Math.abs(x - cx) < r.neck.width / 2));
  const faceLine = new Graphics().moveTo(rim[0][0], rim[0][1]);
  for (const [x, y] of rim.slice(1)) faceLine.lineTo(x, y);
  faceLine.stroke(line);
  const cheeks = new Graphics();
  for (const side of [-1, 1]) cheeks.circle(cx + side * r.cheeks.dx, r.cheeks.y, r.cheeks.r);
  cheeks.fill({ color: r.cheek, alpha: 0.9 });
  const eyes = new Container();
  const eyeShapes = new Graphics();
  for (const side of [-1, 1]) eyeShapes.ellipse(side * r.eyes.dx, 0, r.eyes.rx, r.eyes.ry);
  eyeShapes.fill(r.line.color);
  // A small shine in each eye, towards the light.
  const shine = new Graphics();
  for (const side of [-1, 1])
    shine.circle(side * r.eyes.dx - r.eyes.rx * 0.35, -r.eyes.ry * 0.4, r.eyes.shine);
  shine.fill(0xffffff);
  eyes.addChild(eyeShapes, shine);
  eyes.position.set(cx, r.eyes.y);
  const mouth = new Container();
  mouth.addChild(
    new Graphics()
      .moveTo(-r.mouth.width / 2, 0)
      .quadraticCurveTo(0, r.mouth.depth * 2, r.mouth.width / 2, 0)
      .stroke({ ...line, width: line.width * 0.75 }),
  );
  mouth.position.set(cx, r.mouth.y);
  const front = new Container();
  const fringe = r.bangs;
  // The bangs cover the face above the cut, a little past its outline.
  const crown = outline
    .map(([x, y]) => [cx + (x - cx) * 1.03, h.wide + (y - h.wide) * 1.03])
    .filter(([, y]) => y <= fringe.y);
  const [right, left] = [crown[0], crown[crown.length - 1]];
  const sag = fringe.y + fringe.sag;
  const cut = (g: Graphics, from: number[], to: number[]) =>
    g
      .quadraticCurveTo((from[0] + cx) / 2, sag, cx, sag)
      .quadraticCurveTo((to[0] + cx) / 2, sag, to[0], to[1]);
  const bangs = new Graphics().moveTo(right[0], right[1]);
  for (const [x, y] of crown.slice(1)) bangs.lineTo(x, y);
  cut(bangs, left, right).closePath().fill(r.hair);
  // The lit side of the hair: a short, soft sheen at the upper left.
  const glint = outline
    .filter(([x, y]) => x < cx && y > 40 && y < 58)
    .map(([x, y]) => [cx + (x - cx) * 0.82, 70 + (y - 70) * 0.82]);
  const sheen = new Graphics().moveTo(glint[0][0], glint[0][1]);
  for (const [x, y] of glint.slice(1)) sheen.lineTo(x, y);
  sheen.stroke({ width: 3, color: r.hairLight, cap: "round", join: "round", alpha: 0.8 });
  front.addChild(
    bangs,
    sheen,
    // The fringe's cut, in the outline's ink.
    cut(new Graphics().moveTo(left[0], left[1]), left, right).stroke(line),
  );
  const strands = new Graphics();
  for (const [x0, y0, qx, qy, x1, y1] of r.strands)
    strands.moveTo(x0, y0).quadraticCurveTo(qx, qy, x1, y1);
  strands.stroke({ ...line, color: r.hair });
  front.addChild(strands);
  head.addChild(back, face, faceLine, cheeks, eyes, mouth, front);
  view.addChild(body, head);
  return { view, head, eyes, body, legs, arms, hair: { back, front }, mouth };
}

/**
 * The mochi face as points: four curves through the chin, the widest line
 * on each side and the crown, starting at the chin and going by the right.
 */
function faceOutline(h: { x: number; top: number; wide: number; chin: number; width: number }): number[][] {
  const { x: cx, top, wide, chin, width: w } = h;
  const crown = (wide - top) * 0.55,
    jaw = (chin - wide) * 0.55;
  const curves = [
    [cx, chin, cx + w * 0.55, chin, cx + w, wide + jaw, cx + w, wide],
    [cx + w, wide, cx + w, wide - crown, cx + w * 0.62, top, cx, top],
    [cx, top, cx - w * 0.62, top, cx - w, wide - crown, cx - w, wide],
    [cx - w, wide, cx - w, wide + jaw, cx - w * 0.55, chin, cx, chin],
  ];
  const points: number[][] = [];
  const steps = 32;
  for (const [x0, y0, x1, y1, x2, y2, x3, y3] of curves)
    for (let i = points.length ? 1 : 0; i <= steps; i++) {
      const t = i / steps,
        u = 1 - t;
      const a = u * u * u,
        b = 3 * u * u * t,
        c = 3 * u * t * t,
        d = t * t * t;
      points.push([a * x0 + b * x1 + c * x2 + d * x3, a * y0 + b * y1 + c * y2 + d * y3]);
    }
  points.pop();
  return points;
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
