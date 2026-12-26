// The backstage room: where whole bodies stand, the furniture, and where
// half bodies stand behind it. Pure; in scene pixels. Part of ./index.ts.

/**
 * The room (doc/UI_IMPLEMENTATION_V2.md "Character page" and "Half-body
 * models"), in shares of the scene. Whole bodies stand on the floor in the
 * lower part of the scene, their heads below the sliding door's lower rail.
 * The furniture (`PIECES`) is always there. Half bodies stand behind the
 * folding screen (the first, third…) and the low table (the second,
 * fourth…), which hide where they are cut off.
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
/** One piece of furniture, as the room describes it. */
export interface PieceSpec {
  kind: PieceKind;
  /** Where it stands in each composition. */
  rect: { wide: Rect; portrait: Rect };
  /** It hides the cut of the half bodies standing behind it. */
  cover?: "half";
  /** The stretch a half body walks along behind it (shares of its width). */
  walk?: readonly [number, number];
  /** Its places. */
  places?: readonly PlaceSpec[];
}
/**
 * The furniture, always in the room; a new piece is one more entry. The
 * screen's long leaf slopes (svg units of scenery/byobu.svg, 400 × 170):
 * its edge runs from y 52 at the hinge (x 94) to y 0 at x 394, and the cut
 * is buried 9 units below it (`cutAt`). The table's cut sits `TABLE_CUT`
 * down, inside its solid top.
 */
export const PIECES: readonly PieceSpec[] = [
  {
    kind: "screen",
    rect: { wide: [-0.046, 0.795, 0.35, 0.164], portrait: [-0.046, 0.795, 0.435, 0.118] },
    cover: "half",
    walk: [0.26, 0.96],
  },
  {
    kind: "table",
    rect: { wide: [0.746, 0.748, 0.216, 0.08], portrait: [0.64, 0.748, 0.337, 0.072] },
    cover: "half",
    walk: [0.105, 0.87],
    // Its long side, in two (decided 2026-12-26): behind the table, which
    // hides the legs, facing the viewer; one figure each.
    places: [
      { id: "table-left", kind: "table", for: ["character"], capacity: 1, at: [0.3, 0.55], view: "front" },
      { id: "table-right", kind: "table", for: ["character"], capacity: 1, at: [0.7, 0.55], view: "front" },
    ],
  },
];
/** Where a half body behind the table is cut off: a share of its height down. */
const TABLE_CUT = 0.18;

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
  return (
    (stage.width <= 660 && stage.height >= stage.width) ||
    stage.width / stage.height <= 0.9
  );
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
  /** Its foot line: where it meets the floor. Sets its depth. */
  foot: number;
  /**
   * Where feet would be hidden by it (its x span, from its top to its foot):
   * a free walk never ends there.
   */
  footprint: Area;
  cover?: "half";
  /** Where half bodies walk behind it: from and to (its width if none). */
  from: number;
  to: number;
}

/** Every piece of furniture, as drawn in this scene. */
export function furniture(stage: Stage): Piece[] {
  const shape = isPortrait(stage) ? "portrait" : "wide";
  return PIECES.map((spec) => {
    const [l, t, w, h] = spec.rect[shape];
    const [from, to] = spec.walk ?? [0, 1];
    const left = l * stage.width;
    const width = w * stage.width;
    const top = t * stage.height;
    const height = h * stage.height;
    return {
      kind: spec.kind,
      left,
      top,
      width,
      height,
      foot: top + height,
      footprint: { left, right: left + width, top, bottom: top + height },
      ...(spec.cover && { cover: spec.cover }),
      from: left + width * from,
      to: left + width * to,
    };
  });
}
/** Where feet would be hidden: every piece's footprint. */
export function footprints(stage: Stage): Area[] {
  return furniture(stage).map((piece) => piece.footprint);
}

/** A place in scene pixels: where a figure stands to use it. */
export interface Place extends Omit<PlaceSpec, "at"> {
  /** The piece it is on. */
  piece: PieceKind;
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
  const height =
    stage.height <= ROOM.short ? ROOM.half.portrait.height : limit.height;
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
export function halfSlots(stage: Stage, count: number): HalfSlot[] {
  const pieces = furniture(stage).filter((piece) => piece.cover === "half");
  const limit = halfLimit(stage);
  return Array.from({ length: count }, (_, i) => {
    const n = pieces.length;
    const piece = pieces[i % n]!;
    const sharing = Math.ceil((count - (i % n)) / n);
    const k = Math.floor(i / n);
    const share = (piece.to - piece.from) / sharing;
    const width = Math.min(limit.width, share * ROOM.half.slot);
    const start = piece.from + k * share;
    let left = start + width / 2;
    let right = start + share - width / 2;
    if (left > right) left = right = start + share / 2;
    const y = cutAt(piece, (left + right) / 2, width);
    return { piece, area: { left, right, top: y, bottom: y }, width };
  });
}

/**
 * The places a half body may use until pictures have their base (guide
 * step 10): those on the piece it stands behind, in the stretch it owns
 * there, moved onto its line: as near across as its line allows, at the
 * line's height. It only slides along its line, and the piece keeps hiding
 * its cut.
 */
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

/**
 * Where a portrait of this width, centred at x, is cut off: behind the
 * screen, just below the sloping edge of the long leaf at its left side;
 * behind the table, inside the top.
 */
export function cutAt(piece: Piece, x: number, width: number): number {
  if (piece.kind === "table") return piece.top + piece.height * TABLE_CUT;
  const edge = (x - width / 2 - piece.left) / piece.width;
  const units = Math.min(52, Math.max(0, 52 - ((400 * edge - 94) * 52) / 300)) + 9;
  return piece.top + (piece.height * units) / 170;
}
