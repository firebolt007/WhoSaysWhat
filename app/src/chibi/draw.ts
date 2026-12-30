import { Container, FillGradient, Graphics, GraphicsPath } from "pixi.js";
import type { FaceName, PoseName } from "../avatar/pose";
import type { ChibiLook } from "./id";

// Artwork coordinates are shared by the adapter, the poses and the thumbnails.
// Feet touch the bottom of the frame. The scene supplies the contact shadow.
export const RIG = {
  width: 200,
  height: 240,
  sit: { width: 200, height: 180 },
  lie: { width: 320, height: 120 },
  ink: 0x26475b,
  stick: {
    hair: 0x263f52,
    sheen: 0x49677d,
    skin: 0xfff5e9,
    shade: 0xffe3ca,
    cheek: 0xffd2b6,
    eyes: { dx: 17.5, y: 87, rx: 5.3, ry: 6.1, shine: 1.7 },
    cheeks: { dx: 27.5, y: 97, rx: 5.9, ry: 5 },
    mouth: { y: 97, width: 7, depth: 2.4 },
    // Support point on the back of the prone figure, in its own frame.
    back: { x: 202, y: 51 },
    shoulders: { dx: 16, y: 133 },
    feet: { dx: 10, y: 230, rx: 7.6, ry: 4.7 },
  },
  elizabeth: {
    white: 0xeff5f5,
    light: 0xfffdf5,
    shade: 0xcbdfe7,
    eyes: { dx: 25.8, y: 89.5, r: 11, rim: 0xaac6d5, pupil: 2.8 },
    beak: { y: 115, rx: 21.5, upper: 13, lower: 11.5, light: 0xffdf5c, deep: 0xffb913 },
    back: { x: 204, y: 44 },
    arms: { dx: 62, y: 139 },
    feet: { dx: 26, y: 221, color: 0xffd543 },
    wigs: {
      katsura: { hair: 0x384f68, sheen: 0x779bc3 },
      takasugi: { hair: 0x62537e, sheen: 0xbda2d2, linen: 0xfffaeb, wraps: 0xe7ddc9 },
    },
  },
} as const;

export interface ChibiParts {
  view: Container;
  frame: { width: number; height: number };
  /** Only a prone drawing has a surface another member can rest on. */
  back?: { x: number; y: number };
  setFace(face: FaceName): void;
  /** Rises when speaking, carrying the face and both layers of hair. */
  head: Container;
  /** Blinks about the eye line. */
  eyes: Container;
  /** Breathes about the floor. */
  body: Container;
  legs: Container[];
  arms: Container[];
  hair: { back: Container; front: Container };
  mouth: Container;
  accents: Graphics;
}

// Paths use the same coordinates as the rig. Keep the outlines as cubic
// curves so each silhouette can be drawn at any scale without a bitmap.
function shape(path: string, fill: number | FillGradient): Graphics {
  return new Graphics().path(new GraphicsPath(path)).fill(fill);
}

const cx = RIG.width / 2;
const sides = [-1, 1] as const;

/** Keep the artwork in frame coordinates while moving a joint's pivot. */
function joint(x: number, y: number): Container {
  const part = new Container();
  part.pivot.set(x, y);
  part.position.set(x, y);
  return part;
}

// Belly anchors in the upper drawing. A narrow, curved support lets the
// belly settle lower. Move the third member forward over the shorter robe.
const CONTACT = {
  stick: { x: 164, y: 104 },
  elizabeth: { x: 164, y: 112 },
  draped: { x: 171, y: 101 },
} as const;

/** Bottom member on the floor, then the weight of each belly on the back below. */
export function drawStack(members: readonly ChibiLook[]) {
  const view = new Container();
  const layers = members.map((member, i) => drawChibi(member, "lie", i > 0));
  for (const [i, layer] of layers.entries()) {
    if (i > 0) {
      const lower = layers[i - 1]!;
      const back = lower.back!;
      const belly = i === 1 ? CONTACT[members[0]!.base] : CONTACT.draped;
      layer.view.position.set(lower.view.x + back.x - belly.x, lower.view.y + back.y - belly.y);
    }
    view.addChild(layer.view);
  }
  return { view, layers };
}

