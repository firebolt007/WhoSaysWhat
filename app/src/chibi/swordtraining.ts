import { Container, Graphics, GraphicsPath, Rectangle } from "pixi.js";
import { drawChibi, RIG } from "./draw";
import type { ChibiDrawing } from "./drawings";
import type { ChibiLook } from "./id";

const bird = RIG.elizabeth;
const radians = Math.PI / 180;

// Profile fringe, bandage and reflected light for the turned head.
function fringe(takasugi: boolean) {
  const hair = new Graphics();
  if (takasugi) {
    hair.path(new GraphicsPath(`M102 60Q127 80 163 89L162 109Q143 109 110 75Z`)).fill(bird.wigs.takasugi.linen);
    hair.path(new GraphicsPath(`M107 67Q130 86 163 92Q133 90 107 68Z
      M108 71Q135 93 163 99Q137 96 108 72Z M110 75Q137 100 162 107V109Q139 106 110 76Z`)).fill(bird.wigs.takasugi.wraps);
    hair.path(new GraphicsPath(`M83 20Q101 6 125 15Q148 24 160 12Q157 24 145 26
      C170 39 166 66 183 76Q175 78 170 73Q173 86 184 91Q175 92 169 88
      Q169 108 177 117Q169 115 165 107L163 123L159 111L156 117L157 99
      Q151 90 149 77L151 97Q140 89 133 72L141 104Q128 97 120 73L126 97
      Q111 81 96 51Q76 72 71 106L65 91L62 114L55 103L45 130L40 106
      Q35 119 23 125Q30 110 29 94Q24 99 15 100Q26 91 27 82Q22 86 12 86
      C35 74 28 40 60 25Q70 19 83 20Z`)).fill(bird.wigs.takasugi.hair);
    hair.path(new GraphicsPath(`M28 66Q33 61 36 51Q41 61 49 54Q52 50 58 54
      Q63 57 70 49Q75 44 80 47Q85 50 92 44Q97 38 102 42
      Q108 45 114 40Q118 36 125 38Q133 40 139 35Q143 31 150 32
      L155 35Q150 35 145 40Q140 45 134 44Q128 42 122 48Q116 52 110 50
      Q104 47 98 53Q92 57 86 54Q81 51 77 52Q70 59 65 65Q60 62 55 65
      Q50 70 44 67Q39 64 34 68L27 71Z`)).fill(bird.wigs.takasugi.sheen);
  } else {
    hair.path(new GraphicsPath(`M102 19C55 19 24 61 30 130Q39 122 42 110
      Q48 133 63 148Q56 123 67 95L71 103Q70 83 92 59
      Q98 76 118 92Q110 81 108 72Q119 87 130 94Q118 77 117 61
      Q128 79 141 87Q136 78 134 68Q145 81 154 83L150 74L161 87
      Q164 108 161 133Q172 120 170 92C169 50 141 19 102 19Z`)).fill(bird.wigs.katsura.hair);
    hair.path(new GraphicsPath(`M43 85Q54 38 98 30Q84 39 66 61Z`)).fill(bird.wigs.katsura.sheen);
  }
  return hair;
}

function woodenSword(takasugi: boolean) {
  const sword = new Graphics();
  sword.label = "practice-sword";
  sword.path(new GraphicsPath("M-1 -5 Q79 -3 151 -11 Q156 -11 155 -7 Q150 0 138 1 Q72 7 -1 5Z"))
    .fill(takasugi ? 0x965338 : 0xc08a53);
  sword.path(new GraphicsPath("M0 -5 Q79 -3 151 -11 Q155 -11 155 -8 Q83 1 0 -1Z"))
    .fill(takasugi ? 0xbd774f : 0xe6b679);
  if (takasugi) {
    sword.path(new GraphicsPath("M0 -5V5L-63 6Q-68 0 -63 -6Z")).fill(0x544266);
    sword.path(new GraphicsPath("M-62 -6H-58L-54 6H-58Z M-8 -5H-5L-1 5H-4Z")).fill(0xbda2d2);
  } else {
    sword.roundRect(-66, -6, 66, 12, 3).fill(bird.wigs.katsura.hair);
    sword.rect(-62, -6, 5, 12).rect(-10, -6, 5, 12).fill(0xd8ae68);
    sword.ellipse(0, 0, 5.5, 15).fill(0x293f50).ellipse(2, 0, 3.5, 14).fill(0x537288);
  }
  return sword;
}

// The same three locks hang down at rest and trail behind the cut.
// Each row has the same control points, in guard, lift and cut order.
const locks = [
  [68,29, 34,43, 30,91, 26,114, 29,153, 33,147, 36,139, 35,170, 57,188, 49,170, 53,130, 77,158, 62,121, 77,64],
  [30,50, 9,75, 12,104, 15,135, 10,161, 17,150, 19,140, 21,166, 13,187, 36,171, 43,141, 55,169, 46,135, 55,74],
  [130,57, 130.1,28.6, 68.3,75.2, 28,131, -9.9,122.3, 13,139, 36,131, 18,153, -6.7,143, 31,165, 59,145, 34.7,162.6, 77,155, 102.8,118.1],
] as const;

function longHair(hair: Graphics, lift: number, cut: number) {
  function at(i: number) {
    const rest = locks[0][i]!;
    return rest + (locks[1][i]! - rest) * lift + (locks[2][i]! - rest) * cut;
  }
  hair.clear().moveTo(at(0), at(1));
  for (let i = 2; i < 22; i += 4) hair.quadraticCurveTo(at(i), at(i + 1), at(i + 2), at(i + 3));
  hair.lineTo(at(22), at(23)).quadraticCurveTo(at(24), at(25), at(26), at(27)).fill(bird.wigs.katsura.hair);
}

