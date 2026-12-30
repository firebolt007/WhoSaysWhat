import { expect, test } from "./fixtures";
import { focusOpenings } from "../src/figures/focus-notes";
import {
  BEHAVIOUR,
  areas,
  canWalkBetween,
  walkArea,
  canMeet,
  focusFloor,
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

test("the route to a table place keeps its detour around the legs", () => {
  const area = walkArea(floor, furniture(wide), 32);
  const from = body({ x: left.x, elapsed: 990 });
  const ctx = { area, random: sequence(TABLE, 0, 0.5) };
  expect(canWalkBetween(area, from, left)).toBe(false);
  let current = tick(from, 20, ctx);
  expect(current.waypoints?.length).toBeGreaterThan(0);
  for (let i = 0; i < 500 && current.activity === "walk"; i++) {
    expect(canWalkBetween(area, current, current.to!)).toBe(true);
    current = tick(current, 50, ctx);
  }
  expect(current).toMatchObject({ activity: "table", x: left.x, y: left.y });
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

test("half bodies use the table places within their own stretch of its line", () => {
  const [table] = halfSlots(wide, 1);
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
  const pair = halfSlots(wide, 2);
  expect(pair.map((slot) => placesOnLine(all, slot).map((place) => place.id))).toEqual([["table-left"], ["table-right"]]);
  // At its place it stays on its line.
  const line = { left: table.area.left, right: table.area.right, top: table.area.top, bottom: table.area.bottom };
  let figure = body({ x: table.area.left, y: table.area.top, elapsed: 990 });
  figure = tick(figure, 20, { area: line, places: reachable, random: sequence(TABLE, 0, 0.5) });
  const spot = reachable[0]!;
  expect(figure).toMatchObject({ activity: "walk", to: { x: spot.x, y: table.area.top }, place: { id: "table-left" } });
  for (let i = 0; i < 2000 && figure.activity === "walk"; i++) figure = tick(figure, 50, { area: line, places: reachable });
  expect(figure).toMatchObject({ activity: "table", x: spot.x, y: table.area.top });
});

test("reading reserves the corner during travel, survives long frames and releases on completion", () => {
  for (const stage of [wide, portrait]) {
    const pieces = furniture(stage);
    const area = walkArea(areas(stage).floor, pieces, 22);
    const corner = focusFloor(stage, area, "bookreading");
    const ctx = { area, places: [...places(stage), corner] };
    expect(corner.x).toBeGreaterThan(pieces[0]!.reserve!.right);
    expect(canWalkBetween(area, corner, corner)).toBe(true);
    const start = body({ x: area.right, y: area.bottom });
    const opening = update({ body: start, voice: silent() }, {
      type: "focusStart", sessionId: "a", activity: "bookreading", opening: focusOpenings.bookreading,
    }, context(ctx));
    expect(opening.body).toMatchObject({ activity: "idle", x: start.x, y: start.y, place: { id: corner.id } });
    expect(opening.voice.speaking).toBeGreaterThan(0);
    const waiting = update(opening, { type: "tick", dt: opening.voice.speaking - 1 }, context(ctx));
    expect(waiting.body).toMatchObject({ activity: "idle", x: start.x, y: start.y, place: { id: corner.id } });
    const departing = update(waiting, { type: "tick", dt: 1, holdSpeech: true }, context(ctx));
    expect(departing.effects).toEqual(["hush"]);
    let reader = departing.body;
    expect(reader).toMatchObject({ activity: "walk", place: { id: corner.id } });
    expect(canMeet(reader, silent())).toBe(false);
    expect(send(reader, { type: "grab" }, ctx)).toEqual(reader);
    expect(send(reader, { type: "focusInterrupt", sessionId: "a" }, ctx)).toMatchObject({
      activity: "idle", place: undefined, focus: undefined, to: undefined,
    });
    reader = tick(reader, 100000, ctx);
    expect(reader).toMatchObject({ activity: "bookreading", x: corner.x, y: corner.y });
    reader = tick(reader, 1500000, { ...ctx, held: true });
    expect(reader.activity).toBe("bookreading");
    expect(send(reader, { type: "focusEnd", sessionId: "old" }, ctx)).toEqual(reader);
    const leaving = send(reader, { type: "focusEnd", sessionId: "a" }, ctx);
    expect(leaving.pending?.type).toBe("focusEnd");
    expect(tick(leaving, 500, ctx)).toMatchObject({ activity: "idle", place: undefined, focus: undefined });
  }
});

test("sword practice crosses the rail, follows the veranda on rotation and releases indoors", () => {
  function training(stage: typeof wide) {
    const area = walkArea(areas(stage).floor, furniture(stage), 22);
    const spot = focusFloor(stage, area, "swordtraining");
    expect(spot.y).toBeLessThan(area.top);
    expect(spot.x).toBe(stage.width / 2);
    expect(focusFloor(stage, area, "musicplaying").y).toBeGreaterThan(area.top);
    return { area, places: [spot] };
  }
  const landscape = training(wide);
  const phone = training(portrait);
  const start = { type: "focusStart", sessionId: "practice", activity: "swordtraining", opening: focusOpenings.swordtraining } as const;
  const opening = update({ body: body(), voice: silent() }, start, context(landscape));
  const walking = update(opening, { type: "tick", dt: opening.voice.speaking }, context(landscape)).body;
  expect(walking.activity).toBe("walk");
  const outside = tick(walking, 60000, landscape);
  expect(outside).toMatchObject({ activity: "swordtraining", y: landscape.places[0].y });
  const rotated = send(outside, { type: "resize" }, phone);
  expect(rotated).toMatchObject({ activity: "swordtraining", x: portrait.width / 2, y: phone.places[0].y });
  const released = send(rotated, { type: "focusInterrupt", sessionId: "practice" }, phone);
  expect(released).toMatchObject({ activity: "idle", y: phone.area.top, focus: undefined });
  const reduced = context({ ...landscape, still: true });
  const waiting = update({ body: body(), voice: silent() }, start, reduced);
  expect(waiting.body.y).toBe(body().y);
  const still = update(waiting, { type: "tick", dt: waiting.voice.speaking }, reduced).body;
  expect(still.y).toBe(outside.y);
  expect(send(still, { type: "focusEnd", sessionId: "practice" }, landscape).y).toBe(landscape.area.top);
});

test("writing claims a free table seat, tracks resize and releases immediately on interruption", () => {
  const start = { type: "focusStart", sessionId: "b", activity: "letterwriting", opening: focusOpenings.letterwriting } as const;
  const still = { still: true, places: [right] };
  expect(send(body(), start, { places: [] }).focus).toBeUndefined();
  const opening = update({ body: body(), voice: silent() }, start, context(still));
  const resizedOpening = update(opening, { type: "resize" }, context(still));
  expect(resizedOpening.body).toMatchObject({ activity: "idle", x: body().x, place: { id: right.id } });
  for (const event of [
    { type: "focusInterrupt", sessionId: "b" }, { type: "focusEnd", sessionId: "b" }, { type: "resize" },
  ] as const) {
    const stopped = update(resizedOpening, event, context({ ...still, places: [] }));
    expect(stopped.voice).toEqual(silent());
    expect(stopped.effects).toEqual(["hush"]);
    expect(stopped.body).toMatchObject({ activity: "idle", place: undefined, focus: undefined });
  }
  const writing = update(resizedOpening, { type: "tick", dt: opening.voice.speaking }, context(still)).body;
  expect(writing).toMatchObject({ activity: "letterwriting", place: { id: right.id } });
  expect(placesFor(all, [writing.place!.id])).toEqual([left]);
  const resized = send(writing, { type: "resize" }, { still: true, places: [{ ...right, x: right.x - 25 }] });
  expect(resized.x).toBe(right.x - 25);
  expect(send(resized, { type: "focusInterrupt", sessionId: "b" }, still)).toMatchObject({
    activity: "idle", place: undefined, focus: undefined,
  });
});