/** Build one drawing. Walking uses the standing joints. Thumbnails need only stand. */
export function drawChibi(look: ChibiLook, pose: PoseName = "stand", draped = false): ChibiParts {
  const profile = pose === "lie";
  const back = RIG[look.base].back;
  const seated = pose === "sit";
  const frame = profile ? RIG.lie : seated ? RIG.sit : { width: RIG.width, height: RIG.height };
  const view = new Container();
  const body = joint(frame.width / 2, frame.height);
  const head = new Container();
  const hair = { back: new Container(), front: new Container() };
  const { eyes, mouth, cheeks, accents, setFace } = drawFace(look, profile);
  const parts: ChibiParts = {
    view, head, body, eyes, hair, mouth, accents, legs: [], arms: [], setFace, frame,
    back: profile ? (draped ? { x: 190, y: back.y } : back) : undefined,
  };
  view.addChild(body, head);
  if (look.base === "elizabeth") {
    if (profile) elizabethLie(parts, draped, look.outfit);
    else {
      if (seated) elizabethSit(parts);
      else elizabethStand(parts);
      if (look.outfit === "katsura") katsuraWig(hair.front, seated);
      if (look.outfit === "takasugi") takasugiWig(hair.front);
    }
  } else {
    const fabric = cloth(look.color, pose);
    view.once("destroyed", () => fabric.destroy());
    if (profile) stickLie(parts, fabric, draped);
    else {
      if (seated) stickSit(parts, fabric);
      else stickStand(parts, fabric);
      stickHead(parts);
    }
  }
  if (profile && draped) {
    // Tilt the head as a unit so the cheek hangs down without stretching the face.
    head.pivot.set(105, 99);
    head.position.set(105, 103);
    head.rotation = -0.10;
  }
  head.addChild(cheeks, eyes, mouth, hair.front, accents);
  setFace("neutral");
  return parts;
}

/** Fixed eye slots let a blink scale the eyes without moving the cheeks or the sparkle. */
function drawFace(look: ChibiLook, profile: boolean) {
  const bird = look.base === "elizabeth";
  const eyes = new Container();
  const mouth = new Graphics();
  const cheeks = new Graphics();
  const accents = new Graphics();
  const e = RIG[look.base].eyes;
  cheeks.visible = !bird;
  mouth.visible = bird || !profile;
  if (profile) eyes.position.set(bird ? 53 : 47, bird ? 99 : 102);
  else eyes.position.set(cx, e.y);
  const slots = profile || (bird && look.outfit === "takasugi") ? [-1] : sides;
  const pupils = slots.map((side) => {
    const eye = eyes.addChild(new Graphics());
    eye.x = profile ? 0 : side * e.dx;
    return { eye, side };
  });
  if (bird) {
    const b = RIG.elizabeth.beak;
    if (profile) {
      mouth.position.set(37, 115);
      mouth.moveTo(-16, 0).quadraticCurveTo(-6, -19, 15, 0).closePath().fill(b.light)
        .moveTo(-16, 0).lineTo(15, 0).lineTo(16, 3).quadraticCurveTo(1, 5, -17, 3).fill(b.deep);
    } else {
      mouth.position.set(cx, b.y);
      mouth.moveTo(-b.rx, 0).bezierCurveTo(-b.rx, -b.upper * 1.33, b.rx, -b.upper * 1.33, b.rx, 0)
        .closePath().fill(b.light)
        .moveTo(-b.rx, 0).bezierCurveTo(-b.rx, b.lower * 1.33, b.rx, b.lower * 1.33, b.rx, 0)
        .closePath().fill(b.deep);
    }
  } else if (profile) {
    cheeks.ellipse(59, 110, 5, 4).fill(RIG.stick.cheek);
  } else {
    const c = RIG.stick.cheeks;
    for (const side of sides) cheeks.ellipse(cx + side * c.dx, c.y, c.rx, c.ry).fill(RIG.stick.cheek);
    mouth.position.set(cx, RIG.stick.mouth.y);
  }

  let previous: FaceName | undefined;
  function setFace(request: FaceName) {
    const face = profile && request !== "sleepy" ? "neutral" : request;
    if (face === previous) return;
    previous = face;
    for (const { eye, side } of pupils) drawEye(eye.clear(), face, bird, side);
    if (!bird && !profile) drawMouth(mouth.clear(), face);
    // Keep brows readable over the fringe and Takasugi's bandage, even during a blink.
    accents.visible = face === "serious" || face === "smug";
    if (accents.visible) drawAccents(accents.clear(), face, bird, slots);
  }
  return { eyes, mouth, cheeks, accents, setFace };
}

