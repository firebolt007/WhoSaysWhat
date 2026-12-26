import { expect, test } from "./fixtures";
import {
  BEHAVIOUR,
  areas,
  canMeet,
  furniture,
  halfSlots,
  places,
  placesFor,
  placesOnLine,
  silent,
  update,
  type Context,
  type FigureEvent,
  type FigureState,
  type Place,
} from "../src/figures";

// Places (figures/room.ts, guide step 10; BACKSTAGE_BEHAVIOUR.md §2.6, §6
// item 8): the table's long side, two places, one figure each, facing the
// viewer; a figure goes there for its own activity, `table`.

const wide = { width: 1440, height: 840 };
const portrait = { width: 390, height: 844 };
const { floor } = areas(wide);
const all = places(wide);
const [left, right] = all as [Place, Place];

/** Values in turn, then the last one again. */
const sequence = (...values: number[]) => {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)]!;
};
const context = (over: Partial<Context> = {}): Context => ({
  area: floor,
  random: sequence(0.5),
  still: false,
  places: all,
  ...over,
});
const body = (over: Partial<FigureState> = {}): FigureState => ({
  x: 400,
  y: floor.bottom,
  facing: 1,
  activity: "idle",
  elapsed: 0,
  length: 1000,
  awake: 0,
  ...over,
});
const tick = (state: FigureState, dt: number, over: Partial<Context> = {}) =>
  update({ body: state, voice: silent() }, { type: "tick", dt }, context(over)).body;
const send = (state: FigureState, event: FigureEvent, over: Partial<Context> = {}) =>
  update({ body: state, voice: silent() }, event, context(over)).body;
/** Idle's next, awake under 90 s and no bowl: walk 55, sit 22, idle 12, table 8, spring 3; 0.93 lands on table. */
const TABLE = 0.93;

test("the table offers two places on its long side, behind its foot line, facing the viewer, one figure each", () => {
  for (const stage of [wide, portrait]) {
    const table = furniture(stage).find((piece) => piece.kind === "table")!;
    const found = places(stage);
    expect(found.map((place) => place.id)).toEqual(["table-left", "table-right"]);
    for (const place of found) {
      expect(place).toMatchObject({ kind: "table", view: "front", capacity: 1, for: ["character"] });
      expect(place.x).toBeGreaterThan(table.left);
      expect(place.x).toBeLessThan(table.left + table.width);
      // Behind the foot line, so the table is drawn over the legs.
      expect(place.y).toBeGreaterThan(table.top);
      expect(place.y).toBeLessThan(table.foot);
    }
    expect(found[0]!.x).toBeLessThan(found[1]!.x);
  }
});

test("a place someone holds is offered to nobody else, but still to its holder", () => {
  expect(placesFor(all, [undefined, "table-left"]).map((place) => place.id)).toEqual(["table-right"]);
  expect(placesFor(all, ["table-left", "table-right"])).toEqual([]);
  expect(placesFor(all, ["table-left"], "table-left").map((place) => place.id)).toEqual(["table-left", "table-right"]);
});

test("a figure walks to a free table place, holds it, and spends the table activity there", () => {
  // Idle ends: table is chosen (0.93), the left place (0), then the face's roll.
  let figure = tick(body({ elapsed: 990 }), 20, { random: sequence(TABLE, 0, 0.5) });
  expect(figure).toMatchObject({ activity: "walk", to: { x: left.x, y: left.y }, place: { id: "table-left", activity: "table" } });
  // Walking there: never bumps on the way.
  expect(canMeet(figure, silent())).toBe(false);
  for (let i = 0; i < 2000 && figure.activity === "walk"; i++) figure = tick(figure, 50);
  expect(figure).toMatchObject({ activity: "table", x: left.x, y: left.y, place: { id: "table-left" } });
  const [low, high] = BEHAVIOUR.character.table!.lasts!;
  expect(figure.length).toBeGreaterThanOrEqual(low);
  expect(figure.length).toBeLessThanOrEqual(high);
  // When it ends, the place is free again.
  figure = tick({ ...figure, elapsed: figure.length - 10 }, 20);
  expect(figure.activity).not.toBe("table");
  expect(figure.place).toBeUndefined();
});

