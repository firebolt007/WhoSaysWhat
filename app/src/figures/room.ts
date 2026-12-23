// The backstage room: where whole bodies stand, the furniture, and where
// half bodies stand behind it. Pure; in scene pixels. Part of ./index.ts.

/**
 * The room (doc/UI_IMPLEMENTATION_V2.md "Character page" and "Half-body
 * models"), in shares of the scene. Whole bodies stand on the floor in the
 * lower part of the scene, their heads below the sliding door's lower rail.
 * Half bodies stand behind the folding screen (the first, third…) and the
 * low table (the second, fourth…), which hide where they are cut off.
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
  /**
   * Left, top, width, height; the stretch a portrait walks along (shares
   * of the piece's width). The screen's long leaf slopes (svg units of
   * scenery/byobu.svg, 400 × 170): its edge runs from y 52 at the hinge
   * (x 94) to y 0 at x 394, and the cut is buried 9 units below it. The
   * table's cut sits 18% down, inside its solid top.
   */
  screen: {
    wide: [-0.046, 0.795, 0.35, 0.164],
    portrait: [-0.046, 0.795, 0.435, 0.118],
    walk: [0.26, 0.96],
  },
  table: {
    wide: [0.746, 0.748, 0.216, 0.08],
    portrait: [0.64, 0.748, 0.337, 0.072],
    walk: [0.105, 0.87],
    cut: 0.18,
  },
} as const;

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

/** A piece of indoor furniture, in scene pixels. */
export interface Piece {
  kind: "screen" | "table";
  left: number;
  top: number;
  width: number;
  height: number;
  /** Where portraits walk: from and to, in pixels. */
  from: number;
  to: number;
}

/** The furniture for this many half bodies: the screen, then the table. */
export function furniture(stage: Stage, halves: number): Piece[] {
  const shape = isPortrait(stage) ? "portrait" : "wide";
  return (["screen", "table"] as const)
    .slice(0, Math.min(2, halves))
    .map((kind) => {
      const [l, t, w, h] = ROOM[kind][shape];
      const [from, to] = ROOM[kind].walk;
      const left = l * stage.width;
      const width = w * stage.width;
      return {
        kind,
        left,
        top: t * stage.height,
        width,
        height: h * stage.height,
        from: left + width * from,
        to: left + width * to,
      };
    });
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
  const pieces = furniture(stage, count);
  const limit = halfLimit(stage);
  return Array.from({ length: count }, (_, i) => {
    const piece = pieces[i % 2]!;
    const sharing = Math.ceil((count - (i % 2)) / 2);
    const k = Math.floor(i / 2);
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
 * Where a portrait of this width, centred at x, is cut off: behind the
 * screen, just below the sloping edge of the long leaf at its left side;
 * behind the table, inside the top.
 */
export function cutAt(piece: Piece, x: number, width: number): number {
  if (piece.kind === "table") return piece.top + piece.height * ROOM.table.cut;
  const edge = (x - width / 2 - piece.left) / piece.width;
  const units = Math.min(52, Math.max(0, 52 - ((400 * edge - 94) * 52) / 300)) + 9;
  return piece.top + (piece.height * units) / 170;
}