function drawAccents(g: Graphics, face: FaceName, bird: boolean, slots: readonly number[]) {
  const eyes = bird ? RIG.elizabeth.eyes : RIG.stick.eyes;
  for (const side of slots) {
    const x = cx + side * eyes.dx;
    const w = side * (bird ? 8 : 5.5);
    if (face === "serious") g.moveTo(x - w, eyes.y - 5).lineTo(x + w, eyes.y - 12);
    else g.moveTo(x - w, eyes.y - 8).quadraticCurveTo(x, eyes.y - 15, x + w, eyes.y - 12);
  }
  g.stroke({ color: RIG.ink, width: bird ? 2.8 : 2.2, cap: "round" });
  if (face !== "smug") return;
  const x = bird ? 162 : 154;
  for (const [x0, y, r] of [[x, 40, 9], [x + 10, 53, 5]]) {
    g.moveTo(x0, y - r).quadraticCurveTo(x0 + 1, y - 1, x0 + r, y)
      .quadraticCurveTo(x0 + 1, y + 1, x0, y + r)
      .quadraticCurveTo(x0 - 1, y + 1, x0 - r, y)
      .quadraticCurveTo(x0 - 1, y - 1, x0, y - r).fill(0xffbf22);
  }
}

function drawEye(g: Graphics, face: FaceName, bird: boolean, side: number) {
  const ink = RIG.ink;
  const pen = { color: ink, width: bird ? 2.8 : 2.2, cap: "round" as const, join: "round" as const };
  const w = bird ? 8 : 5.5;
  const e = RIG.stick.eyes;
  const b = RIG.elizabeth.eyes;
  switch (face) {
    case "happy":
    case "sleepy": {
      const y = face === "happy" ? 2 : -1;
      g.moveTo(-w, y).quadraticCurveTo(0, -y * (bird ? 6 : 5), w, y).stroke(pen);
      return;
    }
    case "angry":
      g.moveTo(side * w, -w).lineTo(-side * w, 0).lineTo(side * w, w).stroke(pen);
      return;
    case "smug":
      if (bird) g.moveTo(-w, 3).quadraticCurveTo(0, -w * 1.4, w, 2).stroke(pen);
      else g.moveTo(side * w, -3).lineTo(-side * w, 0).lineTo(side * w, 3).stroke(pen);
      return;
    case "touched": {
      const r = bird ? 10 : 7;
      g.circle(0, 0, r).fill(ink)
        .circle(-r * 0.22, -r * 0.28, r * 0.42).circle(r * 0.41, r * 0.32, r * 0.16).fill(0xffffff)
        .ellipse(side * r * 0.33, r + 0.8, r * 0.52, r * 0.25).fill(0x77d4ed);
      return;
    }
  }
  if (bird || face === "surprised") {
    const r = bird ? (face === "surprised" ? 13 : b.r) : 8;
    if (bird && face !== "serious") {
      for (const x of [-6, 0, 6]) g.moveTo(x, -9).lineTo(x * 1.5, x ? -13.5 : -16);
      g.stroke({ color: ink, width: 0.9, cap: "round" });
    }
    g.circle(0, 0, r + 0.6).fill(b.rim).circle(0, 0, r - 0.6).fill(0xffffff)
      .circle(0, 0, face === "surprised" ? 1.7 : b.pupil).fill(ink);
  } else {
    g.ellipse(0, 0, e.rx, e.ry).fill(ink).circle(-1.6, -2.2, e.shine).fill(0xffffff);
  }
}