// Bend the robe from the shoulders while the hem stays over the planted feet.
function robe(g: Graphics, x: number, y: number) {
  const left = x - 63, right = x + 63;
  g.clear().moveTo(x, y - 58)
    .bezierCurveTo(x - 40, y - 58, left, y - 26, left, y + 6)
    .quadraticCurveTo(35, 155, 25, 199).quadraticCurveTo(21, 214, 36, 218)
    .quadraticCurveTo(100, 229, 164, 218).quadraticCurveTo(179, 214, 175, 199)
    .quadraticCurveTo(165, 155, right, y + 6)
    .bezierCurveTo(right, y - 26, x + 40, y - 58, x, y - 58).fill(bird.white);
  g.moveTo(left, y + 6).quadraticCurveTo(35, 155, 25, 199)
    .quadraticCurveTo(21, 214, 36, 218).lineTo(54, 221)
    .quadraticCurveTo(33, 215, 36, 195).quadraticCurveTo(49, 150, left, y + 6).fill(bird.light);
  g.moveTo(right, y + 6).quadraticCurveTo(165, 155, 175, 199)
    .quadraticCurveTo(179, 214, 164, 218).lineTo(134, 222)
    .quadraticCurveTo(157, 218, 159, 200).quadraticCurveTo(154, 155, right, y + 6).fill(bird.shade);
}

// Draw each wing along its shoulder-to-grip axis. The grip follows the rigid hilt.
function reach(wing: Graphics, x: number, y: number, sword: Graphics, grip: number) {
  const dx = sword.x - grip * Math.cos(sword.rotation) - x;
  const dy = sword.y - grip * Math.sin(sword.rotation) - y;
  const length = Math.hypot(dx, dy);
  wing.position.set(x, y);
  wing.rotation = Math.atan2(dy, dx);
  wing.clear().moveTo(0, -8).quadraticCurveTo(length * .4, 5, length, -9)
    .quadraticCurveTo(length + 18, 0, length, 11)
    .quadraticCurveTo(length * .32, 38, 0, -8).fill(bird.shade);
  wing.moveTo(0, -8).quadraticCurveTo(length * .4, 2, length, -10)
    .quadraticCurveTo(length + 16, -2, length, 7)
    .quadraticCurveTo(length * .32, 31, 0, -8).fill(bird.white);
  wing.moveTo(0, -8).quadraticCurveTo(length * .2, 8, length * .56, 13)
    .quadraticCurveTo(length * .18, 12, 0, -8).fill(bird.light);
}

function ease(t: number, start: number, end: number) {
  const a = Math.min(1, Math.max(0, (t - start) / (end - start)));
  return a * a * (3 - 2 * a);
}

export function swordtraining(look: ChibiLook): ChibiDrawing {
  const parts = drawChibi(look);
  if (look.base !== "elizabeth" || (look.outfit !== "katsura" && look.outfit !== "takasugi")) return { parts };
  const takasugi = look.outfit === "takasugi";
  const { view, head, body, legs, eyes, mouth } = parts;
  for (const child of body.children) child.visible = false;
  for (const [i, foot] of legs.entries()) {
    foot.visible = true;
    foot.x = i ? 136 : 65;
  }
  for (const child of parts.hair.front.children) child.visible = false;
  parts.hair.front.addChild(fringe(takasugi));
  eyes.position.set(128, 91);
  for (const [i, eye] of eyes.children.entries()) eye.x = i ? 21 : -21;
  mouth.x = 134;
  // The expression accents share the eye plane in the turned view.
  const { accents } = parts;
  accents.position.set(46, 1.5);
  accents.scale.x = .82;

  const backWing = new Graphics(), frontWing = new Graphics();
  const cloth = new Graphics(), hair = new Graphics();
  const tilt = new Container();
  tilt.pivot.set(100, 90);
  tilt.addChild(head);
  const sword = woodenSword(takasugi);
  view.addChild(backWing, cloth, hair, tilt, sword, frontWing);
  const grip = new Graphics().ellipse(-17, 0, 9, 12).fill(bird.white);
  sword.addChild(grip);

  let previousLift = -1, previousCut = -1;
  function draw(t: number) {
    const raise = ease(t, .08, .42);
    const strike = ease(t, .49, .60);
    const recover = ease(t, .72, .98);
    const lift = raise - strike, cut = strike - recover;
    if (lift === previousLift && cut === previousCut) return;
    previousLift = lift;
    previousCut = cut;
    const x = 100 - 22 * lift + 34 * cut;
    const y = 90 - 6 * lift + 24 * cut;
    tilt.position.set(x, y);
    tilt.rotation = (-16 * lift + 19 * cut) * radians;
    robe(cloth, x, y);
    if (!takasugi) longHair(hair, lift, cut);
    // Arc the hands out in front of the beak on the way up and down.
    const arc = 4 * lift * (1 - lift);
    sword.position.set(195 - 50 * lift + 43 * cut + 35 * arc, 129 - 119 * lift + 67 * cut + 10 * arc);
    sword.rotation = (-40 - 107 * lift + 53 * cut) * radians;
    reach(backWing, x + 34, y + 40, sword, 17);
    reach(frontWing, 76 + 9 * lift + 12 * cut, 134 + 12 * lift + 6 * cut, sword, 43);
  }
  draw(0);
  return {
    parts,
    bounds: new Rectangle(24, 16, 152, 222),
    animate(pose) {
      draw(pose?.phase === "loop" ? pose.progress : 0);
    },
  };
}
