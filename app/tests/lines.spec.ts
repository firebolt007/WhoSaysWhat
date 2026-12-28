import { expect, test } from "./fixtures";
import {
  copyLines,
  defaultSpeakers,
  nextSpeaker,
  setField,
  setKind,
  setSpeakers,
  speakerChoices,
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

test("a new line is said by the pool's owner, one of a group's members in turns, or main", () => {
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
  // A group's: its first member, then the one after whoever says the line above.
  const group = { ...pool, owner: "group_a" as never };
  expect(newLineSpeakers(data, group)).toEqual(["gintama:katsura"]);
  data.userLines.push({
    id: "U_k",
    kind: "dialogue",
    speakerIds: ["gintama:katsura" as never],
    ja: "",
    zh: "",
    source: "custom",
  });
  expect(newLineSpeakers(data, group, "U_k")).toEqual(["gintama:takasugi"]);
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

test("a new line is said by the other party to the previous dialogue line", () => {
  const k = "gintama:katsura", t = "gintama:takasugi", o = "gintama:okita";
  const say = (...speakers: string[]) => ({ speakers }) as unknown as Line;
  const note = { speakers: [], kind: "annotation" } as unknown as Line;
  const cast = [k, t, o] as never[];
  // No previous line, or the previous one is not main's: main.
  expect(defaultSpeakers([], cast)).toEqual([k]);
  expect(defaultSpeakers([say(t)], cast)).toEqual([k]);
  expect(defaultSpeakers([say()], cast)).toEqual([k]);
  // After main: the most recent other speaker, annotations skipped.
  expect(defaultSpeakers([say(o), say(t), say(k), note], cast)).toEqual([t]);
  // After main with no one else yet: the first other cast member.
  expect(defaultSpeakers([say("guest"), say(k)], cast)).toEqual([t]);
  expect(defaultSpeakers([say(k)], cast)).toEqual([t]);
  expect(defaultSpeakers([say(k)], [k] as never[])).toEqual([k]);
  expect(defaultSpeakers([say(k)], [])).toEqual([]);
});

test("editing writes a self-written line's text or a line's note", () => {
  const { data, collection } = setup();
  const line = insertCustom(data, collection);
  setField(data, collection, line.id, "ja", "攘夷");
  setField(data, collection, line.id, "zh", "攘夷志士");
  setField(data, collection, line.id, "note", "备注");
  expect(data.userLines[0]).toMatchObject({ ja: "攘夷", zh: "攘夷志士" });
  expect(collection.notes).toEqual({ [line.id]: "备注" });
  setField(data, collection, line.id, "note", "");
  expect(collection.notes).toEqual({});
  // An original line's text never changes; its note does.
  const original = data.collections.find((c) => c.type === "orig")!;
  setField(data, original, "a", "ja", "改");
  setField(data, original, "a", "note", "原作备注");
  expect(data.userLines).toHaveLength(1);
  expect(original.notes).toEqual({ a: "原作备注" });
});

test("the line toolbar sets kind and speaker; Tab cycles main, the cast, then 注记", () => {
  const { data, collection } = setup();
  const k = "gintama:katsura" as never, t = "gintama:takasugi" as never;
  const line = insertCustom(data, collection, undefined, [k]);
  setKind(data, line.id, "annotation", [k]);
  expect(data.userLines[0]).toMatchObject({ kind: "annotation", speakerIds: [] });
  setSpeakers(data, line.id, [t]);
  expect(data.userLines[0].speakerIds).toEqual([]);
  setKind(data, line.id, "dialogue", [t]);
  setSpeakers(data, line.id, []);
  expect(data.userLines[0]).toMatchObject({ kind: "dialogue", speakerIds: [] });

  const cast = [k, t];
  const say = (speakerIds: never[]) => ({ kind: "dialogue" as const, speakerIds });
  expect(nextSpeaker(say([]), cast)).toEqual(say([k]));
  expect(nextSpeaker(say([k]), cast)).toEqual(say([t]));
  expect(nextSpeaker(say([t]), cast)).toEqual({ kind: "annotation", speakerIds: [] });
  expect(nextSpeaker({ kind: "annotation", speakerIds: [] }, cast)).toEqual(say([k]));

  const people = ["a", "b", "c", "d"].map((id) => ({ id: id as never }));
  expect(speakerChoices(people, ["c", "a"] as never[]).map((c) => c.id)).toEqual([
    "c",
    "a",
  ]);
});