function drawMouth(g: Graphics, face: FaceName) {
  const { width, depth } = RIG.stick.mouth;
  const pen = { color: RIG.ink, width: 1.7, cap: "round" as const };
  switch (face) {
    case "happy":
      g.moveTo(-4.5, 0).lineTo(4.5, 0).quadraticCurveTo(0, 14, -4.5, 0).fill(RIG.ink);
      break;
    case "surprised":
      g.circle(0, 0, 2.8).fill(RIG.ink);
      break;
    case "serious":
      g.moveTo(-4, 1).lineTo(4, 1).stroke(pen);
      break;
    case "angry":
      g.moveTo(-5, 2).quadraticCurveTo(0, -5, 5, 2).stroke(pen);
      break;
    case "smug":
      g.moveTo(-6, 1).quadraticCurveTo(1, 5, 8, -3).lineTo(9, -1).stroke(pen);
      break;
    default:
      g.moveTo(-width / 2, 0).quadraticCurveTo(0, depth * 2, width / 2, 0).stroke(pen);
  }
}

/** One dye for the whole robe. The midtone is the character's selected colour. */
function cloth(color: string, pose: PoseName): FillGradient {
  const base = Number.parseInt(color.slice(1), 16);
  const mix = (target: number, amount: number) => {
    const channel = (shift: number) => {
      const a = (base >> shift) & 255;
      const b = (target >> shift) & 255;
      return Math.round(a + (b - a) * amount) << shift;
    };
    return channel(16) | channel(8) | channel(0);
  };
  return new FillGradient({
    // The sleeves and torso share one light source in drawing coordinates.
    textureSpace: "global",
    start: pose === "lie" ? { x: 150, y: 49 } : { x: 65, y: pose === "sit" ? 108 : 143 },
    end: pose === "lie" ? { x: 180, y: 132 } : { x: 135, y: pose === "sit" ? 174 : 212 },
    colorStops: [
      { offset: 0, color: mix(0xfffaf0, 0.39) },
      { offset: 0.64, color: base },
      { offset: 1, color: mix(0x182b3c, 0.22) },
    ],
  });
}

/** The same face and bob sit above the robe or the raised knees. */
function stickHead({ head, hair }: ChibiParts) {
  const r = RIG.stick;
  // The outer tips sweep away from the cheeks in three short locks per side.
  hair.back.addChild(shape(`M100 26 C69 26 44 54 46 86
    Q47 103 35 99 Q41 106 51 100 Q49 107 43 108
    Q51 112 58 105 Q58 110 54 113 Q62 114 68 108
    Q100 112 132 108 Q138 114 146 113 Q142 110 142 105
    Q149 112 157 108 Q151 107 149 100 Q159 106 165 99
    Q153 103 154 86 C156 54 131 26 100 26 Z`, r.hair));
  const face = shape(`M100 35 C73 35 56 60 56 85
    C56 105 74 116 100 116 C126 116 144 105 144 85
    C144 60 127 35 100 35 Z`, r.shade);
  const lit = shape(`M100 35 C73 35 56 60 56 85
    C56 104 73 114 98 114 C124 114 142 103 142 84
    C142 60 127 35 100 35 Z`, r.skin);
  hair.front.addChild(
    shape("M59 61 C69 21 131 21 141 61 Q100 73 59 61 Z", r.hair),
    shape("M66 54 Q71 41 85 37 Q87 37 84 40 L70 55 Q65 58 66 54 Z", r.sheen),
    new Graphics()
      .moveTo(96, 27).quadraticCurveTo(89, 15, 77, 21)
      .moveTo(104, 27).quadraticCurveTo(111, 15, 123, 21)
      .stroke({ color: r.hair, width: 2.8, cap: "round" }),
  );
  head.addChild(hair.back, face, lit);
}

