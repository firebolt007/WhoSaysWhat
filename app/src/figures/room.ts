import type { FocusActivity } from "./machine";
// The backstage room: where whole bodies stand, the furniture, and where
// half bodies stand behind it. Pure; in scene pixels. Part of ./index.ts.

/**
 * The room (doc/UI_IMPLEMENTATION_V2.md "Character page" and "Half-body
 * models"), in shares of the scene. Whole bodies stand on the floor in the
 * lower part of the scene, their feet at or below the sliding door's lower rail.
 * The furniture (`PIECES`) is always there. Only solid cover, currently
 * the low table, can hide the cut of a half-framed animated model.
 */
export const ROOM = {
  /** Backstage figures are drawn at 112% of their base size. */
  scale: 1.12,
  /** Back edge of the floor at the door's lower rail. */
  rail: 0.65,
  /** Foot line on the outdoor boards (veranda.svg, between y=458 and 521). */
  veranda: 0.59,
  /** The nearest feet. */
  front: 0.98,
  /** Each side of the floor kept free. */
  side: { share: 0.08, max: 120 },
  /** A half body fits within these shares of the room (112% included). */
  half: {
    wide: { width: 0.1254, height: 0.1747 },
    portrait: { width: 0.2307, height: 0.1568 },
    /** At most this share of its own slot's width. */
    slot: 0.9,
  },
  /** Scenes up to this height use the portrait's lower height limit. */
  short: 370,
} as const;

export type PieceKind = "screen" | "table";
/** Left, top, width, height, in shares of the scene. */
type Rect = readonly [number, number, number, number];
export interface Point {
  x: number;
  y: number;
}
export interface Avoid {
  x: number;
  radius: number;
}

/**
 * A spot on a piece that offers an activity (design §2.6, guide step 10):
 * a behaviour row whose `at` is this `kind` happens only here.
 */
export interface PlaceSpec {
  /** Unique: a figure claims a place by its id. */
  id: string;
  /** What it is for: a behaviour row's `at` (figures/behaviour.ts). */
  kind: string;
  /** Who may use it. */
  for: readonly ("character" | "cat")[];
  /** How many figures it holds at once. */
  capacity: number;
  /** Where the figure stands, as shares of its piece: across, and down (1: the foot line). */
  at: readonly [number, number];
  /** The side it shows: facing the viewer, or turned away (with step 7). */
  view: "front" | "back";
}
/** Each ground shape is a segment or a convex polygon in SVG view-box
 * coordinates. Use separate segments for folds, excluding painted shadows. */
export interface PieceSpec {
  kind: PieceKind;
  rect: { wide: Rect; portrait: Rect };
  viewBox: readonly [number, number];
  ground: readonly (readonly [number, number][])[];
  /** Horizontal travel and cut height as fractions of the drawing. */
  cover?: { from: number; to: number; cut: number };
  /** Leave a prop at this fraction of the width clear of resting figures. */
  reserve?: number;
  places?: readonly PlaceSpec[];
}

export const PIECES: readonly PieceSpec[] = [
  {
    kind: "screen",
    rect: { wide: [-0.044, 0.628, 0.34, 0.27], portrait: [-0.06, 0.67, 0.49, 0.205] },
    viewBox: [480, 252],
    ground: [
      [
        [0, 215],
        [114, 238],
      ],
      [
        [114, 238],
        [469, 189],
      ],
    ],
    reserve: 0.53, // the book leaning against the long panel
  },
  {
    kind: "table",
    rect: { wide: [0.746, 0.748, 0.216, 0.08], portrait: [0.64, 0.748, 0.337, 0.072] },
    viewBox: [400, 120],
    ground: [
      [
        [56, 85],
        [326, 85],
        [362, 102],
        [35, 102],
      ],
    ],
    cover: { from: 0.105, to: 0.87, cut: 0.18 },
    places: [
      { id: "table-left", kind: "table", for: ["character"], capacity: 1, at: [0.3, 0.55], view: "front" },
      { id: "table-right", kind: "table", for: ["character"], capacity: 1, at: [0.7, 0.55], view: "front" },
    ],
  },
];