test("no free place: the table activity is never chosen", () => {
  for (let i = 0; i < 200; i++) {
    const next = tick(body({ elapsed: 990 }), 20, { random: sequence(i / 200, 0, 0.5), places: [] });
    expect(next.activity).not.toBe("table");
    expect(next.place).toBeUndefined();
  }
});

test("a place is let go when anything else starts; its place gone ends the activity; at its place it follows the spot", () => {
  const sitting = body({ activity: "table", x: left.x, y: left.y, length: 20000, elapsed: 3000, place: { id: "table-left", activity: "table" } });
  // Carried away: let go.
  expect(send(sitting, { type: "grab" })).toMatchObject({ activity: "carried", place: undefined });
  // Called to the card: let go (it gets up first).
  const pinned = send(sitting, { type: "pin", spot: { x: 900, y: floor.bottom } });
  expect(pinned.pending ?? pinned).toBeDefined();
  let called = pinned;
  for (let i = 0; i < 20 && called.activity === "table"; i++) called = tick(called, 50);
  expect(called.place).toBeUndefined();
  // Its place gone (another composition): the activity ends.
  const gone = tick(sitting, 16, { places: [right] });
  expect(gone.activity).not.toBe("table");
  expect(gone.place).toBeUndefined();
  // Its place moved (a resize): it follows.
  const moved = tick(sitting, 16, { places: [{ ...left, x: left.x + 30, y: left.y - 10 }, right] });
  expect(moved).toMatchObject({ activity: "table", x: left.x + 30, y: left.y - 10 });
  // On its way, its place taken away: it walks on without it.
  const walking = body({ activity: "walk", length: 0, to: { x: left.x, y: left.y }, place: { id: "table-left", activity: "table" } });
  expect(tick(walking, 16, { places: [right] }).place).toBeUndefined();
});

test("a half body behind the table may use its places along its line, at the line's height; behind the screen, none", () => {
  // Two half bodies: the first behind the screen, the second behind the table.
  const [screen, table] = halfSlots(wide, 2) as [ReturnType<typeof halfSlots>[number], ReturnType<typeof halfSlots>[number]];
  expect(screen.piece.kind).toBe("screen");
  expect(placesOnLine(all, screen)).toEqual([]);
  expect(table.piece.kind).toBe("table");
  const reachable = placesOnLine(all, table);
  expect(reachable.map((place) => place.id)).toEqual(["table-left", "table-right"]);
  for (const place of reachable) {
    // It only slides: the place comes onto its line, as near as it allows.
    expect(place.y).toBe(table.area.top);
    expect(place.x).toBeGreaterThanOrEqual(table.area.left);
    expect(place.x).toBeLessThanOrEqual(table.area.right);
  }
  expect(reachable[0]!.x).toBeLessThan(reachable[1]!.x + 0.001);
  expect(Math.abs(reachable[0]!.x - left.x)).toBeLessThan(table.width / 2);
  // Four half bodies: two share the table, each reaching the place in its own stretch.
  const four = halfSlots(wide, 4).filter((slot) => slot.piece.kind === "table");
  expect(four.map((slot) => placesOnLine(all, slot).map((place) => place.id))).toEqual([["table-left"], ["table-right"]]);
  // At its place it stays on its line.
  const line = { left: table.area.left, right: table.area.right, top: table.area.top, bottom: table.area.bottom };
  let figure = body({ x: table.area.left, y: table.area.top, elapsed: 990 });
  figure = tick(figure, 20, { area: line, places: reachable, random: sequence(TABLE, 0, 0.5) });
  const spot = reachable[0]!;
  expect(figure).toMatchObject({ activity: "walk", to: { x: spot.x, y: table.area.top }, place: { id: "table-left" } });
  for (let i = 0; i < 2000 && figure.activity === "walk"; i++) figure = tick(figure, 50, { area: line, places: reachable });
  expect(figure).toMatchObject({ activity: "table", x: spot.x, y: table.area.top });
});