/** V6. A loose ankle-length robe over two tiny independent shoes. */
function stickStand({ body, legs, arms }: ChibiParts, fabric: FillGradient) {
  const r = RIG.stick;
  for (const side of sides) {
    const f = r.feet;
    const leg = new Container();
    leg.position.set(cx + side * f.dx, f.y);
    leg.addChild(new Graphics().ellipse(0, 3.5, f.rx, f.ry).fill(RIG.ink));
    legs.push(leg);
    body.addChild(leg);
  }

  // The neck overlaps the chin even at the top of a speaking bounce.
  body.addChild(
    new Graphics().roundRect(93, 106, 14, 24, 5).fill(r.shade),
    shape("M93 111 L107 111 L107 121 Q99 121 93 118 Z", 0xf9d5ba),
  );
  for (const side of sides) {
    const arm = joint(cx + side * r.shoulders.dx, r.shoulders.y);
    const hand = new Graphics().ellipse(cx + side * 33, 181, 5.3, 7).fill(r.shade);
    const sleeve = side < 0
      ? "M90 123 C77 127 69 151 61 171 Q58 180 74 183 L87 159 Z"
      : "M110 123 C123 127 131 151 139 171 Q142 180 126 183 L113 159 Z";
    arm.addChild(hand, shape(sleeve, fabric));
    arms.push(arm);
    body.addChild(arm);
  }
  // Slim shaded wedges separate the sleeves from the robe at thumbnail size.
  const folds = shape(`M80 142 Q78 167 72 185 Q78 183 80 142 Z
    M120 142 Q122 167 128 185 Q122 183 120 142 Z`, RIG.ink);
  folds.alpha = 0.14;
  const robe = shape(`M93 122 Q100 130 107 122
    C121 124 123 142 124 153 Q134 203 135 222
    Q136 229 129 230 Q100 235 71 230 Q64 229 65 222
    Q66 203 76 153 C77 142 79 124 93 122 Z`, fabric);
  body.addChild(robe, folds);
}

/** The robe stretches over both knees. Cuffs curl around them towards the centre. */
function stickSit({ body, arms, legs }: ChibiParts, fabric: FillGradient) {
  body.addChild(shape(`M71 105 Q100 115 131 105
    C144 111 149 143 149 159 Q149 178 130 178 L70 178
    Q49 178 53 165 Q56 156 59 150 Q54 120 71 105 Z`, fabric));
  const folds = new Graphics();
  for (const side of sides) {
    folds.ellipse(cx + side * 15, 142, 18, 30);
  }
  folds.fill(RIG.ink).alpha = 0.18;
  body.addChild(folds);
  for (const side of sides) {
    const x = cx + side * 16;
    body.addChild(new Graphics().ellipse(x, 142, 15, 28).fill(fabric));
    const arm = joint(cx + side * 33, 118);
    const cuff = side < 0
      ? "M67 115 Q45 133 57 151 Q65 161 82 155 Q80 145 85 134 Q61 134 67 115 Z"
      : "M133 115 Q155 133 143 151 Q135 161 118 155 Q120 145 115 134 Q139 134 133 115 Z";
    const shadow = shape(cuff, RIG.ink);
    shadow.y = 3;
    shadow.alpha = 0.12;
    const hand = new Graphics().roundRect(0, -7, 21, 15, 7).fill(RIG.stick.shade)
      .roundRect(1, -7, 19, 13, 6).fill(RIG.stick.skin)
      .moveTo(1, -2).lineTo(6, -1).moveTo(1, 2).lineTo(5, 3)
      .stroke({ color: 0xffd2b6, width: 0.9, cap: "round" });
    hand.position.set(cx + side, 143);
    hand.scale.x = side;
    arm.addChild(shadow, hand, shape(cuff, fabric));
    arms.push(arm);
    const shoe = new Container();
    shoe.position.set(cx + side * 10, 166);
    shoe.addChild(new Graphics().ellipse(0, 0, 10.1, 13).fill(RIG.ink));
    legs.push(shoe);
    body.addChild(arm, shoe);
  }
}

