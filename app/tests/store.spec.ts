import { expect, test } from "./fixtures";
import {
  ensurePools,
  initialData,
  noteFor,
  sortedWithCustomAnchors,
  validateData,
} from "../src/store";

test("the first visit has an empty cast and selects the original", () => {
  const data = initialData([
    {
      id: "gintama:katsura" as never,
      origin: "builtin" as const,
      name: "桂",
      aliases: [],
      color: "#123456",
      defaultModelId: "chibi",
      lineCount: 1,
      episodes: [1],
    },
  ]);
  expect(data.settings).toEqual({
    main: null,
    cast: [],
    collectionId: "orig",
  });
});
test("backstage languages are optional but must enable at least one language", () => {
  const data = initialData([]);
  expect(validateData(data).settings.backstageLanguages).toBeUndefined();
  data.settings.backstageLanguages = { ja: false, zh: true };
  expect(validateData(data).settings.backstageLanguages).toEqual({ ja: false, zh: true });
  data.settings.backstageLanguages.zh = false;
  expect(() => validateData(data)).toThrow("后台语言设置无效");
});
test("notes inherit from the original only when a collection has none", () => {
  const data = initialData([
    {
      id: "gintama:katsura",
      origin: "builtin" as const,
      name: "桂",
      aliases: [],
      color: "#123456",
      defaultModelId: "chibi",
      lineCount: 1,
      episodes: [1],
    },
  ]);
  const original = data.collections[0],
    pool = data.collections[1];
  original.notes.line = "original";
  expect(noteFor(data, pool, "line")).toBe("original");
  pool.notes.line = "";
  expect(noteFor(data, pool, "line")).toBe("");
});
test("sorting keeps lines without a timestamp after the line before them", () => {
  const order = (id: string) =>
    ({ a: 1, b: 2, U_copyOfA: 1 })[id as "a"] as number | undefined;
  expect(
    sortedWithCustomAnchors(["U_first", "b", "U_b", "U_copyOfA", "U_a"], order),
  ).toEqual(["U_first", "U_copyOfA", "U_a", "b", "U_b"]);
});
test("import validation rejects duplicate IDs and prototype keys", () => {
  const duplicate = initialData([]);
  duplicate.collections.push(duplicate.collections[0]);
  expect(() => validateData(duplicate)).toThrow();
  const unsafe = JSON.parse('{"version":2,"__proto__":{}}');
  expect(() => validateData(unsafe)).toThrow();
  expect(validateData(initialData([])).version).toBe(2);
});

test("self-written lines need a kind, speaker IDs and a known source", () => {
  const valid = initialData([]);
  valid.userLines.push({
    id: "U_a",
    kind: "dialogue",
    speakerIds: ["gintama:katsura", "gintama:takasugi"],
    ja: "",
    zh: "",
    source: "custom",
    copiedFrom: "U_b",
  });
  expect(() => validateData(valid)).not.toThrow();
  const bad = (change: Record<string, unknown>) => {
    const data = structuredClone(valid);
    Object.assign(data.userLines[0], change);
    return () => validateData(data);
  };
  expect(bad({ kind: "note" })).toThrow("自写台词格式无效");
  expect(bad({ speakerIds: "gintama:katsura" })).toThrow("自写台词格式无效");
  expect(bad({ kind: "annotation" })).toThrow("自写台词格式无效");
  expect(bad({ source: "original" })).toThrow("自写台词格式无效");
  expect(bad({ copiedFrom: 1 })).toThrow("自写台词格式无效");
  expect(bad({ kind: "annotation", speakerIds: [] })).not.toThrow();
});

