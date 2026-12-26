import { Container, FillGradient, Graphics, GraphicsPath } from "pixi.js";
import type { ChibiLook } from "./id";

// Artwork coordinates are shared by the adapter, the poses and the thumbnails.
// Feet touch the bottom of the frame. The scene supplies the contact shadow.
export const RIG = {
  width: 200,
  height: 240,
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
    shoulders: { dx: 16, y: 133 },
    feet: { dx: 10, y: 230, rx: 7.6, ry: 4.7 },
  },
  elizabeth: {
    white: 0xeff5f5,
    light: 0xfffdf5,
    shade: 0xcbdfe7,
    eyes: { dx: 25.8, y: 89.5, r: 11, rim: 0xaac6d5, pupil: 2.8 },
    beak: { y: 115, rx: 21.5, upper: 13, lower: 11.5, light: 0xffdf5c, deep: 0xffb913 },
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

export function drawChibi(look: ChibiLook): ChibiParts {
  const view = new Container();
  const body = joint(cx, RIG.height);
  const head = new Container();
  const eyes = new Container();
  const mouth = new Container();
  const hair = { back: new Container(), front: new Container() };
  const parts: ChibiParts = { view, head, body, eyes, hair, mouth, legs: [], arms: [] };
  view.addChild(body, head);
  if (look.base === "elizabeth") elizabeth(parts, look.outfit);
  else stick(parts, look.color);
  return parts;
}

/** One dye for the whole robe. The midtone is the character's selected colour. */
function cloth(color: string): FillGradient {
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
    start: { x: 65, y: 143 },
    end: { x: 135, y: 212 },
    colorStops: [
      { offset: 0, color: mix(0xfffaf0, 0.39) },
      { offset: 0.64, color: base },
      { offset: 1, color: mix(0x182b3c, 0.22) },
    ],
  });
}

/** V6. A loose ankle-length robe over two tiny independent shoes. */
function stick({ view, body, legs, arms, head, hair, eyes, mouth }: ChibiParts, color: string) {
  const r = RIG.stick;
  const fabric = cloth(color);
  view.once("destroyed", () => fabric.destroy());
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
  const cheeks = new Graphics();
  const e = r.eyes;
  eyes.position.set(cx, e.y);
  for (const side of sides) {
    const c = r.cheeks;
    cheeks.ellipse(cx + side * c.dx, c.y, c.rx, c.ry).fill(r.cheek);
    eyes.addChild(new Graphics()
      .ellipse(side * e.dx, 0, e.rx, e.ry).fill(RIG.ink)
      .circle(side * e.dx - 1.6, -2.2, e.shine).fill(0xffffff));
  }
  const m = r.mouth;
  mouth.position.set(cx, m.y);
  mouth.addChild(new Graphics()
    .moveTo(-m.width / 2, 0).quadraticCurveTo(0, m.depth * 2, m.width / 2, 0)
    .stroke({ color: RIG.ink, width: 1.7, cap: "round" }));
  hair.front.addChild(
    shape("M59 61 C69 21 131 21 141 61 Q100 73 59 61 Z", r.hair),
    shape("M66 54 Q71 41 85 37 Q87 37 84 40 L70 55 Q65 58 66 54 Z", r.sheen),
    new Graphics()
      .moveTo(96, 27).quadraticCurveTo(89, 15, 77, 21)
      .moveTo(104, 27).quadraticCurveTo(111, 15, 123, 21)
      .stroke({ color: r.hair, width: 2.8, cap: "round" }),
  );
  head.addChild(hair.back, face, lit, cheeks, eyes, mouth, hair.front);
}

/** V3. A cool white robe with a warm lit edge and a blue-grey side plane. */
function elizabeth({ body, legs, arms, head, eyes, hair, mouth }: ChibiParts, outfit?: string) {
  const r = RIG.elizabeth;
  for (const side of sides) {
    const foot = new Container();
    foot.position.set(cx + side * r.feet.dx, r.feet.y);
    foot.scale.x = side;
    foot.addChild(shape(`M-12 0 L12 0 Q23 10 18 13 Q15 16 10 12
      Q2 23 -4 13 Q-15 20 -18 13 Q-20 8 -12 0 Z`, r.feet.color));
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

  const e = r.eyes;
  eyes.position.set(cx, e.y);
  for (const side of sides) {
    // The bandaged eye stays hidden even while blinking.
    if (side > 0 && outfit === "takasugi") continue;
    const eye = new Graphics();
    for (const offset of [-1, 0, 1]) {
      eye.moveTo(offset * 6, -9).lineTo(offset * 9, offset ? -13.5 : -16);
    }
    eye.stroke({ color: RIG.ink, width: 0.9, cap: "round" })
      .circle(0, 0, e.r + 0.6).fill(e.rim)
      .circle(0, 0, e.r - 0.6).fill(0xffffff)
      .circle(0, 0, e.pupil).fill(RIG.ink);
    eye.x = side * e.dx;
    eyes.addChild(eye);
  }
  const b = r.beak;
  const upper = new Graphics()
    .moveTo(-b.rx, 0).bezierCurveTo(-b.rx, -b.upper * 1.33, b.rx, -b.upper * 1.33, b.rx, 0)
    .closePath().fill(b.light);
  upper.position.set(cx, b.y);
  mouth.position.set(cx, b.y);
  mouth.addChild(new Graphics()
    .moveTo(-b.rx, 0).bezierCurveTo(-b.rx, b.lower * 1.33, b.rx, b.lower * 1.33, b.rx, 0)
    .closePath().fill(b.deep));
  head.addChild(hair.back, eyes, upper, mouth, hair.front);
  if (outfit === "katsura") katsuraWig(hair.front);
  if (outfit === "takasugi") takasugiWig(hair.front);
}

/** Long tapered sidelocks frame an asymmetric fringe swept across the brow. */
function katsuraWig(front: Container): void {
  const w = RIG.elizabeth.wigs.katsura;
  front.addChild(
    shape(`M100 19 C45 19 17 74 31 139 Q36 135 38 123
      Q38 165 59 188 Q44 159 48 94 L53 101 Q51 81 67 59
      Q76 86 94 96 Q85 82 82 72 Q93 90 107 96
      Q94 80 91 61 Q105 83 117 91 Q112 84 108 69
      Q123 83 132 85 L127 76 L139 89 Q134 152 142 189 Q151 158 154 119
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