/** The scene's size, in pixels. */
export interface Stage {
  width: number;
  height: number;
}
export interface Area {
  left: number;
  right: number;
  /** Feet between these heights (equal for a half body's line). */
  top: number;
  bottom: number;
}

/** The portrait composition: ≤660px portrait, or 9:10 and narrower. */
export function isPortrait(stage: Stage): boolean {
  return (stage.width <= 660 && stage.height >= stage.width) || stage.width / stage.height <= 0.9;
}

/** All whole bodies share the floor, anchored at the feet. */
export function areas(stage: Stage): { floor: Area } {
  const side = Math.min(stage.width * ROOM.side.share, ROOM.side.max);
  const bottom = stage.height * ROOM.front;
  return {
    floor: {
      left: side,
      right: stage.width - side,
      top: stage.height * ROOM.rail,
      bottom,
    },
  };
}

/** A piece of furniture, in scene pixels. */
export interface Piece {
  kind: PieceKind;
  left: number;
  top: number;
  width: number;
  height: number;
  /** Depth of the foremost point of contact, used to sort the sprite. */
  foot: number;
  ground: Point[][];
  /** Keep automatic stops clear of this prop when space permits. */
  reserve?: Area;
  cover?: { from: number; to: number; cut: number };
}

export function furniture(stage: Stage): Piece[] {
  const shape = isPortrait(stage) ? "portrait" : "wide";
  return PIECES.map(({ kind, rect, viewBox, ground: base, cover, reserve }) => {
    const [l, t, w, h] = rect[shape];
    const left = l * stage.width,
      width = w * stage.width;
    const top = t * stage.height,
      height = h * stage.height;
    const ground = base.map((points) =>
      points.map(([x, y]) => ({
        x: left + (width * x) / viewBox[0],
        y: top + (height * y) / viewBox[1],
      })),
    );
    const foot = Math.max(...ground.flat().map((p) => p.y));
    const piece: Piece = {
      kind,
      left,
      top,
      width,
      height,
      ground,
      foot,
    };
    if (cover)
      piece.cover = {
        from: left + width * cover.from,
        to: left + width * cover.to,
        cut: top + height * cover.cut,
      };
    if (reserve !== undefined) {
      const x = left + width * reserve;
      const margin = Math.min(stage.width, stage.height) * 0.14;
      piece.reserve = { left: x - margin, right: x + margin, top: foot - margin, bottom: stage.height };
    }
    return piece;
  });
}

/** A place in scene pixels: where a figure stands to use it. */
export interface Place extends Omit<PlaceSpec, "at"> {
  /** The piece it is on. */
  piece: PieceKind | "floor" | "veranda";
  x: number;
  y: number;
}
/** Every place on the furniture, as drawn in this scene. */
export function places(stage: Stage): Place[] {
  const pieces = furniture(stage);
  return PIECES.flatMap((spec, i) =>
    (spec.places ?? []).map(({ at: [across, down], ...place }) => ({
      ...place,
      piece: spec.kind,
      x: pieces[i]!.left + pieces[i]!.width * across,
      y: pieces[i]!.top + pieces[i]!.height * down,
    })),
  );
}
/**
 * The places one figure may use: those with room left by the others
 * (`held`: the place each other figure holds), and its own (`own`).
 */
export function placesFor(
  all: readonly Place[],
  held: readonly (string | undefined)[],
  own?: string,
): Place[] {
  return all.filter(
    (place) => place.id === own || held.filter((id) => id === place.id).length < place.capacity,
  );
}

/** How near its feet a place must be for a figure put down there to be at it (px). */
export const PUT_REACH = 60;
/**
 * Where a figure was put down (guide step 14d): the place nearest its feet,
 * within `PUT_REACH`, of those it may use (`placesFor`); none further away.
 */
export function placeNear(
  all: readonly Place[],
  feet: { x: number; y: number },
  reach: number = PUT_REACH,
): Place | undefined {
  let near: Place | undefined;
  let nearest = reach;
  for (const place of all) {
    const distance = Math.hypot(place.x - feet.x, place.y - feet.y);
    if (distance <= nearest) {
      near = place;
      nearest = distance;
    }
  }
  return near;
}

