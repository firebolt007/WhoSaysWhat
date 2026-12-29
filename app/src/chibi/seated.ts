import { Container, Graphics, GraphicsPath } from "pixi.js";
import { drawChibi, RIG } from "./draw";
import bookSource from "./reading-book.svg?raw";
import sittingBody from "./takasugi-sit.svg?raw";
import type { ChibiDrawing } from "./drawings";
import type { ChibiLook } from "./id";

function shape(path: string, color: number) {
  return new Graphics().path(new GraphicsPath(path)).fill(color);
}

export function seated(look: ChibiLook): ChibiDrawing {
  const parts = drawChibi(look, "sit");
  parts.head.pivot.set(parts.frame.width / 2, 112);
  parts.head.position.copyFrom(parts.head.pivot);
  return { parts };
}

/** Support the weight on the left wing. Drape the other over one raised knee. */
export function takasugiSit(look: ChibiLook): ChibiDrawing {
  const drawing = seated(look);
  if (look.base !== "elizabeth" || look.outfit !== "takasugi") return drawing;
  const { body, head } = drawing.parts;
  // The custom silhouette replaces the whole seated body, including both default knees.
  for (const child of body.children) child.visible = false;
  // The adapter breathes and nods about the chin, so lean its parent.
  const tilt = new Container();
  tilt.pivot.copyFrom(head.pivot);
  tilt.position.set(head.pivot.x - 9, head.pivot.y);
  tilt.rotation = -0.07;
  drawing.parts.view.addChild(tilt);
  tilt.addChild(head);
  const silhouette = new Graphics().svg(sittingBody);
  silhouette.label = "sitting-body";
  body.addChild(silhouette);
  return drawing;
}

// The SVG is centred on the spine. Bend each anchor and control point so
// a redrawn leaf follows the same turn, with more lift at its upper edge.
function turnPage(rest: GraphicsPath, turn: number, lift: number) {
  const page = rest.clone(true);
  const tilt = Math.cos(Math.PI * turn);
  for (const { data } of page.instructions) {
    for (let i = 0; i + 1 < data.length; i += 2) {
      const x = data[i], y = data[i + 1];
      const across = Math.min(1, Math.max(0, x / 36));
      const top = Math.min(1, Math.max(0, (1 - y) / 22));
      const curl = Math.sin(Math.PI * across) * lift;
      data[i] = x * tilt + (9 + top * 10) * curl;
      data[i + 1] = y - top * (11 * across * lift + 14.5 * curl);
    }
  }
  return page;
}

/** Preserve SVG stacking order, including the moving leaf between paper and covers. */
function drawBook(book: Container, svg: Element) {
  let animateLeaf = (_turn: number, _lift: number) => {};
  for (const layer of svg.querySelectorAll("path")) {
    const graphic = new Graphics();
    graphic.label = layer.id;
    book.addChild(graphic);
    const path = new GraphicsPath(layer.getAttribute("d")!);
    const fill = layer.getAttribute("fill");
    const stroke = layer.getAttribute("stroke");
    const width = Number(layer.getAttribute("stroke-width") ?? 1);
    function paint(outline: GraphicsPath) {
      graphic.clear().path(outline);
      if (fill && fill !== "none") graphic.fill(fill);
      if (stroke) graphic.stroke({ color: stroke, width });
    }
    if (layer.id === "turning-page") {
      graphic.visible = false;
      animateLeaf = (turn, lift) => {
        graphic.visible = turn > 0 && turn < 1;
        if (graphic.visible) paint(turnPage(path, turn, lift));
      };
    } else paint(path);
  }
  return animateLeaf;
}

/** The book and both grips share a hinge. The loose leaf folds across the spine. */
export function bookreading(look: ChibiLook, artwork?: Element): ChibiDrawing {
  const { parts } = seated(look);
  const bird = look.base === "elizabeth";
  const book = new Container();
  const y = bird ? 144 : 137;
  book.position.set(100, y);
  parts.view.addChild(book);
  const svg = artwork ?? new DOMParser().parseFromString(bookSource, "image/svg+xml").documentElement;
  const animateLeaf = drawBook(book, svg);
  const grips: Graphics[] = [];
  for (const side of [-1, 1]) {
    const grip = bird
      ? shape("M55 -16 Q66 8 45 14 Q23 16 30 5 Q46 2 55 -16 Z", RIG.elizabeth.white)
      : new Graphics().ellipse(40, 4, 8, 7).fill(RIG.stick.shade).ellipse(39, 3, 7, 6).fill(RIG.stick.skin);
    grips.push(grip);
    grip.scale.x = side;
    book.addChild(grip);
  }
  return {
    parts,
    animate(pose) {
      const t = pose?.phase === "loop" ? pose.progress : 0;
      const turn = Math.max(0, Math.min(1, (t - 0.84) / 0.13));
      const reach = Math.sin(Math.PI * Math.max(0, (t - 0.79) / 0.21));
      grips[1].position.set(-6 * reach, -10 * reach);
      const lift = turn === 1 ? 0 : Math.sin(Math.PI * turn);
      book.y = y - 2 * lift;
      book.rotation = lift ? -0.035 * lift : 0;
      parts.eyes.y = RIG[look.base].eyes.y + 2 + lift;
      animateLeaf(turn, lift);
    },
  };
}
