import { expect, test } from "@playwright/test";
import {
  copyLines,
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

test("moving and sorting change only the list order; sorting uses a copy's origin", () => {
  const { data, collection, lineOf } = setup();
  const original = data.collections.find((c) => c.type === "orig")!;
  const [c, a] = copyLines(data, original, collection, ["c", "a"], lineOf);
  const written = insertCustom(data, collection, c);
  expect(collection.lines).toEqual([c, written.id, a]);
  expect(moveLine(collection, a, c)).toBe(true);
  expect(collection.lines).toEqual([a, c, written.id]);
  expect(moveLine(collection, a, written.id, true)).toBe(true);
  expect(collection.lines).toEqual([c, written.id, a]);
  expect(moveLine(collection, "missing", a)).toBe(false);
  // The written line has no place in the original: it stays after c.
  expect(sortLines(collection, lineOf)).toBe(true);
  expect(collection.lines).toEqual([a, c, written.id]);
});

test("「＋台词集」 copies dialogue with its note and models; removing deletes the copy", () => {
  const { data, collection, lineOf } = setup();
  const original = data.collections.find((c) => c.type === "orig")!;
  original.notes.a = "原作备注";
  original.avatars = {
    defaults: {},
    lines: { a: { "gintama:katsura": { modelId: "m1", stateByModel: { m1: "s" } } } },
  };
  data.userLines.push({
    id: "U_note",
    kind: "annotation",
    speakerIds: [],
    ja: "（足音）",
    zh: "",
    source: "custom",
  });
  const [copy] = copyLines(data, original, collection, ["a", "U_note", "gone"], lineOf);
  expect(collection.lines).toEqual([copy]);
  expect(data.userLines.find((l) => l.id === copy)).toMatchObject({
    kind: "dialogue",
    speakerIds: ["gintama:katsura"],
    ja: "a",
    source: "anime",
    origin: { uuid: "a", episode: 1, start_ms: 10, end_ms: 11 },
    copiedFrom: "a",
  });
  expect(lineOf(copy)).toMatchObject({ custom: true, episode: 1, start: 10 });
  expect(collection.notes[copy]).toBe("原作备注");
  expect(collection.avatars!.lines[copy]).toEqual(original.avatars.lines.a);

  // A copy of a copy is independent of it.
  const other = newCollection("别处");
  data.collections.push(other);
  const [again] = copyLines(data, collection, other, [copy], lineOf);
  data.userLines.find((l) => l.id === again)!.ja = "改过";
  expect(lineOf(copy).ja).toBe("a");
  expect(data.userLines.find((l) => l.id === again)).toMatchObject({
    copiedFrom: copy,
    origin: { uuid: "a" },
  });

  removeLines(data, collection, [copy]);
  expect(collection.lines).toEqual([]);
  expect(collection.notes).toEqual({});
  expect(collection.avatars!.lines).toEqual({});
  expect(data.userLines.map((l) => l.id)).toEqual(["U_note", again]);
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
  collection.lines = ["a", "b"];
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

test("台下 copies lines into each speaker's list; 从台下移除 deletes the copies", () => {
  const takasugi = { ...katsura, id: "gintama:takasugi" as never, name: "高杉" };
  const data = initialData([katsura, takasugi]);
  const lines = new Map([
    ...originals,
    ["both", original("both", 40, ["gintama:katsura", "gintama:takasugi"])],
  ]);
  const lineOf = (id: string) => resolveLine(data, lines, id);
  const pool = (owner: string) =>
    data.collections.find((c) => c.type === "pool" && c.owner === owner)!;
  const copied = (owner: string) =>
    (pool(owner).lines ?? []).map(
      (id) => data.userLines.find((l) => l.id === id)!.copiedFrom,
    );
  data.collections[0].notes.a = "不带进台下";

  expect(inPools(data, ["a", "b"], lineOf)).toBe(false);
  // b has no speaker: skipped.
  expect(togglePools(data, ["a", "b"], lineOf)).toEqual({ removed: false, placed: 1 });
  expect(copied("gintama:katsura")).toEqual(["a"]);
  const [copy] = pool("gintama:katsura").lines!;
  expect(lineOf(copy)).toMatchObject({ custom: true, source: "anime", episode: 1 });
  expect(pool("gintama:katsura").notes).toEqual({});
  expect(inPools(data, ["a", "b"], lineOf)).toBe(true);

  // A line said by two characters goes to both lists, as two copies.
  togglePools(data, ["both"], lineOf);
  expect(copied("gintama:katsura")).toEqual(["a", "both"]);
  expect(copied("gintama:takasugi")).toEqual(["both"]);
  expect(pool("gintama:katsura").lines![1]).not.toBe(pool("gintama:takasugi").lines![0]);

  // Only when every line is in every list does 台下 remove: here c is missing.
  expect(togglePools(data, ["a", "c"], lineOf).removed).toBe(false);
  expect(copied("gintama:katsura")).toEqual(["a", "both", "c"]);
  expect(togglePools(data, ["a", "c"], lineOf).removed).toBe(true);
  expect(copied("gintama:katsura")).toEqual(["both"]);
  expect(data.userLines.map((l) => l.copiedFrom)).toEqual(["both", "both"]);
});
