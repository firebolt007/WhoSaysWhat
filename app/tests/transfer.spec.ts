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

test("a shared collection carries its lines and their speakers, but no notes", () => {
  const { data, collection } = source();
  collection.notes.U_1 = "私人备注";
  const file = exportCollection(data, collection);
  expect(file.collections.map((c) => c.type)).toEqual(["orig", "user"]);
  expect(file.collections.map((c) => c.notes)).toEqual([{}, {}]);
  expect(file.userLines.map((l) => l.id)).toEqual(["U_1"]);
  expect(file.userCharacters.map((c) => c.id)).toEqual(["ch_a"]);
  expect(file.locations).toEqual({ a: 1 });
  expect(() => validateData(structuredClone(file))).not.toThrow();
  // Local data keeps its notes.
  expect(collection.notes.U_1).toBe("私人备注");
  expect(data.collections[0].notes.a).toBe("原作备注");
});

test("a share link payload round-trips, Chinese text included", () => {
  const { data, collection } = source();
  const file = exportCollection(data, collection);
  const encoded = encodeShare(file);
  expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
  expect(decodeShare(encoded)).toEqual(JSON.parse(JSON.stringify(file)));
});

test("import gives each self-written line a fresh ID and merges lists by owner without doubling", () => {
  const { data, collection } = source();
  collection.notes.U_1 = "收藏备注";
  const pool = data.collections.find((c) => c.type === "pool")!;
  data.userLines.push(custom("U_p", "台下", "gintama:katsura"));
  pool.lines = ["U_p"];
  const target = structuredClone(data);
  // A full backup of the same data, with one new off-stage line.
  const file = structuredClone(data);
  file.userLines.push(custom("U_q", "新的台下", "gintama:katsura"));
  file.collections.find((c) => c.type === "pool")!.lines!.push("U_q");
  file.collections.push({
    ...structuredClone(pool),
    id: "c_gone",
    owner: "gintama:gone" as never,
  });

  const opened = mergeImport(target, file, [katsura]);

  const copy = target.collections.find((c) => c.id === opened)!;
  expect(copy.name).toBe("攘夷集（导入）");
  expect(copy.id).not.toBe(collection.id);
  const [original, fresh] = copy.lines!;
  expect(original).toBe("a");
  expect(fresh).toMatch(/^U_/);
  expect(fresh).not.toBe("U_1");
  expect(target.userLines.find((l) => l.id === fresh)?.ja).toBe("假发");
  expect(copy.notes).toEqual({ [fresh]: "收藏备注" });
  // The existing collection still owns its line.
  expect(target.collections.find((c) => c.id === collection.id)!.lines).toEqual([
    "a",
    "U_1",
  ]);
  // The off-stage list merges by owner: the line it has is not added twice.
  const merged = target.collections.find(
    (c) => c.type === "pool" && c.owner === "gintama:katsura",
  )!;
  expect(merged.lines!.map((id) => target.userLines.find((l) => l.id === id)!.ja)).toEqual([
    "台下",
    "新的台下",
  ]);
  expect(merged.lines![1]).not.toBe("U_q");
  expect(target.collections.some((c) => c.owner === "gintama:gone")).toBe(false);
  // Lines no imported collection lists are not imported.
  expect(target.userLines.filter((l) => l.ja === "别的")).toHaveLength(1);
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