/** Side elevation, cheek and hands touching the floor. */
function stickLie({ head, body, arms, legs, hair }: ChibiParts, fabric: FillGradient, draped: boolean) {
  const r = RIG.stick;
  for (const y of [100, 110]) {
    const shoe = new Container();
    shoe.position.set(y === 100 ? 295 : 301, y);
    if (draped) {
      shoe.position.set(y === 100 ? 260 : 265, y + 49);
      shoe.rotation = 0.96;
    }
    shoe.addChild(new Graphics().ellipse(0, 0, 11, 7.5).fill(RIG.ink));
    legs.push(shoe);
    body.addChild(shoe);
  }
  const robe = draped
    ? `M58 108 C94 91 151 51 190 51
       C244 51 264 96 265 151 Q265 163 253 158
       C241 128 206 112 157 116 Q107 120 59 130 Z`
    : `M58 105 C94 88 158 51 202 51
       C258 51 288 80 298 110 Q301 118 288 118 L59 118 Z`;
  body.addChild(shape(robe, fabric));
  for (const x of [18, 83]) {
    const arm = joint(x + 27, 105);
    if (draped) {
      arm.y += 6;
      arm.rotation = -0.27;
    }
    const sleeve = new Graphics().ellipse(x + 23, 109, 24, 9).fill(fabric);
    const hand = new Graphics().ellipse(x, 114, 11, 5.5).fill(r.shade)
      .ellipse(x + 1, 113, 9, 4.6).fill(r.skin);
    arm.addChild(sleeve, hand);
    arms.push(arm);
    body.addChild(arm);
  }
  const cheek = shape("M19 75 C19 105 27 118 38 118 L59 118 Q78 118 77 84 L52 57 Z", r.skin);
  hair.front.addChild(
    shape(`M29 117 C-1 75 20 23 67 21 C120 17 121 88 154 73
      Q149 82 137 81 Q144 91 154 92 Q148 97 128 91
      Q131 98 141 102 Q127 104 116 97 Q110 107 83 105
      Q72 105 63 118 Q72 99 54 75 Q43 86 25 86 Q24 99 29 117 Z`, r.hair),
    shape("M28 66 Q30 44 49 37 Q42 47 28 66 Z", r.sheen),
    new Graphics().moveTo(64, 25).quadraticCurveTo(55, 11, 44, 16)
      .moveTo(73, 24).quadraticCurveTo(78, 11, 90, 14)
      .stroke({ color: r.hair, width: 2.8, cap: "round" }),
  );
  head.addChild(cheek);
}

function webbedFoot(x: number, y: number, side: number): Container {
  const foot = new Container();
  foot.position.set(x, y);
  foot.scale.x = side;
  foot.addChild(shape(`M-12 0 L12 0 Q23 10 18 13 Q15 16 10 12
    Q2 23 -4 13 Q-15 20 -18 13 Q-20 8 -12 0 Z`, RIG.elizabeth.feet.color));
  return foot;
}

/** V3. A cool white robe with a warm lit edge and a blue-grey side plane. */
function elizabethStand({ body, legs, arms }: ChibiParts) {
  const r = RIG.elizabeth;
  for (const side of sides) {
    const foot = webbedFoot(cx + side * r.feet.dx, r.feet.y, side);
    legs.push(foot);
    body.addChild(foot);

    const arm = new Container();
    arm.position.set(cx + side * r.arms.dx, r.arms.y);
    arm.scale.x = side;
    arm.addChild(
      shape("M0 -4 Q31 24 20 33 Q10 39 -5 25 Z", r.white),
      shape("M-3 15 Q10 34 22 29 Q17 41 -5 27 Z", r.shade),
    );
    arms.push(arm);
    body.addChild(arm);
  }
  body.addChild(
    shape(`M100 32 C63 32 40 61 37 96 C34 130 36 151 25 199
      Q21 214 36 218 Q100 229 164 218 Q179 214 175 199
      C164 151 166 130 163 96 C160 61 137 32 100 32 Z`, r.white),
    shape(`M94 32.3 C60 35 40 63 37 96 C34 130 36 151 25 199
      Q21 214 36 218 Q44 220 54 220.5 Q33 215 36 195
      C43 153 43 112 49 85 Q56 50 94 32.3 Z`, r.light),
    shape(`M143 49 Q157 70 156 112 C156 153 161 183 159 200
      Q157 218 134 222 Q149 221 164 218 Q179 214 175 199
      C164 151 166 130 163 96 Q161 66 143 49 Z`, r.shade),
  );
}

