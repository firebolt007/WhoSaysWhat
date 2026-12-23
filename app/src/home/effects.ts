// Backstage effects drawn beside the models (doc/BACKSTAGE_BEHAVIOUR.md
// §2.10: seen on the canvas, so drawn with Pixi): the puff a figure appears
// or disappears in, and the marks beside a head (`MarkView`: "zzz"). A puff
// sorts with the figures and the furniture by its feet; a mark lives in its
// figure's container, beside the model, so it follows the figure without
// flipping or squashing with the body. Both are advanced by the scene's own
// frame.

import { Container, Graphics } from "pixi.js";

/** A puff: soft circles that grow, spread and fade, then go. */
const PUFF = {
  length: 420,
  colour: 0xfbf7ef,
  /** Circles: offset (× size) and radius (× size). */
  circles: [
    [0, -0.28, 0.2],
    [-0.24, -0.16, 0.16],
    [0.24, -0.16, 0.16],
    [-0.14, -0.42, 0.14],
    [0.16, -0.44, 0.13],
    [0, -0.06, 0.15],
  ],
} as const;

interface Running {
  view: Container;
  elapsed: number;
  length: number;
  draw(t: number): void;
}

export class Effects {
  private running: Running[] = [];
  constructor(private layer: Container) {}

  /** A puff at a figure's feet, as wide as the figure. */
  puff(x: number, y: number, size: number): void {
    const view = new Container();
    view.position.set(x, y);
    // In front of the figure it hides.
    view.zIndex = y + 1;
    view.eventMode = "none";
    const circles = PUFF.circles.map(([dx, dy, r]) => {
      const circle = new Graphics().circle(0, 0, r * size).fill({ color: PUFF.colour });
      circle.position.set(dx * size, dy * size);
      view.addChild(circle);
      return { circle, dx, dy };
    });
    this.layer.addChild(view);
    this.running.push({
      view,
      elapsed: 0,
      length: PUFF.length,
      draw: (t) => {
        const grow = 0.5 + 0.8 * (1 - (1 - t) ** 2);
        for (const { circle, dx, dy } of circles) {
          circle.scale.set(grow);
          circle.position.set(dx * size * (1 + t * 0.6), dy * size * (1 + t * 0.3));
        }
        view.alpha = 0.95 * (1 - t) ** 1.5;
      },
    });
  }

  /** Advance every effect by `dt` ms; finished ones are removed. */
  step(dt: number): void {
    this.running = this.running.filter((effect) => {
      effect.elapsed += dt;
      const t = Math.min(1, effect.elapsed / effect.length);
      effect.draw(t);
      if (t < 1) return true;
      effect.view.destroy({ children: true });
      return false;
    });
  }

  /** How many effects are playing (for tests). */
  get count(): number {
    return this.running.length;
  }

  clear(): void {
    for (const effect of this.running) effect.view.destroy({ children: true });
    this.running = [];
  }
}

/** The "zzz" while asleep: small "z"s that float up and fade, staggered. */
const ZZZ = {
  colour: 0x3d4a5c,
  /** Each "z" floats for this long; they start this far apart. */
  period: 2400,
  stagger: 800,
  count: 3,
} as const;

/** A mark beside a figure's head, in its figure's container. */
export class MarkView {
  readonly view = new Container();
  private letters: Graphics[] = [];
  constructor(readonly name: "zzz") {
    this.view.eventMode = "none";
    for (let i = 0; i < ZZZ.count; i++) {
      const letter = new Graphics()
        .moveTo(-0.5, -0.5)
        .lineTo(0.5, -0.5)
        .lineTo(-0.5, 0.5)
        .lineTo(0.5, 0.5)
        .stroke({ width: 0.2, color: ZZZ.colour, cap: "round", join: "round" });
      this.letters.push(letter);
      this.view.addChild(letter);
    }
  }
  /**
   * Draw it at `time` (ms), `size` pixels high, drifting towards `facing`.
   * Still: one "z", not moving.
   */
  draw(time: number, size: number, facing: number, still: boolean): void {
    this.letters.forEach((letter, i) => {
      if (still) {
        letter.visible = i === 0;
        letter.scale.set(size);
        letter.position.set(0, 0);
        letter.alpha = 0.9;
        return;
      }
      letter.visible = true;
      const t = (((time - i * ZZZ.stagger) % ZZZ.period) + ZZZ.period) % ZZZ.period / ZZZ.period;
      letter.scale.set(size * (0.6 + 0.5 * t));
      letter.position.set(facing * size * 0.8 * t, -size * 2.4 * t);
      letter.alpha = Math.sin(t * Math.PI) * 0.9;
    });
  }
  destroy(): void {
    // Its figure may already have taken it down.
    if (!this.view.destroyed) this.view.destroy({ children: true });
  }
}
