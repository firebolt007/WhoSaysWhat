import { Container, Graphics } from "pixi.js";
import type { BottomEdge } from "../avatar/framing";

// The two layers share the floor contact point (0, 0). Put the portrait
// between them, with the centre of its bottom edge at (0, imageY).
const SUGAR = {
  height: 0.12,
  overlap: 0.02,
  overhang: 1.18,
  cream: 0xfff0ea,
  shade: 0xf0dddf,
  paw: 0xffdfca,
  cheek: 0xf6bda9,
  ink: 0x264b5b,
  shadow: 0x385570,
};

export type MarshmallowFace = "neutral" | "happy" | "surprised" | "sleeping";

/** A low cushion with a broad middle and two small puffs at each end. */
function cushion(g: Graphics, width: number, height: number, colour: number): void {
  const w = width / 2;
  const h = height;
  for (const side of [1, -1]) {
    const x = side * w;
    g.moveTo(0, -h)
      .bezierCurveTo(0.26 * x, -h, 0.46 * x, -0.98 * h, 0.59 * x, -0.87 * h)
      .bezierCurveTo(0.66 * x, -1.04 * h, 0.77 * x, -h, 0.82 * x, -0.82 * h)
      .bezierCurveTo(0.91 * x, -1.03 * h, x, -0.74 * h, x, -0.46 * h)
      .bezierCurveTo(x, -0.08 * h, 0.89 * x, 0, 0.8 * x, -0.1 * h)
      .bezierCurveTo(0.7 * x, 0, 0.65 * x, 0, 0.57 * x, -0.08 * h)
      .quadraticCurveTo(0.36 * x, 0, 0, 0)
      .closePath();
  }
  g.fill(colour);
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
  readonly back = new Graphics();
  readonly front = new Container();
  /** The picture's visible lower edge, relative to the floor. */
  imageY = 0;
  private readonly body = this.front.addChild(new Graphics());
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
      height: height * edge.bottomY - base.imageY,
    };
  }

  /** Removed separately only when the picture itself stays on screen. */
  destroy(): void {
    this.back.destroy();
    this.front.destroy({ children: true });
  }

  /** The floor shadow can stay behind when the picture hops. */
  draw(
    edgeWidth: number,
    imageHeight: number,
    face: MarshmallowFace,
    shadow = this.back,
  ) {
    const height = imageHeight * SUGAR.height;
    const width = Math.max(edgeWidth * SUGAR.overhang, height * 3);
    const imageY = -height + imageHeight * SUGAR.overlap;
    this.imageY = imageY;
    if (shadow !== this.back) this.back.clear();
    shadow.clear()
      .ellipse(width * 0.04, 0, width * 0.56, height * 0.23)
      .fill({ color: SUGAR.shadow, alpha: 0.08 })
      .ellipse(0, 0, width * 0.45, height * 0.13)
      .fill({ color: SUGAR.shadow, alpha: 0.12 });
    cushion(this.back, width * 0.96, height * 1.08, SUGAR.cream);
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
    this.face = undefined;
    this.setFace(face);
    return { width, height, imageY };
  }

  setFace(face: MarshmallowFace): void {
    if (face === this.face) return;
    this.face = face;
    const { body, width, height } = this;
    body.clear();
    cushion(body, width, height, SUGAR.shade);
    body.setTransform(1, 0, 0, 1, 0, -height * 0.12);
    cushion(body, width, height * 0.88, SUGAR.cream);
    body.resetTransform();
    drawFace(body, this.size, height, face);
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