function elizabethSit({ body, arms, legs }: ChibiParts) {
  const r = RIG.elizabeth;
  body.addChild(
    shape(`M100 32 C51 32 40 77 38 114 Q37 132 28 154
      Q22 177 63 177 L137 177 Q179 177 172 154
      Q163 132 162 114 C160 77 149 32 100 32 Z`, r.white),
    shape("M95 32 C49 35 40 77 38 114 Q37 132 28 154 Q26 165 38 170 C49 143 37 52 95 32 Z", r.light),
    shape(`M150 68 Q159 85 162 114 Q163 132 172 154 Q179 177 137 177
      L63 177 Q32 177 28 163 Q38 178 61 167 L139 167 Q167 166 161 150
      C154 123 161 104 150 68 Z`, r.shade),
  );
  for (const side of sides) {
    const knee = new Container();
    knee.position.set(cx, 0);
    knee.scale.x = side;
    knee.addChild(
      shape("M-1 166 Q-8 118 18 118 Q43 118 47 153 L45 172 L0 174 Z", r.shade),
      shape("M0 166 Q-4 120 18 120 Q42 122 45 158 L41 168 L3 170 Z", r.white),
    );
    const wing = new Container();
    wing.position.set(cx + side * 56, 122);
    wing.scale.x = side;
    wing.addChild(
      shape("M6 4 Q3 24 -14 24 Q-30 23 -25 31 Q-17 42 2 32 Q12 24 6 4 Z", r.shade),
      shape("M6 -2 Q3 13 -15 20 Q-32 25 -22 31 Q-9 37 3 26 Q10 19 6 -2 Z", r.white),
    );
    arms.push(wing);
    const foot = webbedFoot(cx + side * 18, 161, side);
    foot.scale.x *= 0.93;
    foot.addChild(shape("M-12 0 Q0 -11 12 0 L12 1 L-12 1 Z", r.feet.color));
    legs.push(foot);
    body.addChild(knee, wing, foot);
  }
}

/** From the side the robe and head make one continuous low silhouette. */
function elizabethLie({ body, arms, legs, hair }: ChibiParts, draped: boolean, outfit?: string) {
  const r = RIG.elizabeth;
  const foot = webbedFoot(295, 101, 1);
  if (draped) foot.position.set(257, 150);
  foot.rotation = -Math.PI / 2 + (draped ? 0.88 : 0);
  foot.scale.x = 0.86;
  legs.push(foot);
  const wing = joint(119, 98);
  wing.addChild(
    shape("M109 87 Q156 93 178 109 Q187 119 165 120 Q130 120 109 106 Z", r.shade),
    shape("M109 87 Q158 96 177 110 Q184 118 161 117 Q129 116 109 104 Z", r.white),
  );
  arms.push(wing);
  // The head and wig stay rigid. Shape the hem and robe together, including
  // the shadow at the far end where the feet hang beyond the support.
  const hem = draped
    ? "Q266 164 253 158 C241 128 206 112 157 116 Q110 120 30 130 Q19 131 19 124 Z"
    : "Q301 118 286 118 L27 118 Q19 118 19 113 Z";
  const robe = draped
    ? "M19 124 C14 64 41 22 78 22 C114 22 122 53 141 52 Q169 44 190 44 C248 44 263 93 265 151"
    : "M19 113 C14 60 41 22 78 22 C114 22 122 53 141 52 Q175 44 204 44 C263 44 287 63 299 110";
  const shade = draped
    ? "M30 127 Q118 112 157 111 C217 106 258 145 257 119 Q264 135 265 151"
    : "M31 115 L242 111 Q300 111 289 83 Q297 98 299 110";
  if (draped) wing.rotation = 0.13;
  body.addChild(foot,
    shape(robe + " " + hem, r.white),
    shape("M23 115 C13 69 37 25 78 22 Q30 40 31 115 Z", r.light),
    shape(shade + " " + hem, r.shade),
    wing,
  );
  if (outfit === "katsura") {
    const w = r.wigs.katsura;
    hair.front.addChild(
      shape(`M7 116 C16 112 4 76 18 49 C31 21 55 10 83 11
        C148 13 130 85 166 93 Q149 101 125 89 Q129 102 140 109
        Q117 111 99 90 Q102 109 112 119 Q84 111 66 74
        L70 96 Q52 83 40 61 Q31 73 30 104 L20 115 L20 105 Q16 116 7 116 Z`, w.hair),
      shape("M22 75 Q25 36 66 23 Q35 46 22 75 Z", w.sheen),
    );
  } else if (outfit === "takasugi") {
    const w = r.wigs.takasugi;
    hair.front.addChild(
      shape("M31 68 Q69 94 140 93 L137 110 Q65 108 31 76 Z", w.linen),
      shape(`M34 69 Q77 95 139 96 Q76 97 34 71 Z
        M35 74 Q75 101 139 103 Q78 104 35 75 Z
        M35 77 Q76 106 138 108 L137 110 Q70 106 35 78 Z`, w.wraps),
      shape(`M61 20 Q80 6 102 14 Q124 23 137 12 Q134 22 126 25
        C149 36 150 63 171 62 Q161 70 152 67 Q160 82 171 85
        Q162 90 151 85 Q155 96 167 100 Q151 102 142 94
        L143 110 L135 95 L133 114 L127 99 Q115 90 107 73
        L111 94 Q99 87 90 70 L96 92 Q79 84 70 63 L78 85
        Q61 77 53 52 Q34 67 31 96 L27 89 L22 115 L17 103
        Q12 109 6 109 Q12 98 10 87 Q5 91 1 89 Q11 80 13 70
        Q8 73 1 70 C23 60 18 21 61 20 Z`, w.hair),
      shape(`M15 66 L21 54 Q26 58 31 54 Q36 50 42 53 Q48 57 53 51
        Q60 44 67 48 Q74 51 81 44 Q85 40 92 43 Q101 45 109 38
        Q116 32 121 34 Q129 30 136 32 L141 39 Q130 36 122 42
        Q113 40 108 46 Q100 53 93 51 Q86 48 81 53 Q76 59 65 56
        Q60 54 54 60 Q48 65 43 62 Q37 58 33 63 Q24 69 15 66 Z`, w.sheen),
    );
  }
}

