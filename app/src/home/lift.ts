import { element } from "../ui/dom";

// The curtain lift between home and the reader (prototype/noren/seasons.html,
// doc/UI_IMPLEMENTATION_V2.md "Curtain lift"). 「开始」 lifts the two panels
// from the slit outwards while the reading data loads; the page going away
// then waits in a cover above the page (so the next render cannot clear it)
// and fades while the new page fades in under it. Going home plays it in
// reverse: the reader fades in the cover while the curtain comes down.
// Reduced motion: a short cross-fade, the curtain still.

/** Durations, ms. */
const OPEN = 1080;
const CLOSE = 810;
const REDUCED = 140;
/** The share of the timeline over which the pages cross-fade. */
const FADE = { from: 0.37, to: 0.95 };

/** The curtain drawing's own units (scenery/noren.svg). */
const WIDTH = 840;
const HEIGHT = 248;

let running = false;
/** Set by `settleLift`: the moving curtain stops where the page now is. */
let settled = false;
/** The cover in use, taken away at once when settled. */
let current: HTMLElement | undefined;

/** Is the curtain moving (a click on 「开始」 or 「角色后台」 waits)? */
export const lifting = () => running;

/**
 * Another way to change page while the curtain moves (the browser's back
 * and forward buttons): the cover goes now, and the lift ends at its next
 * frame without changing page itself.
 */
export function settleLift(): void {
  if (!running) return;
  settled = true;
  current?.remove();
}

/** Smootherstep of `t` between `from` and `to`. */
export function ease(t: number, from: number, to: number): number {
  const x = Math.min(1, Math.max(0, (t - from) / (to - from)));
  return x * x * x * (10 + x * (6 * x - 15));
}

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const frame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));

type Warp = (x: number, y: number) => [number, number];

/** A one-piece path sampled once; moved by a warp, or put back. */
function stretchable(path: SVGPathElement) {
  const original = path.getAttribute("d")!;
  const length = path.getTotalLength();
  const steps = Math.max(1, Math.ceil(length / 5));
  const points = Array.from({ length: steps + 1 }, (_, i) =>
    path.getPointAtLength((length * i) / steps),
  );
  return (warp: Warp | undefined) =>
    path.setAttribute(
      "d",
      warp
        ? "M" + points.map(({ x, y }) => warp(x, y).map((n) => n.toFixed(2)).join(",")).join("L")
        : original,
    );
}

/** A shape that moves whole: a flake, a fleck, a stroke of several parts. */
function movable(shape: SVGGraphicsElement) {
  const original = shape.getAttribute("transform");
  const box = shape.getBBox();
  const matrix = shape.transform.baseVal.consolidate()?.matrix;
  const centre = new DOMPoint(box.x + box.width / 2, box.y + box.height / 2);
  const anchor = matrix ? centre.matrixTransform(matrix) : centre;
  return (warp: Warp | undefined) => {
    if (!warp) {
      if (original === null) shape.removeAttribute("transform");
      else shape.setAttribute("transform", original);
      return;
    }
    const [x, y] = warp(anchor.x, anchor.y);
    shape.setAttribute(
      "transform",
      `translate(${x - anchor.x} ${y - anchor.y}) ${original ?? ""}`,
    );
  };
}

/** Where a control sits on the drawing, measured at rest. */
interface Control {
  el: HTMLElement;
  slip: boolean;
  x: number;
  y: number;
}

/**
 * One panel of the home curtain and the controls on it, posed at `t` (0: at
 * rest, 1: lifted). Near the slit the cloth lifts first; the outer edge
 * follows. The controls ride the cloth and fade; the slips swing and
 * shorten with the hem.
 */