/** How big a half body may be: a share of the room's width and height. */
export function halfLimit(stage: Stage): { width: number; height: number } {
  const limit = isPortrait(stage) ? ROOM.half.portrait : ROOM.half.wide;
  const height = stage.height <= ROOM.short ? ROOM.half.portrait.height : limit.height;
  return { width: limit.width * stage.width, height: height * stage.height };
}

/**
 * Where the n-th half body stands: its piece (alternating), its share of
 * that piece's walk, the widest it may be there, and its line.
 */
export interface HalfSlot {
  piece: Piece;
  area: Area;
  width: number;
}
export function halfSlots(stage: Stage, count: number, furnishings = furniture(stage)): HalfSlot[] {
  const pieces = furnishings.filter((piece) => piece.cover);
  const limit = halfLimit(stage);
  return Array.from({ length: count }, (_, i) => {
    const n = pieces.length;
    const piece = pieces[i % n]!;
    const { from, to, cut } = piece.cover!;
    const sharing = Math.ceil((count - (i % n)) / n);
    const k = Math.floor(i / n);
    const share = (to - from) / sharing;
    const width = Math.min(limit.width, share * ROOM.half.slot);
    const start = from + k * share;
    let left = start + width / 2;
    let right = start + share - width / 2;
    if (left > right) left = right = start + share / 2;
    return { piece, area: { left, right, top: cut, bottom: cut }, width };
  });
}

/** Project reachable places onto a half body’s stretch of the tabletop. */
export function placesOnLine(all: readonly Place[], slot: HalfSlot): Place[] {
  const { left, right, top } = slot.area;
  const half = slot.width / 2;
  return all
    .filter(
      (place) =>
        place.piece === slot.piece.kind && place.x >= left - half && place.x <= right + half,
    )
    .map((place) => ({ ...place, x: Math.min(right, Math.max(left, place.x)), y: top }));
}

/** Frontmost ground edge at x. Beyond the ends, use the nearest end
 * while a figure still overlaps the drawing. */
export function groundAt(piece: Piece, x: number): number {
  let nearest = Infinity,
    depth = -Infinity;
  for (const shape of piece.ground) {
    for (let i = 0; i < shape.length; i++) {
      const a = shape[i],
        b = shape[(i + 1) % shape.length];
      const dx = b.x - a.x;
      const t = dx ? Math.max(0, Math.min(1, (x - a.x) / dx)) : 0;
      const distance = Math.abs(x - (a.x + t * dx));
      const y = a.y + t * (b.y - a.y);
      if (distance < nearest - EPS) depth = y;
      else if (distance <= nearest + EPS) depth = Math.max(depth, y);
      nearest = Math.min(nearest, distance);
    }
  }
  return depth;
}

/** Each piece has a single sprite. Map the band in front of a receding
 * edge just above that sprite, preserving y order within the band. */
export function depthAt(pieces: readonly Piece[], { x, y }: Point, radius = 0): number {
  let depth = y;
  for (const piece of pieces) {
    if (x + radius < piece.left || x - radius > piece.left + piece.width) continue;
    if (y >= groundAt(piece, x)) depth = Math.max(depth, piece.foot + y * 0.0001);
  }
  return depth;
}

export interface WalkArea extends Area {
  radius?: number;
  /** Obstacles include clearance for the feet of this particular model. */
  obstacles?: Point[][];
  reserved?: Area[];
}

const EPS = 1e-6;
const cross = (a: Point, b: Point, p: Point) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);

/** Sweep a foot-sized rectangle along the ground shape. The convex hull
 * of its corners is the region the figure's centre must avoid. */
function expand(shape: Point[], radius: number): Point[] {
  const points = shape
    .flatMap(({ x, y }) =>
      [x - radius, x + radius].flatMap((x) => [
        { x, y: y - 5 },
        { x, y: y + 5 },
      ]),
    )
    .sort((a, b) => a.x - b.x || a.y - b.y);
  const chain = (ordered: Point[]) => {
    const hull: Point[] = [];
    for (const p of ordered) {
      while (hull.length >= 2 && cross(hull[hull.length - 2], hull[hull.length - 1], p) <= EPS)
        hull.pop();
      hull.push(p);
    }
    return hull.slice(0, -1);
  };
  return [...chain(points), ...chain(points.reverse())];
}

