import { expect, test } from "./fixtures";
import { createGroup, deleteGroup, groupName, groupOf } from "../src/groups";
import { insertCustom } from "../src/lines";
import { ensurePools, initialData, validateData } from "../src/store";
import type { Character, CharacterId } from "../src/types";

// Groups (groups.ts; BACKSTAGE_IMPLEMENTATION step 10c): two characters made
// a group with the heart after a bump, saved with their own off-stage list
// and named by their members' names joined with "x".

const character = (id: string, name: string): Character => ({
  id: id as CharacterId,
  origin: "builtin",
  name,
  aliases: [],
  color: "#111111",
  defaultModelId: "chibi",
  lineCount: 0,
  episodes: [],
});
const katsura = character("gintama:katsura", "桂");
const takasugi = character("gintama:takasugi", "高杉");
const okita = character("gintama:okita", "冲田");
const builtins = [katsura, takasugi, okita];
/** The roster's order, and a name lookup. */
const order = builtins.map((c) => c.id as string);
const name = (id: string) => builtins.find((c) => c.id === id)?.name;
const poolOf = (data: ReturnType<typeof initialData>, owner: string) =>
  data.collections.filter((c) => c.type === "pool" && c.owner === owner);

test("a group: a fresh ID, its two members in the roster's order, the chibi, its own empty list; it saves", () => {
  const data = initialData(builtins);
  // Made from 高杉's bump into 桂: still 桂 first, as the roster lists them.
  const group = createGroup(data, [takasugi.id, katsura.id], order, name);
  expect(group.id).toMatch(/^group_/);
  expect(group.memberIds).toEqual([katsura.id, takasugi.id]);
  expect(group.defaultModelId).toBe("chibi");
  expect(data.groups).toEqual([group]);
  const [pool, ...more] = poolOf(data, group.id);
  expect(more).toEqual([]);
  expect(pool).toMatchObject({ type: "pool", owner: group.id, name: "桂x高杉的台下台词", lines: [] });
  // Valid saved data, the group's list kept as it is.
  const saved = validateData(JSON.parse(JSON.stringify(data)));
  expect(saved.groups).toEqual([group]);
  ensurePools(saved, builtins);
  expect(poolOf(saved, group.id)).toHaveLength(1);
});

test("one group per pair: found in either order, made again it comes back unchanged", () => {
  const data = initialData(builtins);
  const group = createGroup(data, [katsura.id, takasugi.id], order, name);
  expect(groupOf(data.groups, katsura.id, takasugi.id)).toBe(group);
  expect(groupOf(data.groups, takasugi.id, katsura.id)).toBe(group);
  expect(groupOf(data.groups, katsura.id, okita.id)).toBeUndefined();
  expect(groupOf(data.groups, katsura.id, katsura.id)).toBeUndefined();
  expect(createGroup(data, [takasugi.id, katsura.id], order, name)).toBe(group);
  expect(data.groups).toHaveLength(1);
  expect(poolOf(data, group.id)).toHaveLength(1);
  // Another pair with one of them is another group.
  const other = createGroup(data, [okita.id, katsura.id], order, name);
  expect(other).not.toBe(group);
  expect(groupName(other, name)).toBe("桂x冲田");
  expect(() => createGroup(data, [katsura.id, katsura.id], order, name)).toThrow();
});

test("a group's name follows its members' names; an unknown member shows as ？", () => {
  const data = initialData(builtins);
  const group = createGroup(data, [katsura.id, takasugi.id], order, name);
  expect(groupName(group, name)).toBe("桂x高杉");
  expect(groupName(group, (id) => (id === katsura.id ? "ヅラ" : name(id)))).toBe("ヅラx高杉");
  expect(groupName(group, (id) => (id === takasugi.id ? undefined : name(id)))).toBe("桂x？");
});

test("deleting a group: it, its list and its lines go; its members and their own lines stay", () => {
  const data = initialData(builtins);
  const group = createGroup(data, [katsura.id, takasugi.id], order, name);
  const [pool] = poolOf(data, group.id);
  const together = insertCustom(data, pool!, undefined, [katsura.id, takasugi.id]);
  const [own] = poolOf(data, katsura.id);
  const alone = insertCustom(data, own!, undefined, [katsura.id]);
  deleteGroup(data, group.id);
  expect(data.groups).toEqual([]);
  expect(poolOf(data, group.id)).toEqual([]);
  expect(data.userLines.map((line) => line.id)).toEqual([alone.id]);
  expect(data.userLines.some((line) => line.id === together.id)).toBe(false);
  expect(poolOf(data, katsura.id)[0]!.lines).toEqual([alone.id]);
});

test("a group that lost its list gets one again when the data loads", () => {
  const data = initialData(builtins);
  const group = createGroup(data, [katsura.id, takasugi.id], order, name);
  data.collections = data.collections.filter((c) => c.owner !== group.id);
  ensurePools(data, builtins);
  expect(poolOf(data, group.id)).toHaveLength(1);
  expect(poolOf(data, group.id)[0]!.name).toBe("桂x高杉的台下台词");
});

test("a group's new line is said by one member: the first, then the other after each line", () => {
  const data = initialData(builtins);
  const group = createGroup(data, [katsura.id, takasugi.id], order, name);
  const [pool] = poolOf(data, group.id);
  const first = insertCustom(data, pool!);
  expect(first.speakerIds).toEqual([katsura.id]);
  const second = insertCustom(data, pool!, first.id);
  expect(second.speakerIds).toEqual([takasugi.id]);
  expect(insertCustom(data, pool!, second.id).speakerIds).toEqual([katsura.id]);
  // Inserted after the first line again: the other member than that one.
  expect(insertCustom(data, pool!, first.id).speakerIds).toEqual([takasugi.id]);
  // A character's own list: its own lines, as before.
  const own = poolOf(data, katsura.id)[0]!;
  expect(insertCustom(data, own).speakerIds).toEqual([katsura.id]);
});
