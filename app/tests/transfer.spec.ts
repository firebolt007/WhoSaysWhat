import { expect, test } from "@playwright/test";
import { initialData, newCollection, validateData } from "../src/store";
import {
  decodeShare,
  encodeShare,
  exportCollection,
  mergeImport,
} from "../src/transfer";
import type { Character, CustomLine, UserCharacter } from "../src/types";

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
const user: UserCharacter = {
  id: "ch_a" as never,
  origin: "user",
  name: "阿星",
  aliases: [],
  color: "#00ff00",
  defaultModelId: "chibi",
  createdAt: "2026-12-20T00:00:00Z",
  updatedAt: "2026-12-20T00:00:00Z",
};
const custom = (id: string, ja: string, speaker = "ch_a"): CustomLine => ({
  id,
  kind: "dialogue",
  speakerIds: [speaker as never],
  ja,
  zh: "",
  source: "custom",
});

const source = () => {
  const data = initialData([katsura]);
  data.userCharacters.push(user);
  const collection = newCollection("攘夷集");
  collection.lines = ["a", "U_1"];
  data.collections.push(collection);
  data.userLines.push(custom("U_1", "假发"), custom("U_2", "别的"));
  const original = data.collections.find((c) => c.type === "orig")!;
  original.notes = { a: "原作备注", z: "无关" };
  data.locations = { a: 1, z: 2 };
  return { data, collection };
};

test("a collection exports with its lines, their speakers and the original's notes", () => {
  const { data, collection } = source();
  const file = exportCollection(data, collection);
  expect(file.collections.map((c) => c.type)).toEqual(["orig", "user"]);
  expect(file.collections[0].notes).toEqual({ a: "原作备注" });
  expect(file.userLines.map((l) => l.id)).toEqual(["U_1"]);
  expect(file.userCharacters.map((c) => c.id)).toEqual(["ch_a"]);
  expect(file.locations).toEqual({ a: 1 });
  expect(() => validateData(structuredClone(file))).not.toThrow();
});

test("a share link payload round-trips, Chinese text included", () => {
  const { data, collection } = source();
  const file = exportCollection(data, collection);
  const encoded = encodeShare(file);
  expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
  expect(decodeShare(encoded)).toEqual(JSON.parse(JSON.stringify(file)));
});

test("import copies a same-ID collection, renames clashing lines and merges by owner", () => {
  const { data, collection } = source();
  const file = structuredClone(exportCollection(data, collection));
  file.userLines[0].ja = "不是假发，是桂"; // same ID, different text
  const target = initialData([katsura]);
  target.userLines.push(custom("U_1", "假发"));
  target.collections.push(structuredClone(collection));
  const pool = target.collections.find((c) => c.type === "pool")!;
  pool.lines = ["x"];
  file.collections.push(
    { ...structuredClone(pool), id: "c_other", lines: ["y"] },
    { ...structuredClone(pool), id: "c_gone", owner: "gintama:gone" as never },
  );

  const opened = mergeImport(target, file, [katsura]);

  const copy = target.collections.find((c) => c.id === opened)!;
  expect(copy.name).toBe("攘夷集（导入）");
  expect(copy.id).not.toBe(collection.id);
  const renamed = copy.lines![1];
  expect(renamed).toMatch(/^U_/);
  expect(renamed).not.toBe("U_1");
  expect(target.userLines.find((l) => l.id === renamed)?.ja).toBe("不是假发，是桂");
  expect(target.userCharacters.map((c) => c.id)).toEqual(["ch_a"]);
  const pools = target.collections.filter((c) => c.type === "pool");
  expect(pools.map((c) => c.owner)).toEqual(["gintama:katsura", "ch_a"]);
  expect(pools[0].lines).toEqual(["x", "y"]);
  expect(target.collections.find((c) => c.type === "orig")!.notes).toEqual({
    a: "原作备注",
  });
});

test("import never changes a user character that exists", () => {
  const { data, collection } = source();
  const file = structuredClone(exportCollection(data, collection));
  file.userCharacters[0].name = "改名";
  const target = initialData([katsura]);
  target.userCharacters.push(structuredClone(user));
  mergeImport(target, file, [katsura]);
  expect(target.userCharacters).toEqual([user]);
});