/** Rebuild only on layout or model changes. Allow five pixels
 * either side of the foot line. Soft shadows can overlap furniture. */
export function walkArea(area: Area, pieces: readonly Piece[], radius: number): WalkArea {
  return {
    ...area,
    radius,
    obstacles: pieces.flatMap((piece) => piece.ground.map((shape) => expand(shape, radius))),
    reserved: pieces.flatMap((piece) => piece.reserve ? [piece.reserve] : []),
  };
}

/** Clip the segment against each convex obstacle's interior. Its boundary
 * is safe because expansion already includes the feet. */
export function canWalkBetween(area: WalkArea, from: Point, to: Point): boolean {
  return !area.obstacles?.some((shape) => {
    let enter = 0,
      leave = 1;
    for (let i = 0; i < shape.length; i++) {
      const a = shape[i],
        b = shape[(i + 1) % shape.length];
      const start = cross(a, b, from),
        end = cross(a, b, to);
      if (start <= EPS && end <= EPS) return false;
      if (start <= EPS) enter = Math.max(enter, start / (start - end));
      if (end <= EPS) leave = Math.min(leave, start / (start - end));
      if (enter >= leave - EPS) return false;
    }
    return true;
  });
}

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
function inside(area: Area, p: Point) {
  return (
    p.x >= area.left - EPS &&
    p.x <= area.right + EPS &&
    p.y >= area.top - EPS &&
    p.y <= area.bottom + EPS
  );
}

/** Project a drop onto the nearest free edge, including where a piece
 * meets an edge of the usable floor. */