function panel(home: HTMLElement, side: -1 | 1): (t: number) => void {
  const svg = home.querySelector<SVGSVGElement>(".home-curtain svg")!;
  const group = svg.querySelector(side < 0 ? ".noren-left" : ".noren-right")!;
  const cloth = group.querySelector<SVGGElement>(".noren-cloth")!;
  // The slit in use (style.css shortens it on the portrait board).
  const clip = getComputedStyle(cloth).clipPath.match(/#([\w-]+)/)?.[1];
  const edge = clip ? svg.querySelector<SVGPathElement>(`#${clip} path`) : null;
  const onePiece = (path: Element) => !path.getAttribute("d")!.slice(1).includes("M");
  const shapes = [...cloth.querySelectorAll<SVGGraphicsElement>("path, circle, use")];
  const fold = cloth.querySelector<SVGPathElement>(".noren-fold");
  const moves = [
    ...(edge ? [stretchable(edge)] : []),
    ...shapes.map((shape) =>
      shape.localName === "path" && onePiece(shape)
        ? stretchable(shape as SVGPathElement)
        : movable(shape),
    ),
  ];
  const box = svg.getBoundingClientRect();
  const sx = box.width / WIDTH;
  const sy = box.height / HEIGHT;
  const half = side < 0 ? ".cast-strip" : ".home-action";
  const controls: Control[] = [
    ...home.querySelectorAll<HTMLElement>(
      `${half} :is(.home-title, .cast-chip, .cast-add, .cast-empty, .collection-picker, .start)`,
    ),
  ].map((el) => {
    const slip = el.matches(".cast-chip");
    const rect = el.getBoundingClientRect();
    return {
      el,
      slip,
      x: (rect.left + rect.width / 2 - box.left) / sx,
      // A slip hangs from its pin.
      y: (rect.top + rect.height * (slip ? 0.05 : 0.5) - box.top) / sy,
    };
  });
  return (t) => {
    if (t <= 0) {
      for (const move of moves) move(undefined);
      fold?.setAttribute("opacity", "0");
      for (const { el } of controls)
        for (const property of ["translate", "rotate", "scale", "opacity"])
          el.style.removeProperty(property);
      return;
    }
    // The right panel follows the left a moment later.
    const time = side < 0 ? t : t - 0.034;
    const pull = ease(time, 0, 0.76);
    const raise = ease(time, 0.085, 0.94);
    const wave = Math.sin(Math.PI * pull);
    const warp: Warp = (x, y) => {
      const v = Math.max(0, (y - 19) / 227);
      const distance = Math.min(1, Math.abs(x - 420) / 410);
      const near = 1 - distance;
      const flare = 8 * Math.sin(6 * v - time * 6 + distance) * wave;
      const shift = v * (215 * pull * near ** 1.55 + 13 * wave * distance + flare);
      const bend = Math.max(0, 1 - distance - shift / 410);
      const crease = 6.5 * Math.sin(11 * distance + 2 * v - 7 * time) * wave;
      const height = v * (raise * (60 + 157 * bend) + pull * 30 * near + crease);
      return [x + side * shift, y - height];
    };
    for (const move of moves) move(warp);
    fold?.setAttribute("opacity", String(wave * 0.19));
    for (const { el, slip, x, y } of controls) {
      const [u, v] = warp(x, y);
      const lag = slip ? wave * Math.sin(7 * time + x / 100) * 6 : 0;
      if (slip) {
        const hem = warp(x, 226)[1];
        el.style.scale = `1 ${Math.min(1, (hem - v) / (226 - y))}`;
      }
      // The picker is wide: it rides the cloth under both its ends.
      const reach = el.matches(".collection-picker") ? 110 : 0;
      const lift = reach ? (warp(x - reach, y)[1] + warp(x + reach, y)[1] + 2 * v) / 4 : v;
      el.style.translate = `${(u - x) * sx}px ${(lift - y) * sy}px`;
      el.style.rotate = `${slip ? -side * (pull * 20 + lag) : side * pull * 7}deg`;
      el.style.opacity = String(1 - ease(time, 0.12 + Math.abs(x - 420) / 3400, 0.57));
    }
  };
}

/** Both panels of the home page's curtain, posed together. */
function curtainOf(home: HTMLElement): (t: number) => void {
  const left = panel(home, -1);
  const right = panel(home, 1);
  return (t) => {
    left(t);
    right(t);
  };
}

/**
 * A cover over the page, holding the page that goes away while the next one
 * renders under it. It takes the pointer, so nothing under it is pressed.
 */
function cover(content: Node[], className = ""): HTMLElement {
  const layer = (current = element("div", `page-lift ${className}`.trim()));
  const held = element("div", "page-lift-content");
  held.inert = true;
  held.append(...content);
  layer.append(held);
  document.body.append(layer);
  return layer;
}

export interface Pages {
  root: HTMLElement;
  nav: HTMLElement;
}

/**
 * 「开始」 on the home page: lift the curtain while `load` fetches the
 * reading data, then `go` renders the reader and the pages cross-fade.
 */
export async function liftCurtain(
  { root, nav }: Pages,
  load: () => Promise<unknown>,
  go: () => Promise<unknown>,
): Promise<void> {
  const home = root.querySelector<HTMLElement>(":scope > .home");
  if (running || !home) return;
  running = true;
  document.documentElement.dataset.lift = "open";
  const still = reduced();
  const loaded = load().catch(() => {});
  let ready = false;
  void loaded.then(() => (ready = true));
  const pose = still ? () => {} : curtainOf(home);
  const figures = [...home.querySelectorAll<HTMLElement>(".backstage-layer, .backstage-actors")];
  // A long cast is shown as it is scrolled while its slips leave the row.
  const members = home.querySelector<HTMLElement>(".cast-members");
  if (members && !still) {
    members.style.translate = `${-members.scrollLeft}px 0`;
    home.classList.add("home-lifting");
  }
  const begin = await frame();
  let layer: HTMLElement | undefined;
  let faded: number | undefined;
  const fadeFor = still ? REDUCED : OPEN * (FADE.to - FADE.from);
  for (;;) {
    const now = await frame();
    if (settled) break;
    const t = still ? 0 : Math.min(1, (now - begin) / OPEN);
    pose(t);
    for (const figure of figures) figure.style.opacity = String(1 - ease(t, 0.05, 0.3));
    // The reader renders once the curtain is up far enough and the data is in.
    if (!layer && ready && (still || t >= FADE.from)) {
      layer = cover([home]);
      root.style.opacity = nav.style.opacity = "0";
      await go();
      faded = await frame();
      continue;
    }
    if (faded === undefined) continue;
    const fade = still
      ? Math.min(1, (now - faded) / fadeFor)
      : ease((now - faded) / fadeFor, 0, 1);
    layer!.style.opacity = String(1 - fade);
    root.style.opacity = nav.style.opacity = String(fade);
    root.style.translate = still ? "" : `0 ${2 * (1 - fade)}%`;
    // The curtain finishes too (it stays still with reduced motion).
    if (fade >= 1 && (still || t >= 1)) break;
  }
  layer?.remove();
  for (const style of [root.style, nav.style]) {
    style.removeProperty("opacity");
    style.removeProperty("translate");
  }
  // The curtain and the figures' layers are kept (home/curtain.ts,
  // home/scene.ts): put them back for next time.
  pose(0);
  for (const figure of figures) figure.style.removeProperty("opacity");
  home.classList.remove("home-lifting");
  finish();
}

function finish(): void {
  current = undefined;
  settled = false;
  delete document.documentElement.dataset.lift;
  running = false;
}

/**
 * 「角色后台」 in the reader: `go` renders home under the reader, with the
 * curtain lifted; the reader fades while the curtain comes down.
 */
export async function lowerCurtain(
  { root, nav }: Pages,
  go: () => unknown,
): Promise<void> {
  if (running) return;
  running = true;
  document.documentElement.dataset.lift = "close";
  const still = reduced();
  // The reader as it is, scrolled where it is, with its header.
  const page = root.cloneNode(false) as HTMLElement;
  page.removeAttribute("id");
  page.append(...root.childNodes);
  // The header's styles follow its id; the copy has the class instead.
  const header = nav.cloneNode(true) as HTMLElement;
  header.removeAttribute("id");
  header.classList.add("page-lift-nav");
  const sheet = element("div", "page-lift-sheet");
  sheet.style.top = `${-scrollY}px`;
  sheet.append(header, page);
  const layer = cover([sheet], `page-lift-${document.body.dataset.view ?? "text"}`);
  go();
  const home = root.querySelector<HTMLElement>(":scope > .home");
  const pose = still || !home ? () => {} : curtainOf(home);
  pose(1);
  const begin = await frame();
  for (;;) {
    const now = await frame();
    if (settled) break;
    const elapsed = (now - begin) / (still ? REDUCED : CLOSE);
    const t = Math.max(0, 1 - elapsed);
    pose(t);
    const fade = still ? t : ease(t, FADE.from, FADE.to);
    layer.style.opacity = String(fade);
    sheet.style.translate = still ? "" : `0 ${2 * (1 - ease(t, 0.32, 1))}%`;
    if (t <= 0) break;
  }
  pose(0);
  layer.remove();
  const done = !settled;
  finish();
  if (done) home?.querySelector<HTMLElement>(".start")?.focus({ preventScroll: true });
}
