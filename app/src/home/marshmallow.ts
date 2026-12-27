import { Container, Graphics } from "pixi.js";
import type { BottomEdge } from "../avatar/framing";
import type { Pose } from "../avatar/pose";

// The two layers share the floor contact point (0, 0). Put the portrait
// between them, with the centre of its bottom edge at (0, imageY).
const SUGAR = {
  height: 0.12,
  overlap: 0.02,
  overhang: 1.18,
  cream: 0xffe4e1,
  light: 0xfff0ec,
  shade: 0xf5d3d4,
  paw: 0xffdfca,
  cheek: 0xf6bda9,
  ink: 0x264b5b,
  shadow: 0x385570,
};

export type MarshmallowFace = "neutral" | "happy" | "surprised" | "sleeping" | "back";

/** The portrait rests in a shallow dip between two higher, rounded puffs. */
function cushion(g: Graphics, width: number, h: number, colour: number, bottom = 0): void {
  const w = width / 2;
  for (const side of [1, -1]) {
    const x = side * w;
    g.moveTo(0, -h)
      .bezierCurveTo(0.13 * x, -h, 0.22 * x, -1.24 * h, 0.39 * x, -1.04 * h)
      .bezierCurveTo(0.5 * x, -1.31 * h, 0.68 * x, -1.38 * h, 0.81 * x, -1.08 * h)
      .bezierCurveTo(0.91 * x, -1.06 * h, x, -0.78 * h, x, -0.46 * h)
      .bezierCurveTo(x, bottom - 0.13 * h, 0.84 * x, bottom + 0.03 * h, 0.7 * x, bottom - 0.13 * h)
      .bezierCurveTo(0.6 * x, bottom, 0.45 * x, bottom, 0.34 * x, bottom - 0.09 * h)
      .quadraticCurveTo(0.16 * x, bottom, 0, bottom)
      .closePath();
  }
  g.fill(colour);
}

/** Two flat patches of daylight on the upper-left slopes. */
function highlights(g: Graphics, width: number, h: number): void {
  const w = width / 2;
  g.moveTo(-w, -0.46 * h)
    .bezierCurveTo(-w, -0.78 * h, -0.91 * w, -1.06 * h, -0.81 * w, -1.08 * h)
    .bezierCurveTo(-0.71 * w, -1.315 * h, -0.58 * w, -1.325 * h, -0.47 * w, -1.19 * h)
    .quadraticCurveTo(-0.55 * w, -0.63 * h, -0.76 * w, -0.72 * h)
    .quadraticCurveTo(-0.87 * w, -0.39 * h, -w, -0.46 * h)
    .closePath()
    .moveTo(0.44 * w, -0.87 * h)
    .quadraticCurveTo(0.4 * w, -0.89 * h, 0.434 * w, -1.131 * h)
    .bezierCurveTo(0.51 * w, -1.263 * h, 0.606 * w, -1.314 * h, 0.696 * w, -1.245 * h)
    .quadraticCurveTo(0.62 * w, -0.71 * h, 0.44 * w, -0.87 * h)
    .closePath()
    .fill(SUGAR.light);
}

function drawFace(g: Graphics, size: number, height: number, face: MarshmallowFace): void {
  const y = -height * 0.55;
  const pen = { color: SUGAR.ink, width: Math.max(0.8, size * 0.085), cap: "round" } as const;
  for (const side of [-1, 1]) {
    const x = side * size * 0.64;
    g.ellipse(side * size * 0.95, y + size * 0.18, size * 0.23, size * 0.11).fill(SUGAR.cheek);
    if (face === "happy" || face === "sleeping") {
      const bend = face === "happy" ? -0.36 : 0.1;
      g.moveTo(x - size * 0.14, y)
        .quadraticCurveTo(x, y + bend * size, x + size * 0.14, y)
        .stroke(pen);
    } else {
      g.circle(x, y - size * 0.1, size * (face === "surprised" ? 0.16 : 0.12)).fill(SUGAR.ink);
    }
  }
  const mouth = y + size * 0.1;
  if (face === "surprised") {
    g.ellipse(0, mouth, size * 0.08, size * 0.11).fill(SUGAR.ink);
  } else {
    g.moveTo(-size * 0.21, mouth)
      .quadraticCurveTo(-size * 0.11, mouth + size * 0.23, 0, mouth)
      .quadraticCurveTo(size * 0.11, mouth + size * 0.23, size * 0.21, mouth)
      .stroke(pen);
  }
}