export function nearestFreePoint(area: WalkArea, point: Point, requireExit = false): Point {
  const at = { x: clamp(point.x, area.left, area.right), y: clamp(point.y, area.top, area.bottom) };
  // A new arrival needs a way out. A carried figure can be lifted out again.
  const front = { x: at.x, y: area.bottom };
  const free = (p: Point) => canWalkBetween(area, p, p) && (!requireExit || !!findPath(area, front, p));
  if (free(at)) return at;
  let best: Point | undefined;
  const consider = (p: Point) => {
    if (inside(area, p) && (!best || distance(p, point) < distance(best, point)) && free(p))
      best = p;
  };
  for (const shape of area.obstacles ?? []) {
    for (let i = 0; i < shape.length; i++) {
      const a = shape[i],
        b = shape[(i + 1) % shape.length];
      const dx = b.x - a.x,
        dy = b.y - a.y;
      const onEdge = (t: number) => {
        if (t >= 0 && t <= 1) consider({ x: a.x + dx * t, y: a.y + dy * t });
      };
      consider(a);
      onEdge(((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy));
      if (dx) {
        onEdge((area.left - a.x) / dx);
        onEdge((area.right - a.x) / dx);
      }
      if (dy) {
        onEdge((area.top - a.y) / dy);
        onEdge((area.bottom - a.y) / dy);
      }
    }
  }
  return best ?? front;
}

/** Straight walks are the common case. For a detour, connect visible
 * obstacle corners and use the shortest reachable route (Dijkstra). */
export function findPath(area: WalkArea, from: Point, to: Point): Point[] | undefined {
  if (!inside(area, from) || !inside(area, to)) return;
  if (canWalkBetween(area, from, to)) return [to];
  const corners = (area.obstacles ?? [])
    .flat()
    .filter((p) => inside(area, p) && canWalkBetween(area, p, p));
  const points = [from, to, ...corners];
  const costs = points.map(() => Infinity);
  const previous = points.map(() => -1);
  const seen = new Set<number>();
  costs[0] = 0;
  while (true) {
    let i = -1;
    for (let j = 0; j < points.length; j++)
      if (!seen.has(j) && costs[j] < (costs[i] ?? Infinity)) i = j;
    if (i < 0) return;
    if (i === 1) {
      const route: Point[] = [];
      for (; i > 0; i = previous[i]) route.unshift(points[i]);
      return route;
    }
    seen.add(i);
    for (let j = 1; j < points.length; j++) {
      if (seen.has(j)) continue;
      const cost = costs[i] + distance(points[i], points[j]);
      if (cost < costs[j] && canWalkBetween(area, points[i], points[j])) {
        costs[j] = cost;
        previous[j] = i;
      }
    }
  }
}

/** Figures can stop on either side of furniture. Prefer to leave props
 * and the pinned figure clear, always respecting physical obstacles. */
export function pointIn(area: WalkArea, random: () => number, avoid?: Avoid): { x: number; y: number } {
  const y = area.top + random() * (area.bottom - area.top);
  const pinned: [number, number][] = avoid ? [[avoid.x - avoid.radius, avoid.x + avoid.radius]] : [];
  const reserved = (area.reserved ?? [])
    .filter((region) => region.top <= y && y <= region.bottom)
    .map((region): [number, number] => [region.left, region.right]);
  // Intersect this horizontal slice of the floor with each convex obstacle.
  const solid: [number, number][] = [];
  for (const shape of area.obstacles ?? []) {
    const xs: number[] = [];
    for (let i = 0; i < shape.length; i++) {
      const a = shape[i],
        b = shape[(i + 1) % shape.length];
      if ((a.y > y) !== (b.y > y)) xs.push(a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y));
    }
    if (xs.length) solid.push([Math.min(...xs), Math.max(...xs)]);
  }
  const at = random();
  for (const blocked of [[...pinned, ...reserved], reserved, pinned, []]) {
    const stretches = freeStretches([area.left, area.right], [...solid, ...blocked]);
    const total = stretches.reduce((sum, [low, high]) => sum + high - low, 0);
    if (!total) continue;
    let left = at * total;
    for (const [low, high] of stretches) {
      if (left <= high - low) return { x: Math.min(high, low + left), y };
      left -= high - low;
    }
    return { x: stretches.at(-1)![1], y };
  }
  return nearestFreePoint(area, { x: area.left + at * (area.right - area.left), y });
}
/** What is left of a stretch once the blocked ones are taken out. */
function freeStretches([low, high]: [number, number], blocked: [number, number][]): [number, number][] {
  let free: [number, number][] = [[low, high]];
  for (const [from, to] of blocked)
    free = free.flatMap(
      ([a, b]): [number, number][] =>
        [
          [a, Math.min(b, from)],
          [Math.max(a, to), b],
        ].filter(([c, d]) => d! > c!) as [number, number][],
    );
  return free;
}

/** Try another destination if the rail or a wall cuts off the route. */
export function freePath(area: WalkArea, from: Point, random: () => number, avoid?: Avoid) {
  for (let i = 0; i < 3; i++) {
    const route = findPath(area, from, pointIn(area, random, avoid));
    if (route) return route;
  }
}

/** A writer shares the normal table seats. Only the companion sees the floor stops. */
export function focusKind(activity: FocusActivity): string {
  return activity === "letterwriting" ? "table" : activity;
}

/** Directed stops on the floor. Keep the screen props clear even on a narrow phone. */
export function focusFloor(
  stage: Stage,
  area: WalkArea,
  activity: Exclude<FocusActivity, "letterwriting">,
  pieces = furniture(stage),
): Place {
  if (activity === "swordtraining") {
    return {
      id: activity, kind: activity, piece: "veranda",
      x: stage.width / 2, y: stage.height * ROOM.veranda,
      capacity: 1, for: ["character"], view: "front",
    };
  }
  const reading = activity === "bookreading";
  const screen = pieces.find(piece => piece.kind === "screen") ?? furniture(stage)[0]!;
  const radius = area.radius ?? 0;
  const x = reading
    ? Math.max(screen.left + screen.width * 0.94, (screen.reserve?.right ?? 0) + radius * 2)
    : (area.left + area.right) / 2;
  const y = reading ? groundAt(screen, x) + 10 : area.top + (area.bottom - area.top) * 0.73;
  const spot = nearestFreePoint(area, { x, y });
  return {
    ...spot, id: activity, kind: activity, piece: "floor",
    capacity: 1, for: ["character"], view: "front",
  };
}
