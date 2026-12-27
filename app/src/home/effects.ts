// Backstage effects drawn beside the models (doc/BACKSTAGE_BEHAVIOUR.md
// §2.10: seen on the canvas, so drawn with Pixi): the puff a figure appears
// or disappears in, which sorts with the figures and the furniture by its
// feet and is advanced by the scene's own frame. The marks beside a head and
// the background behind a figure are the states' drawings
// (image/symbols.ts, image/backgrounds.ts), placed by the scene.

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