export class Marshmallow {
  readonly back = new Container();
  readonly front = new Container();
  /** The picture's visible lower edge, relative to the floor. */
  imageY = 0;
  private readonly shadow = this.back.addChild(new Graphics({ label: "shadow" }));
  private readonly rear = this.back.addChild(new Graphics({ label: "rear-cushion" }));
  private readonly body = this.front.addChild(new Graphics({ label: "front-cushion" }));
  private readonly left = this.front.addChild(new Graphics({ label: "left-foot" }));
  private readonly right = this.front.addChild(new Graphics({ label: "right-foot" }));
  private width = 0;
  private height = 0;
  private size = 0;
  private face?: MarshmallowFace;

  /** Keep the picture centred. Its hem and both layers turn together. */
  fit(edge: BottomEdge, width: number, height: number, shadow: Graphics) {
    const x = (edge.centerX - 0.5) * width;
    this.back.x = this.front.x = x;
    const base = this.draw(edge.width * width, height, this.face ?? "neutral", shadow);
    return {
      width: Math.max(width, 2 * Math.abs(x) + base.width),
      baseWidth: base.width,
      height: height * edge.bottomY - base.imageY,
    };
  }

  /** Removed separately only when the picture itself stays on screen. */
  destroy(): void {
    this.back.destroy({ children: true });
    this.front.destroy({ children: true });
  }

  /** The floor shadow can stay behind when the picture hops. */
  draw(
    edgeWidth: number,
    imageHeight: number,
    face: MarshmallowFace,
    shadow = this.shadow,
  ) {
    const height = imageHeight * SUGAR.height;
    const width = Math.max(edgeWidth * SUGAR.overhang, height * 3);
    const imageY = -height + imageHeight * SUGAR.overlap;
    this.imageY = imageY;
    if (shadow !== this.shadow) this.shadow.clear();
    shadow.clear()
      .ellipse(width * 0.04, 0, width * 0.56, height * 0.23)
      .fill({ color: SUGAR.shadow, alpha: 0.08 })
      .ellipse(0, 0, width * 0.45, height * 0.13)
      .fill({ color: SUGAR.shadow, alpha: 0.12 });
    cushion(this.rear.clear(), width * 0.96, height * 0.94, SUGAR.cream);
    this.width = width;
    this.height = height;
    // Keep the features legible on a small base, and inside a narrow one.
    const size = Math.min(Math.max(height, 6), width / 6);
    this.size = size;
    for (const foot of [this.left, this.right]) {
      foot.clear()
        .ellipse(0, 0, size * 0.29, size * 0.19).fill(SUGAR.shade)
        .ellipse(0, -size * 0.04, size * 0.29, size * 0.16).fill(SUGAR.paw);
    }
    this.setGait(undefined);
    this.setSpring(undefined);
    this.face = undefined;
    this.setFace(face);
    return { width, height, imageY };
  }

  /** Bend both puffs about the floor, leaving the feet and shadow alone. */
  setSpring(spring: Pose["spring"], flip = 1): void {
    const stretch = spring?.stretch ?? 0;
    // Keep the hem tucked in even on a narrow cushion at full lean.
    const bend = spring && this.height > 0
      ? spring.lean * Math.min(0.55, 0.065 * this.width / this.height)
      : 0;
    // Cancel the parent's mirror for the highlights and bend in screen space.
    const sx = flip * (1 - 0.3 * stretch);
    const sy = 1 + 0.7 * stretch;
    this.body.scale.set(sx, sy);
    this.rear.scale.set(sx, sy);
    this.body.skew.x = this.rear.skew.x = -flip * bend;
  }

  setFace(face: MarshmallowFace): void {
    if (face === this.face) return;
    this.face = face;
    const { body, width, height } = this;
    body.clear();
    cushion(body, width, height, SUGAR.shade);
    cushion(body, width, height, SUGAR.cream, -height * 0.11);
    highlights(body, width, height);
    if (face !== "back") drawFace(body, this.size, height, face);
  }

  /** One stride alternates the feet. The supporting foot offsets the body's rise. */
  setGait(gait: number | undefined, lift = 0): void {
    const { left, right, size } = this;
    const rest = -0.12 * size;
    const gap = 1.55 * size;
    if (gait === undefined) {
      left.position.set(-gap, rest);
      right.position.set(gap, rest);
      left.rotation = right.rotation = 0;
      return;
    }
    const phase = gait * Math.PI * 2;
    const swing = Math.sin(phase);
    const reach = gap + Math.cos(phase) * 0.24 * size;
    left.position.set(-reach, rest + (swing > 0 ? -swing * size * 0.18 : lift));
    right.position.set(reach, rest + (swing < 0 ? swing * size * 0.18 : lift));
    left.rotation = swing > 0 ? -swing * 0.28 : 0;
    right.rotation = swing < 0 ? swing * 0.28 : 0;
  }
}