/** Long tapered sidelocks frame an asymmetric fringe swept across the brow. */
function katsuraWig(front: Container, seated: boolean): void {
  const w = RIG.elizabeth.wigs.katsura;
  const tip = seated ? 157 : 188;
  front.addChild(
    shape(`M100 19 C45 19 17 74 31 139 Q36 135 38 123
      Q38 ${tip - 23} 59 ${tip} Q44 ${tip - 29} 48 94 L53 101 Q51 81 67 59
      Q76 86 94 96 Q85 82 82 72 Q93 90 107 96
      Q94 80 91 61 Q105 83 117 91 Q112 84 108 69
      Q123 83 132 85 L127 76 L139 89 Q134 ${tip - 36} 142 ${tip + 1} Q151 ${tip - 30} 154 119
      Q158 133 169 139 C181 66 151 19 100 19 Z`, w.hair),
    shape("M39 85 Q50 38 94 30 Q80 39 62 61 Z", w.sheen),
  );
}

/** Short tousled locks in front of a strip of wrapped linen. */
function takasugiWig(front: Container): void {
  const w = RIG.elizabeth.wigs.takasugi;
  front.addChild(
    shape(`M67 66 Q118 82 157 93 L155 109
      Q126 110 72 82 Z`, w.linen),
    shape(`M72 71 Q120 90 156 96 Q122 93 71 72 Z
      M75 78 Q119 95 156 102 Q123 99 75 79 Z
      M72 82 Q128 107 155 107 L155 109 Q130 110 72 83 Z`, w.wraps),
    shape(`M83 20 Q101 6 125 15 Q148 24 160 12 Q157 24 145 26
      C170 39 166 66 183 76 Q175 78 170 73 Q173 86 184 91
      Q175 92 169 88 Q169 108 177 117 Q169 115 165 107
      Q165 122 160 129 L159 111 L155 119 L156 100
      Q145 90 140 77 L143 98 Q132 89 124 72 L130 104
      Q120 97 108 73 L115 98 Q103 90 96 73 L101 98
      Q84 88 77 51 Q59 68 54 106 L49 91 L48 114 L43 109
      L39 130 L35 106 Q32 117 25 121 Q31 106 29 94
      Q24 99 19 99 Q26 91 27 82 Q22 86 16 86
      C35 74 28 40 60 25 Q70 19 83 20 Z`, w.hair),
    shape(`M28 66 Q33 61 36 51 Q41 61 49 54 Q52 50 58 54
      Q63 57 70 49 Q75 44 80 47 Q85 50 92 44 Q97 38 102 42
      Q108 45 114 40 Q118 36 125 38 Q133 40 139 35 Q143 31 150 32
      L155 35 Q150 35 145 40 Q140 45 134 44 Q128 42 122 48
      Q116 52 110 50 Q104 47 98 53 Q92 57 86 54
      Q81 51 77 52 Q70 59 65 65 Q60 62 55 65 Q50 70 44 67
      Q39 64 34 68 L27 71 Z`, w.sheen),
  );
}