test("each character keeps exactly one off-stage list, found by owner", () => {
  const katsura = {
    id: "gintama:katsura",
    origin: "builtin" as const,
    name: "桂",
    aliases: [],
    color: "#123456",
    defaultModelId: "chibi",
    lineCount: 1,
    episodes: [1],
  };
  const takasugi = { ...katsura, id: "gintama:takasugi", name: "高杉" };
  const data = initialData([katsura]);
  const pool = data.collections.find((c) => c.type === "pool")!;
  expect(pool.owner).toBe("gintama:katsura");
  expect(pool.id).toMatch(/^c_/);
  pool.lines = ["a"];
  data.collections.push(
    { ...structuredClone(pool), id: "c_dup", lines: ["a", "b"] },
    { ...structuredClone(pool), id: "c_gone", owner: "gone" },
  );
  ensurePools(data, [katsura, takasugi]);
  const pools = data.collections.filter((c) => c.type === "pool");
  expect(pools.map((c) => c.owner)).toEqual([
    "gintama:katsura",
    "gintama:takasugi",
  ]);
  expect(pools[0]).toMatchObject({ id: pool.id, lines: ["a", "b"] });
});

test("a group's pool is kept while the group exists", () => {
  const katsura = {
    id: "gintama:katsura",
    origin: "builtin" as const,
    name: "桂",
    aliases: [],
    color: "#123456",
    defaultModelId: "chibi",
    lineCount: 1,
    episodes: [1],
  };
  const data = initialData([katsura]);
  const pool = data.collections.find((c) => c.type === "pool")!;
  data.groups.push({
    id: "group_a",
    memberIds: ["gintama:katsura", "gintama:takasugi"],
    defaultModelId: "chibi",
  } as never);
  data.collections.push(
    { ...structuredClone(pool), id: "c_group", owner: "group_a" as never },
    { ...structuredClone(pool), id: "c_old", owner: "group_gone" as never },
  );
  ensurePools(data, [katsura]);
  expect(
    data.collections.filter((c) => c.type === "pool").map((c) => c.id),
  ).toEqual([pool.id, "c_group"]);
});

test("character data needs well-formed user characters, overrides and groups", () => {
  const valid = initialData([]);
  valid.userCharacters.push({
    id: "ch_a",
    origin: "user",
    name: "阿星",
    aliases: [],
    color: "#123456",
    defaultModelId: "chibi",
    chibi: { base: "stick" },
    createdAt: "2026-12-20T00:00:00Z",
    updatedAt: "2026-12-20T00:00:00Z",
  });
  valid.builtinOverrides.push({ id: "gintama:katsura", color: "#000000" });
  valid.hiddenBuiltins.push("gintama:okita");
  valid.groups.push({
    id: "group_a",
    memberIds: ["gintama:katsura", "ch_a"],
    defaultModelId: "chibi",
  });
  expect(() => validateData(structuredClone(valid))).not.toThrow();
  const bad = (change: (data: typeof valid) => void) => {
    const data = structuredClone(valid);
    change(data);
    return () => validateData(data);
  };
  expect(bad((d) => (d.userCharacters[0].id = "gintama:x"))).toThrow("角色数据格式无效");
  expect(bad((d) => (d.userCharacters[0].name = " "))).toThrow("角色数据格式无效");
  expect(bad((d) => d.userCharacters.push(d.userCharacters[0]))).toThrow("角色数据格式无效");
  expect(bad((d) => (d.builtinOverrides[0].color = 1 as unknown as string))).toThrow("角色数据格式无效");
  expect(bad((d) => (d.groups[0].memberIds = ["ch_a"]))).toThrow("角色数据格式无效");
  expect(bad((d) => (d.groups[0].memberIds = ["ch_a", "ch_a"]))).toThrow("角色数据格式无效");
  expect(bad((d) => (d.groups[0].memberIds = ["a", "b", "c", "d"]))).toThrow("角色数据格式无效");
});

test("legacy casts keep chosen members and undismissed collection speakers", () => {
  const data = initialData([]);
  const old = {
    ...data,
    settings: { main: "a", others: ["b"], castDismissed: ["d"], collectionId: "old" },
    collections: [...data.collections, { ...data.collections[0], type: "user", id: "old", lines: ["line"] }],
  };
  const migrated = validateData(old, new Map([["line", ["b", "c", "d"]]]));
  expect(migrated.settings).toEqual({ main: "a", cast: ["a", "b", "c"], collectionId: "old" });
});
