import { expect, test } from "@playwright/test";
import {
  addLines,
  inPools,
  insertCustom,
  isEmptyCustom,
  moveLine,
  newLineSpeakers,
  removeEmptyCustom,
  removeLines,
  resolveLine,
  sortLines,
  togglePools,
} from "../src/lines";
import { initialData, newCollection } from "../src/store";
import type { Character, Line } from "../src/types";

const katsura: Character = {
  id: "gintama:katsura" as never,
  origin: "builtin",
  name: "桂",
  aliases: [],
  color: "#123456",
  defaultModelId: "chibi",
  lineCount: 2,
  episodes: [1],
};
const original = (id: string, start: number, speakers: string[] = []): Line =>
  ({ id, episode: 1, start, end: start + 1, ja: id, zh: "", speakers, scene: "" }) as Line;
const originals = new Map([
  ["a", original("a", 10, ["gintama:katsura"])],
  ["b", original("b", 20)],
  ["c", original("c", 30, ["gintama:katsura"])],
]);
const setup = () => {
  const data = initialData([katsura]);
  const collection = newCollection("集");
  data.collections.push(collection);
  const pool = data.collections.find((c) => c.type === "pool")!;
  const lineOf = (id: string) => resolveLine(data, originals, id);
  return { data, collection, pool, lineOf };
};

test("a line resolves to a self-written line, an original or a placeholder", () => {
  const { data } = setup();
  data.userLines.push({
    id: "U_1",
    kind: "dialogue",
    speakerIds: ["gintama:katsura" as never],
    ja: "攘夷",
    zh: "",
    source: "custom",
  });
  expect(resolveLine(data, originals, "U_1")).toMatchObject({
    custom: true,
    ja: "攘夷",
    speakers: ["gintama:katsura"],
  });
  expect(resolveLine(data, originals, "a")).toBe(originals.get("a"));
  expect(resolveLine(data, originals, "gone")).toMatchObject({ missing: true });
});

test("adding, removing, moving and sorting change only the list order", () => {
  const { collection, lineOf } = setup();
  addLines(collection, ["c", "a"]);
  addLines(collection, ["a", "b"]);
  expect(collection.lines).toEqual(["c", "a", "b"]);
  expect(moveLine(collection, "b", "c")).toBe(true);
  expect(collection.lines).toEqual(["b", "c", "a"]);
  expect(moveLine(collection, "b", "a", true)).toBe(true);
  expect(collection.lines).toEqual(["c", "a", "b"]);
  expect(moveLine(collection, "missing", "a")).toBe(false);
  expect(sortLines(collection, lineOf)).toBe(true);
  expect(collection.lines).toEqual(["a", "b", "c"]);
  removeLines(collection, ["b"]);
  expect(collection.lines).toEqual(["a", "c"]);
});

test("a new line is said by the pool's owner, a group's members, or main", () => {
  const { data, collection, pool } = setup();
  expect(newLineSpeakers(data, pool)).toEqual(["gintama:katsura"]);
  data.settings.main = "gintama:takasugi" as never;
  expect(newLineSpeakers(data, collection)).toEqual(["gintama:takasugi"]);
  data.settings.main = null;
  expect(newLineSpeakers(data, collection)).toEqual([]);
  data.groups.push({
    id: "group_a" as never,
    memberIds: ["gintama:katsura", "gintama:takasugi"] as never,
    defaultModelId: "chibi",
  });
  expect(
    newLineSpeakers(data, { ...pool, owner: "group_a" as never }),
  ).toEqual(["gintama:katsura", "gintama:takasugi"]);
});

test("an empty self-written line is inserted in place and removed when left empty", () => {
  const { data, collection } = setup();
  addLines(collection, ["a", "b"]);
  const line = insertCustom(data, collection, "a");
  expect(collection.lines).toEqual(["a", line.id, "b"]);
  expect(isEmptyCustom(data, collection, line.id)).toBe(true);
  expect(isEmptyCustom(data, collection, "a")).toBe(false);
  expect(removeEmptyCustom(data, collection, line.id)).toBe(true);
  expect(collection.lines).toEqual(["a", "b"]);
  expect(data.userLines).toHaveLength(0);
  const kept = insertCustom(data, collection);
  kept.ja = "有字";
  expect(removeEmptyCustom(data, collection, kept.id)).toBe(false);
});

test("台下 adds lines to their speakers' lists and removes them when all are there", () => {
  const { data, pool, lineOf } = setup();
  expect(inPools(data, ["a", "b"], lineOf)).toBe(false);
  expect(togglePools(data, ["a", "b"], lineOf)).toEqual({
    removed: false,
    targets: 1,
  });
  expect(pool.lines).toEqual(["a"]);
  expect(inPools(data, ["a", "b"], lineOf)).toBe(true);
  expect(togglePools(data, ["a"], lineOf).removed).toBe(true);
  expect(pool.lines).toEqual([]);
});
