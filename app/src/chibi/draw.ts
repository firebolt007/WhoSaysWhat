import { Container, Graphics } from "pixi.js";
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
   * from it, no gradients (those belong to the sky and the mountain), and
   * the scene's ink for the one thin, even outline. The head is about 44%
   * of the height.
   */
  stick: {
    line: { width: 2, color: 0x264b5b },
    /** Light and shade as flat planes: white, and the ink, at low opacity. */
    lit: { color: 0xffffff, alpha: 0.45 },
    shade: { color: 0x264b5b, alpha: 0.14 },
    paper: 0xfffaf0,
    paperShade: 0xf1e3cf,
    hair: 0x2b3f4c,
    hairLight: 0x3c5664,
    cheek: 0xeb937f,
    legColour: 0x3a4d59,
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
    /**
     * A loose, relaxed bell: from the collar, one convex curve down each
     * side to the hem's corner (no waist, never dipping in): it leaves the
     * collar at a soft slope (the shoulder) and falls to the corner nearly
     * straight down, so the cloth hangs. The hem rolls round from the
     * corners into one curve, `depth` lower in the middle.
     */
    coat: { top: 127, collar: 9, hem: 210, hemWidth: 47, depth: 6 },
    buttons: { y: [152, 172], r: 2.6 },
    /**
     * Arms out to the sides and relaxed, after standing-chibi references:
     * each sleeve's outer line leaves the coat's side `at` along it (0 to
     * 1), heading out `out` radians from vertical, and the sleeve curves
     * back towards hanging (`hang` at the cuff), as gravity would. A loose
     * sleeve: `width` at the shoulder widening to `cuff`; the hand below.
     */
    arms: { at: 0.22, out: 1.0, hang: 0.6, length: 36, width: 10, cuff: 14, hand: 6 },
    /**
     * Short legs tapering from the hem to the ankle (`width` to `ankle`), so
     * the figure narrows under the cone like a second, upside-down one.
     */
    legs: { dx: 11, top: 213, length: 19, width: 15, ankle: 7, shoe: { rx: 8.5, ry: 4.8 } },
  },
  /**
   * The built-ins' Elizabeth, after full-length pictures of her, the
   * cute ones most (chibi fan art, plush-like drawings): a plump white
   * robe worn over someone. One convex curve from the top to the hem's
   * corner: a round arch of a crown, sides that leave the circle still
   * heading a little outward and bulge gently to the widest points low
   * near the hem (never in), a short rounded base and a hem that is one
   * soft curve sagging in the middle; big yellow webbed duck feet flat on
   * the ground below it; two little flippers hanging at the sides. Round
   * eyes set wide with dot pupils and three short lashes each; a big
   * lens-shaped bill just under them, split by a line from tip to tip.
   * Light and shade stay flat planes. No sash: a costume is her wig.
   */
  elizabeth: {
    white: 0xfbf7ee,
    edge: 0xffffff,
    shade: { color: 0x264b5b, alpha: 0.08 },
    body: {
      x: 100,
      top: 22,
      /** The crown: a circle of this radius from the top. */
      arch: 60,
      /** The height where the sides leave the circle, still heading a little out. */
      depart: 70,
      /** The widest points, low: the sides bulge out to them, never in. */
      widest: { dx: 67, y: 194 },
      /** Where the rounded base corner ends and the hem runs across. */
      corner: { dx: 50, y: 218 },
      /** How far the hem's middle hangs below its corners. */
      sag: 5,
      /** The deeper plane begins this far right of the middle. */
      split: 16,
    },
    /**
     * Little flippers: a soft teardrop each, hanging behind the body at its
     * sides and drooping a little out, like a resting bird's. `length` 0 for none.
     */
    arms: { dx: 56, y: 122, length: 34, width: 8, swell: 8, angle: 0.35 },
    eyes: { dx: 25, y: 66, rx: 12, ry: 13.5, pupil: 2.6, lash: 6 },
    beak: { y: 100, rx: 41, upper: 20, lower: 15, color: 0xf6c445, deep: 0xdf9a2e, shadow: [4, 6] },
    /**
     * Duck feet: three round toes (`toe`) across `spread`, `reach` ahead
     * of the heel, on a fan; each turned out by `splay`; the heel under the
     * hem. In the bill's yellow.
     */
    feet: { dx: 26, y: 219, toe: 5.2, spread: 10, reach: 11.5, splay: 0.24 },
    /**
     * Costumes (`ChibiLook.outfit`) are wigs worn on the crown, after
     * pictures of each character; any other outfit is plain Elizabeth.
     * `volume` is how far the hair stands off the crown's circle.
     */
    wigs: {
      /**
       * Katsura: long straight blue-black hair. A fringe of soft points
       * just above the eyes (`bangs`: tips as [dx, y] from the side to the
       * middle, `rise` the scallop between them), and long locks falling
       * straight down the sides, `outer` to `inner` from the middle,
       * ending at `end` in two strand tips.
       */
      katsura: {
        hair: 0x1f2733,
        sheen: 0x4a5b78,
        volume: 5,
        lock: { outer: 68, inner: 46, end: 158 },
        bangs: [[44, 54], [30, 45], [15, 45], [0, 48]],
        rise: 6,
      },
      /**
       * Takasugi, after pictures of him (chibi and anime): short, messy,
       * dark purple hair cut in sharp strands, and the bandage round his
       * head over his left eye. The outline is straight segments between
       * tips, as [dx, y]: `left` from the inner edge, short by the face,
       * diagonally down and out to the longer hair at the back; the crown,
       * a smooth circle `volume` off Elizabeth's with a few soft `locks`
       * lifting out of it; `right` the same way back to its inner edge;
       * `bangs` from right to left, knife-like strands sweeping over the
       * bandaged eye, short above the other. Dark `strands` lines mark a few hair sections
       * (`pieces`); `sheen` catches the light on the left.
       */
      takasugi: {
        hair: 0x4b3c71,
        strands: 0x2e2549,
        sheen: 0x8d7cc4,
        volume: 4,
        /**
         * A few soft locks lifting out of the crown, each [angle (radians,
         * y down), height, lean (radians the tip leans the way the hair
         * flows)]: curved, not spiked.
         */
        locks: [[4.55, 8, 0.12], [5.05, 6, 0.12]],
        /**
         * The side hair: short at the front by the face, longer towards the
         * back, so its lower edge slopes down from the inner edge to the
         * outside, in a few small points. `left` runs from the inner edge to
         * the crown's side; `right` from the crown's side to the inner edge.
         */
        left: [[-44, 60], [-48, 71], [-51, 68], [-56, 82], [-59, 79], [-65, 96], [-65, 84]],
        right: [[65, 84], [65, 96], [59, 79], [56, 82], [51, 68], [48, 71], [45, 60]],
        bangs: [[38, 70], [31, 54], [24, 72], [16, 48], [8, 61], [1, 40], [-8, 50], [-14, 36], [-22, 45], [-29, 36], [-36, 45], [-42, 48]],
        /**
         * The bandage: a band `width` wide along a curve from high on the
         * left (under the hair) down over the right eye (`from`, `via`,
         * `to`, as [dx, y]), clipped to her head; `wraps` lines along it.
         * Linen, a shade darker than her white, so it reads as a bandage.
         */
        bandage: { from: [-66, 12], via: [-4, 24], to: [66, 98], width: 34, colour: 0xe9dfca, wraps: [-8, 0, 8] },
        /**
         * Hair sections: soft curves (from, via, to as [dx, y]) up from the
         * notches between the strands, flowing from the crown into the fringe.
         */
        pieces: [
          [[1, 40], [-5, 30], [-12, 26]],
          [[16, 48], [11, 34], [2, 26]],
          [[31, 54], [27, 40], [18, 30]],
          [[-14, 36], [-20, 30], [-27, 29]],
          [[-29, 36], [-34, 33], [-40, 36]],
          [[-51, 68], [-53, 61], [-55, 54]],
          [[-59, 79], [-61, 71], [-62, 63]],
          [[51, 68], [53, 61], [55, 54]],
          [[59, 79], [61, 71], [62, 63]],
        ],
      },
    },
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

type Point = [number, number];
/** A cubic curve: start, two controls, end. */
type Curve = [Point, Point, Point, Point];
/** A curve reflected across the vertical line at `cx`. */
const mirror = (curve: Curve, cx: number) => curve.map(([x, y]) => [2 * cx - x, y]) as Curve;
/** The same path run the other way. */
const backwards = (curves: Curve[]) =>
  curves
    .slice()
    .reverse()
    .map(([p0, p1, p2, p3]) => [p3, p2, p1, p0] as Curve);
const shift = (curve: Curve, by: number) => curve.map(([x, y]) => [x + by, y]) as Curve;
/** The point `t` (0 to 1) of the way along a curve. */
function pointOn([[x0, y0], [x1, y1], [x2, y2], [x3, y3]]: Curve, t: number): Point {
  const u = 1 - t;
  const [a, b, c, d] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  return [a * x0 + b * x1 + c * x2 + d * x3, a * y0 + b * y1 + c * y2 + d * y3];
}

/** The unit direction of a curve at `t` (0 to 1). */
function directionOn([[x0, y0], [x1, y1], [x2, y2], [x3, y3]]: Curve, t: number): Point {
  const u = 1 - t;
  const dx = 3 * (u * u * (x1 - x0) + 2 * u * t * (x2 - x1) + t * t * (x3 - x2));
  const dy = 3 * (u * u * (y1 - y0) + 2 * u * t * (y2 - y1) + t * t * (y3 - y2));
  const length = Math.hypot(dx, dy) || 1;
  return [dx / length, dy / length];
}

/** Joined curves as points, `steps` to a curve. */
function flatten(curves: Curve[], steps = 24): Point[] {
  const points: Point[] = [];
  curves.forEach(([[x0, y0], [x1, y1], [x2, y2], [x3, y3]], index) => {
    for (let i = index ? 1 : 0; i <= steps; i++) {
      const t = i / steps,
        u = 1 - t;
      const [a, b, c, d] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
      points.push([a * x0 + b * x1 + c * x2 + d * x3, a * y0 + b * y1 + c * y2 + d * y3]);
    }
  });
  return points;
}
/** Draws joined curves, starting a new path unless `move` is false. */
function trace(g: Graphics, curves: Curve[], move = true): Graphics {
  if (move) g.moveTo(...curves[0][0]);
  for (const [, [ax, ay], [bx, by], [ex, ey]] of curves) g.bezierCurveTo(ax, ay, bx, by, ex, ey);
  return g;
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
  // The cloth in daylight: the character's colour lifted a little.
  const coatColour = shade(color(look.color), 0.1);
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
  // A loose bell. The right half as cubic curves from the collar's middle
  // to the hem's; the left mirrors it. The side is one convex curve: it
  // leaves the collar at the same soft slope the collar ends on (the
  // shoulder), and its direction only ever turns downward, ending nearly
  // vertical at the hem's corner, so the cloth hangs and never dips in.
  const bottom = c.hem + 4 + c.depth;
  const half: Curve[] = [
    [[cx, c.top - 0.5], [cx + c.collar * 0.45, c.top - 0.5], [cx + c.collar - 3, c.top + 1], [cx + c.collar, c.top + 3]],
    [[cx + c.collar, c.top + 3], [cx + c.collar + 12, c.top + 11], [cx + c.hemWidth - 9, c.hem - 38], [cx + c.hemWidth, c.hem - 8]],
    [[cx + c.hemWidth, c.hem - 8], [cx + c.hemWidth + 3, c.hem + 1], [cx + c.hemWidth * 0.5, bottom], [cx, bottom]],
  ];
  const otherHalf = half.map((curve) => mirror(curve, cx));
  const cone = (g: Graphics) => trace(trace(g, half), backwards(otherHalf), false).closePath();
  const coat = cone(new Graphics()).fill(coatColour);
  // The plane away from the light: the right flank back to a line from the
  // collar to near the hem's middle.
  const away = trace(new Graphics(), half)
    .lineTo(cx + c.hemWidth * 0.45, bottom - 1)
    .lineTo(cx + c.collar * 0.2, c.top + 2)
    .closePath()
    .fill(r.shade);
  // The pale edge facing the light: a strip just inside the left flank.
  const flank = otherHalf[1];
  const lit = trace(new Graphics(), [shift(flank, 2.5)])
    .lineTo(flank[3][0] + 7, flank[3][1]);
  trace(lit, backwards([shift(flank, 7)]), false)
    .closePath()
    .fill(r.lit);
  const coatLine = cone(new Graphics()).stroke(line);
  const buttons = new Graphics();
  for (const y of r.buttons.y) buttons.circle(cx, y, r.buttons.r);
  buttons.fill(shade(coatColour, -0.45));
  // Arms out to the sides, relaxed. Each is drawn for the right side and
  // mirrored for the left. The sleeve is a loose tube along a curved spine:
  // it leaves the shoulder heading out (`out`) and curves back towards
  // hanging (`hang`), widening to the cuff. Its outer line starts on the
  // coat's outline at the shoulder; the top edge lies inside the coat in
  // the coat's colour and is not stroked, so there is no seam. The inner
  // line stops short of the armpit. The hand sits under the cuff.
  const a = r.arms;
  const shoulder = pointOn(half[1], a.at);
  const toward = (angle: number): Point => [Math.sin(angle), Math.cos(angle)];
  const [d0, d1, dm] = [toward(a.out), toward(a.hang), toward((a.out + a.hang) / 2)];
  const reach: Point = [dm[0] * a.length, dm[1] * a.length];
  const spine: Curve = [
    [0, 0],
    [(d0[0] * a.length) / 3, (d0[1] * a.length) / 3],
    [reach[0] - (d1[0] * a.length) / 3, reach[1] - (d1[1] * a.length) / 3],
    reach,
  ];
  const steps = 16;
  const outer: Point[] = [];
  const inner: Point[] = [];
  /** Points beside the spine, `by` units out from its middle (outer side positive). */
  const beside = (t: number, by: number): Point => {
    const [px, py] = pointOn(spine, t);
    const [tx, ty] = directionOn(spine, t);
    return [px + ty * by, py - tx * by];
  };
  const widthAt = (t: number) => a.width + (a.cuff - a.width) * t * t;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    outer.push(beside(t, widthAt(t) / 2));
    inner.push(beside(t, -widthAt(t) / 2));
  }
  // The spine starts half a sleeve inside the shoulder, so the outer line
  // starts on the coat's outline.
  const start: Point = [shoulder[0] - d0[1] * (a.width / 2), shoulder[1] + d0[0] * (a.width / 2)];
  const [ox, oy] = outer[steps];
  const [ix, iy] = inner[steps];
  // A rounded cuff: out along the hang direction and back.
  const round = 3;
  const cuff = (g: Graphics) =>
    g
      .quadraticCurveTo(ox + d1[0] * round, oy + d1[1] * round, reach[0] + d1[0] * round, reach[1] + d1[1] * round)
      .quadraticCurveTo(ix + d1[0] * round, iy + d1[1] * round, ix, iy);
  const sleeveShape = (g: Graphics) => {
    g.moveTo(...outer[0]);
    for (const point of outer.slice(1)) g.lineTo(...point);
    cuff(g);
    for (const point of inner.slice(0, -1).reverse()) g.lineTo(...point);
    return g.lineTo(inner[0][0] - d0[0] * 3, inner[0][1] - d0[1] * 3).closePath();
  };
  const arms = [-1, 1].map((side) => {
    const arm = new Container();
    arm.position.set(side < 0 ? 2 * cx - start[0] : start[0], start[1]);
    arm.scale.x = side;
    const hand = new Graphics()
      .circle(reach[0] + d1[0] * a.hand * 0.5, reach[1] + d1[1] * a.hand * 0.5, a.hand)
      .fill(r.paper)
      .stroke(line);
    const sleeve = sleeveShape(new Graphics()).fill(coatColour);
    // The sleeve away from the light takes the deeper plane; the one
    // facing it a pale strip along its outer edge, like the coat's.
    if (side > 0) sleeveShape(sleeve).fill(r.shade);
    else {
      const strip: Point[] = [];
      for (let i = 2; i <= steps - 2; i++) strip.push(beside(i / steps, widthAt(i / steps) / 2 - 1.5));
      for (let i = steps - 2; i >= 2; i--) strip.push(beside(i / steps, widthAt(i / steps) / 2 - 4.5));
      sleeve.poly(strip.flat()).fill(r.lit);
    }
    // The line: down the outer edge, round the cuff, up the inner edge.
    sleeve.moveTo(...outer[0]);
    for (const point of outer.slice(1)) sleeve.lineTo(...point);
    cuff(sleeve);
    const stop = Math.round(steps * 0.2);
    for (const point of inner.slice(stop, -1).reverse()) sleeve.lineTo(...point);
    sleeve.stroke(line);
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
  cheeks.fill({ color: r.cheek, alpha: 0.8 });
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
  sheen.stroke({ width: 2, color: r.hairLight, cap: "round", join: "round", alpha: 0.8 });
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

/** Where a polyline, walked in order, crosses the vertical line at `x`. */
function crossings(points: Point[], x: number): number[] {
  const found: number[] = [];
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1],
      [x1, y1] = points[i];
    if ((x0 <= x && x1 > x) || (x0 > x && x1 <= x)) found.push(y0 + ((x - x0) * (y1 - y0)) / (x1 - x0));
  }
  return found;
}

/** A built-in's Elizabeth, in her costume's wig if she has one. */
function elizabeth(look: ChibiLook): ChibiParts {
  const e = RIG.elizabeth;
  const line = { ...RIG.stick.line, cap: "round", join: "round" } as const;
  const view = new Container();
  const b = e.body;
  const cx = b.x;
  const at = ({ dx, y }: { dx: number; y: number }): Point => [cx + dx, y];
  const [widest, corner] = [at(b.widest), at(b.corner)];
  const middle: Point = [cx, corner[1] + b.sag];
  // Where the sides leave the crown's circle, and the circle's direction there.
  const centre = b.top + b.arch;
  const depart: Point = [cx + Math.sqrt(b.arch ** 2 - (b.depart - centre) ** 2), b.depart];
  const theta = Math.atan2(b.depart - centre, depart[0] - cx);
  const along: Point = [-Math.sin(theta), Math.cos(theta)];
  // A cubic's handle for a circular arc of this sweep.
  const handle = (4 / 3) * Math.tan((theta + Math.PI / 2) / 4) * b.arch;
  const trunk = widest[1] - depart[1];
  const K = 0.5523;
  // One convex curve from the top to the hem's corner: its direction turns
  // clockwise the whole way (right at the top, down and a little out where
  // the sides leave the circle, straight down at the widest point, left at
  // the corner), so the sides bulge and never dip. Then the hem, with
  // level tangents at its corner and its middle.
  const half: Curve[] = [
    [[cx, b.top], [cx + handle, b.top], [depart[0] - handle * along[0], depart[1] - handle * along[1]], depart],
    [
      depart,
      [depart[0] + trunk * 0.32 * along[0], depart[1] + trunk * 0.32 * along[1]],
      [widest[0], widest[1] - trunk * 0.4],
      widest,
    ],
    [widest, [widest[0], widest[1] + (corner[1] - widest[1]) * K], [corner[0] + (widest[0] - corner[0]) * K, corner[1]], corner],
    [corner, [corner[0] - 18, corner[1]], [cx + 22, middle[1]], middle],
  ];
  const otherHalf = half.map((curve) => mirror(curve, cx));
  const outline = (g: Graphics) => trace(trace(g, half), backwards(otherHalf), false).closePath();
  const right = flatten(half);
  /** Half the body's width at height `y` (above the hem's corner). */
  const widthAt = (y: number) => {
    for (let i = 1; i < right.length; i++) {
      const [x0, y0] = right[i - 1],
        [x1, y1] = right[i];
      if (y0 <= y && y <= y1) return x0 - cx + ((y - y0) * (x1 - x0)) / (y1 - y0);
    }
    return 0;
  };
  const flat = (points: Point[]) => points.flat();

  const body = new Container();
  // The feet first, so the hem covers their heels: a fan from the heel to
  // three round toes, joined by the webbing.
  const f = e.feet;
  const legs = [-1, 1].map((side) => {
    const leg = new Container();
    leg.position.set(cx + side * f.dx, f.y);
    leg.rotation = -side * f.splay;
    const foot = new Graphics()
      .moveTo(-6, -4)
      .lineTo(-f.spread - f.toe, f.reach - 2)
      .arc(-f.spread, f.reach, f.toe, Math.PI, Math.PI * 0.3, true)
      .arc(0, f.reach + 2.5, f.toe, Math.PI * 0.8, Math.PI * 0.2, true)
      .arc(f.spread, f.reach, f.toe, Math.PI * 0.7, 0, true)
      .lineTo(6, -4)
      .closePath()
      .fill(e.beak.color)
      .stroke(line);
    leg.addChild(foot);
    return leg;
  });
  const torso = outline(new Graphics()).fill(e.white);
  // The deeper plane away from the light: everything right of one vertical
  // line, like the shaded face of a post.
  const split = cx + b.split;
  const [splitTop, splitHem] = crossings(right, split);
  const away = new Graphics()
    .poly(flat([[split, splitTop], ...right.filter(([x]) => x > split), [split, splitHem]]))
    .fill(e.shade);
  // The pale edge facing the light: a narrow strip just inside the left side.
  const strip: Point[] = [];
  for (let y = b.top + 28; y <= corner[1] - 10; y += 2) strip.push([cx - widthAt(y) + 2, y]);
  for (let y = corner[1] - 10; y >= b.top + 28; y -= 2) strip.push([cx - widthAt(y) + 8, y]);
  const lit = new Graphics().poly(flat(strip)).fill({ color: e.edge, alpha: 0.9 });
  const torsoLine = outline(new Graphics()).stroke(line);
  // The flippers: narrow where they meet the body, round at the tip. They
  // hang behind the body, so its line passes in front of them and they
  // need no join. The one away from the light takes the deeper plane too.
  const ar = e.arms;
  const edge = (g: Graphics) =>
    g
      .moveTo(-ar.width / 2, 0)
      .quadraticCurveTo(-ar.swell, ar.length * 0.55, -ar.swell * 0.8, ar.length)
      .quadraticCurveTo(0, ar.length + 4, ar.swell * 0.8, ar.length)
      .quadraticCurveTo(ar.swell, ar.length * 0.55, ar.width / 2, 0);
  const flipper = (g: Graphics, style: number | { color: number; alpha: number }) =>
    edge(g).lineTo(ar.width / 2, -2).lineTo(-ar.width / 2, -2).closePath().fill(style);
  const arms = [-1, 1].map((side) => {
    const arm = new Container();
    arm.position.set(cx + side * ar.dx, ar.y);
    arm.rotation = -side * ar.angle;
    if (ar.length > 0) {
      const shape = flipper(new Graphics(), e.white);
      if (side > 0) flipper(shape, e.shade);
      edge(shape).stroke(line);
      arm.addChild(shape);
    }
    return arm;
  });
  body.addChild(...legs, ...arms, torso, away, lit, torsoLine);
  body.pivot.set(cx, RIG.height);
  body.position.set(cx, RIG.height);

  const head = new Container();
  const eyes = new Container();
  const ey = e.eyes;
  const whites = new Graphics();
  for (const side of [-1, 1]) whites.ellipse(side * ey.dx, 0, ey.rx, ey.ry);
  whites.fill(e.edge).stroke(line);
  const pupils = new Graphics();
  for (const side of [-1, 1]) pupils.circle(side * ey.dx - side * 1.5, 1, ey.pupil);
  pupils.fill(line.color);
  // Three short lashes on top of each eye, fanned out.
  const lashes = new Graphics();
  for (const side of [-1, 1])
    for (const angle of [-2.05, -1.57, -1.09]) {
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      const x = side * ey.dx;
      lashes
        .moveTo(x + c * ey.rx, s * ey.ry)
        .lineTo(x + c * (ey.rx + ey.lash), s * (ey.ry + ey.lash));
    }
  lashes.stroke({ ...line, width: line.width * 0.75 });
  eyes.addChild(whites, pupils, lashes);
  eyes.position.set(cx, ey.y);
  // The bill: a lens pointed at both ends, the line across its middle. The
  // lower half is the mouth, so it can open.
  const k = e.beak;
  const upper: Curve = [[-k.rx, 0], [-k.rx * 0.6, -k.upper * 1.33], [k.rx * 0.6, -k.upper * 1.33], [k.rx, 0]];
  const lower: Curve = [[k.rx, 0], [k.rx * 0.55, k.lower * 1.33], [-k.rx * 0.55, k.lower * 1.33], [-k.rx, 0]];
  const seam: Curve = [[-k.rx, 0], [-k.rx * 0.4, 3], [k.rx * 0.4, 3], [k.rx, 0]];
  // Its flat shadow: the lower half again, a little down and to the right,
  // under the bill so only a crescent shows.
  const shadow = trace(new Graphics(), [seam]);
  trace(shadow, [lower], false).closePath().fill({ color: e.shade.color, alpha: 0.12 });
  shadow.position.set(cx + k.shadow[0], k.y + k.shadow[1]);
  const top = trace(new Graphics(), [upper]);
  trace(top, backwards([seam]), false).closePath().fill(k.color);
  // A pale glint on the upper half, towards the light.
  const glint = new Graphics()
    .ellipse(-k.rx * 0.35, -k.upper * 0.5, k.rx * 0.22, k.upper * 0.18)
    .fill({ color: e.edge, alpha: 0.55 });
  const jaw = trace(new Graphics(), [seam]);
  trace(jaw, [lower], false).closePath().fill(k.deep);
  const bill = trace(trace(new Graphics(), [upper]), [lower], false).closePath().stroke(line);
  const cut = trace(new Graphics(), [seam]).stroke({ ...line, width: line.width * 0.85 });
  const mouth = new Container();
  mouth.addChild(jaw);
  const beak = new Container();
  beak.addChild(top, glint, mouth, bill, cut);
  beak.position.set(cx, k.y);
  // The costume's wig, over the crown and in front of the eyes. Takasugi's
  // bandage lies on her face: under the bill and the hair, over the eye.
  const front = new Container();
  const under = new Container();
  if (look.outfit === "katsura") front.addChild(katsuraWig());
  if (look.outfit === "takasugi") {
    const { bandage, hair } = takasugiWig(outline(new Graphics()).fill(e.white));
    under.addChild(bandage);
    front.addChild(hair);
  }
  head.addChild(shadow, eyes, under, beak, front);
  view.addChild(body, head);
  return { view, head, eyes, body, legs, arms, mouth, hair: { back: new Container(), front } };
}

/** A short path of points, built from lines and quadratic curves. */
function path(start: Point) {
  const points: Point[] = [start];
  const api = {
    points,
    line(to: Point) {
      points.push(to);
      return api;
    },
    quad([qx, qy]: Point, [x1, y1]: Point, steps = 10) {
      const [x0, y0] = points[points.length - 1];
      for (let i = 1; i <= steps; i++) {
        const t = i / steps,
          u = 1 - t;
        points.push([u * u * x0 + 2 * u * t * qx + t * t * x1, u * u * y0 + 2 * u * t * qy + t * t * y1]);
      }
      return api;
    },
    arc(cx: number, cy: number, r: number, from: number, to: number, steps = 32) {
      for (let i = 1; i <= steps; i++) {
        const a = from + ((to - from) * i) / steps;
        points.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
      }
      return api;
    },
    /** Soft points: a scallop rising `rise` between each tip and the next. */
    tips(tips: readonly (readonly [number, number])[], cx: number, rise: number) {
      for (const [dx, y] of tips) {
        const [x0, y0] = points[points.length - 1];
        api.quad([(x0 + cx + dx) / 2, Math.min(y0, y) - rise], [cx + dx, y]);
      }
      return api;
    },
  };
  return api;
}

/** A wig's shape: its fill, one even line round it, and a sheen on the lit side. */
function wigShape(outline: Point[], hair: number, sheen: Point[][], sheenColour: number): Container {
  const line = { ...RIG.stick.line, cap: "round", join: "round" } as const;
  const wig = new Container();
  const shape = new Graphics().poly(outline.flat()).fill(hair).stroke(line);
  const light = new Graphics();
  for (const stroke of sheen) {
    light.moveTo(...stroke[0]);
    for (const point of stroke.slice(1)) light.lineTo(...point);
  }
  light.stroke({ width: 2.5, color: sheenColour, cap: "round", join: "round" });
  wig.addChild(shape, light);
  return wig;
}

/**
 * Katsura's wig: long straight blue-black hair. The right half runs from
 * the crown's top down the side, across the lock's two tips, up the
 * lock's inner edge and along the fringe to the middle; the left mirrors it.
 */
function katsuraWig(): Container {
  const b = RIG.elizabeth.body;
  const w = RIG.elizabeth.wigs.katsura;
  const cx = b.x,
    centre = b.top + b.arch,
    r = b.arch + w.volume;
  const { outer, inner, end } = w.lock;
  const right = path([cx, centre - r])
    .arc(cx, centre, r, -Math.PI / 2, 0)
    .line([cx + outer, end])
    .line([cx + outer - 5, end + 8])
    .line([cx + outer - 10, end + 1])
    .line([cx + outer - 15, end + 6])
    .line([cx + inner, end - 2])
    .quad([cx + inner + 2, (end + w.bangs[0][1]) / 2], [cx + w.bangs[0][0], w.bangs[0][1]])
    .tips(w.bangs.slice(1), cx, w.rise).points;
  const left = right
    .slice(1, -1)
    .reverse()
    .map(([x, y]) => [2 * cx - x, y] as Point);
  // Light from the left: a band round the crown and a strand down the lock.
  const crownLight = path([cx + (r - 9) * Math.cos(-2.55), centre + (r - 9) * Math.sin(-2.55)]).arc(
    cx,
    centre,
    r - 9,
    -2.55,
    -1.95,
    12,
  ).points;
  const strand = path([cx - outer + 7, centre + 16]).quad([cx - outer + 6, end - 30], [cx - outer + 8, end - 10]).points;
  return wigShape([...right, ...left], w.hair, [crownLight, strand], w.sheen);
}

/**
 * Takasugi's wig and bandage. The hair is not mirrored: from the left
 * inner edge down to the sharp ends at the left cheek, over the crown and
 * its spikes, down to the ends at the right cheek, up the right inner edge
 * and back along the fringe of sharp strands. The bandage is clipped to
 * `silhouette` (Elizabeth's outline), which it takes as its mask.
 */
function takasugiWig(silhouette: Graphics): { bandage: Container; hair: Container } {
  const b = RIG.elizabeth.body;
  const w = RIG.elizabeth.wigs.takasugi;
  const line = { ...RIG.stick.line, cap: "round", join: "round" } as const;
  const cx = b.x,
    centre = b.top + b.arch,
    r = b.arch + w.volume;
  const at = ([dx, y]: readonly [number, number]): Point => [cx + dx, y];

  // The bandage: a band along a curve, its edges `width` apart.
  const k = w.bandage;
  const curve = path(at(k.from)).quad(at(k.via), at(k.to), 32).points;
  const alongside = (by: number, from = 0) =>
    curve.slice(from).map(([x, y], i, all) => {
      const [x0, y0] = all[Math.max(0, i - 1)],
        [x1, y1] = all[Math.min(all.length - 1, i + 1)];
      const length = Math.hypot(x1 - x0, y1 - y0) || 1;
      return [x + ((y1 - y0) / length) * by, y - ((x1 - x0) / length) * by] as Point;
    });
  const content = new Container();
  const band = new Graphics()
    .poly([...alongside(k.width / 2), ...alongside(-k.width / 2).reverse()].flat())
    .fill(k.colour)
    .stroke(line);
  const wraps = new Graphics();
  for (const by of k.wraps) {
    const [first, ...rest] = alongside(by, 10);
    wraps.moveTo(...first);
    for (const point of rest) wraps.lineTo(...point);
  }
  wraps.stroke({ width: 1.4, color: line.color, alpha: 0.45, cap: "round" });
  content.addChild(band, wraps);
  content.mask = silhouette;
  const bandage = new Container();
  bandage.addChild(content, silhouette);

  // The hair.
  const outline = path(at(w.left[0]));
  for (const point of w.left.slice(1)) outline.line(at(point));
  // The crown: smooth over the top from side to side, with a few soft
  // locks lifting out of it. Each lock's edges are curves bending the same
  // way, so it leans with the hair's flow and ends in a soft point.
  const onCrown = (angle: number, radius = r): Point => [cx + radius * Math.cos(angle), centre + radius * Math.sin(angle)];
  outline.line(onCrown(Math.PI));
  let from = Math.PI;
  for (const [angle, height, lean] of w.locks) {
    const base = 0.09;
    outline.arc(cx, centre, r, from, angle - base, 12);
    outline.quad(onCrown(angle - base + lean * 0.3, r + height * 0.7), onCrown(angle + lean, r + height), 8);
    outline.quad(onCrown(angle + base * 0.6 + lean * 0.4, r + height * 0.35), onCrown(angle + base), 8);
    from = angle + base;
  }
  outline.arc(cx, centre, r, from, Math.PI * 2, 12);
  for (const point of [...w.right, ...w.bangs]) outline.line(at(point));
  // A few hair sections: soft curves up from the notches between strands.
  const strands = new Graphics();
  for (const [from, via, to] of w.pieces) {
    const [first, ...rest] = path(at(from)).quad(at(via), at(to), 10).points;
    strands.moveTo(...first);
    for (const point of rest) strands.lineTo(...point);
  }
  strands.stroke({ width: 1.4, color: w.strands, cap: "round", join: "round" });
  // Light from the left: a band round the crown and two sharp streaks.
  const crownLight = path([cx + (r - 9) * Math.cos(3.75), centre + (r - 9) * Math.sin(3.75)]).arc(
    cx,
    centre,
    r - 9,
    3.75,
    4.2,
    10,
  ).points;
  const hair = wigShape(outline.points, w.hair, [crownLight, [at([-24, 24]), at([-19, 31])], [at([-10, 22]), at([-6, 28])]], w.sheen);
  hair.addChild(strands);
  return { bandage, hair };
}
