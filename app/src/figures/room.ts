// The backstage room: where whole bodies stand, the furniture, and where
// half bodies stand behind it. Pure; in scene pixels. Part of ./index.ts.

/**
 * The room (doc/UI_IMPLEMENTATION_V2.md "Character page" and "Half-body
 * models"), in shares of the scene. Whole bodies stand on the floor in the
 * lower part of the scene, their heads below the sliding door's lower rail.
 * The furniture (`PIECES`) is always there. Only solid cover, currently
 * the low table, can hide the cut of a half-framed animated model.
 */
export const ROOM = {
  /** Backstage figures are drawn at 112% of their base size. */
  scale: 1.12,
  /** A resting head stays below this (the door's lower rail). */
  rail: 0.65,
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

/**
 * Where whole bodies stand. A figure of this height keeps its head below
 * the rail, so a tall one stands nearer the front.
 */
export function areas(stage: Stage, height = 0): { floor: Area } {
  const side = Math.min(stage.width * ROOM.side.share, ROOM.side.max);
  const bottom = stage.height * ROOM.front;
  return {
    floor: {
      left: side,
      right: stage.width - side,
      top: Math.min(bottom, stage.height * ROOM.rail + height),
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
        { x, y: y - 9 },
        { x, y: y + 9 },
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

/** Rebuild only on layout or model changes. Nine pixels clear the
 * contact shadow (centre two pixels below the feet, radius six). */
export function walkArea(area: Area, pieces: readonly Piece[], radius: number): WalkArea {
  return {
    ...area,
    radius,
    obstacles: pieces.flatMap((piece) => piece.ground.map((shape) => expand(shape, radius))),
    reserved: pieces.flatMap((piece) => piece.reserve ? [piece.reserve] : []),
  };
}

/** Clip the segment against each convex obstacle's interior. Its boundary
 * is safe because expansion already includes the full contact shadow. */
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
export function nearestFreePoint(area: WalkArea, point: Point): Point {
  const at = { x: clamp(point.x, area.left, area.right), y: clamp(point.y, area.top, area.bottom) };
  // A tall model can fit behind the hinge but have no way out between
  // the rail and the far tip. Only settle where it can reach the front.
  const front = { x: at.x, y: area.bottom };
  const reachable = (p: Point) => canWalkBetween(area, p, p) && !!findPath(area, front, p);
  if (reachable(at)) return at;
  let best: Point | undefined;
  const consider = (p: Point) => {
    if (inside(area, p) && (!best || distance(p, point) < distance(best, point)) && reachable(p))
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
