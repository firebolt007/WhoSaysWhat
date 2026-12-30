import { expect, test } from "./fixtures";
import {
  createGroup,
  createScript,
  deleteGroup,
  deleteScript,
  groupName,
  groupOf,
  scriptLooks,
  scriptsOf,
} from "../src/groups";
import { selectLineModel, selectLineState } from "../src/avatar/appearance";
import type { AvatarModel } from "../src/avatar/library";
import { insertCustom, setSpeakers } from "../src/lines";
import { pickerCollections } from "../src/cast";
import { ensurePools, initialData, offStagePool, validateData } from "../src/store";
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

test("a group's scripts: several, apart from its off-stage list; they save, and the reader never lists them", () => {
  const data = initialData(builtins);
  const group = createGroup(data, [katsura.id, takasugi.id], order, name);
  const other = createGroup(data, [katsura.id, okita.id], order, name);
  const list = offStagePool(data, group.id)!;
  const one = createScript(data, group.id);
  const two = createScript(data, group.id);
  expect([one.name, two.name]).toEqual(["台词集 1", "台词集 2"]);
  expect(one).toMatchObject({ type: "pool", owner: group.id, script: true, lines: [] });
  expect(scriptsOf(data, group.id)).toEqual([one, two]);
  expect(scriptsOf(data, other.id)).toEqual([]);
  expect(offStagePool(data, group.id)).toBe(list);
  // Its lines go to the members in turns, as in the group's list.
  const first = insertCustom(data, one);
  expect(first.speakerIds).toEqual([katsura.id]);
  expect(insertCustom(data, one, first.id).speakerIds).toEqual([takasugi.id]);
  expect(list.lines).toEqual([]);
  expect(pickerCollections(data.settings, data.collections).map((c) => c.id)).toEqual(["orig"]);
  // Saved and loaded, nothing is merged or dropped.
  const saved = validateData(JSON.parse(JSON.stringify(data)));
  ensurePools(saved, builtins);
  expect(saved.collections).toEqual(data.collections);
  // A name set free is used again.
  one.name = "雨";
  expect(createScript(data, group.id).name).toBe("台词集 1");
});

test("a group with scripts that lost its off-stage list gets one again", () => {
  const data = initialData(builtins);
  const group = createGroup(data, [katsura.id, takasugi.id], order, name);
  const script = createScript(data, group.id);
  data.collections = data.collections.filter((c) => c.owner !== group.id || c.script);
  expect(offStagePool(data, group.id)).toBeUndefined();
  ensurePools(data, builtins);
  expect(offStagePool(data, group.id)).toMatchObject({ owner: group.id, lines: [] });
  expect(scriptsOf(data, group.id)).toEqual([script]);
});

test("deleting a script takes its lines only; deleting the group takes every script", () => {
  const data = initialData(builtins);
  const group = createGroup(data, [katsura.id, takasugi.id], order, name);
  const list = offStagePool(data, group.id)!;
  const said = insertCustom(data, list);
  const [one, two] = [createScript(data, group.id), createScript(data, group.id)];
  insertCustom(data, one);
  const kept = insertCustom(data, two);
  deleteScript(data, one.id);
  expect(scriptsOf(data, group.id)).toEqual([two]);
  expect(data.userLines.map((line) => line.id)).toEqual([said.id, kept.id]);
  // Only a script: never the off-stage list.
  deleteScript(data, list.id);
  expect(offStagePool(data, group.id)).toBe(list);
  deleteGroup(data, group.id);
  expect(poolOf(data, group.id)).toEqual([]);
  expect(data.userLines).toEqual([]);
});

test("only a group's pool can be a script", () => {
  const data = initialData(builtins);
  const group = createGroup(data, [katsura.id, takasugi.id], order, name);
  createScript(data, group.id);
  const marked = (id: string, script: unknown) => {
    const copy = JSON.parse(JSON.stringify(data));
    copy.collections.find((c: { id: string }) => c.id === id).script = script;
    return () => validateData(copy);
  };
  expect(marked(offStagePool(data, group.id)!.id, true)).not.toThrow();
  expect(marked(offStagePool(data, group.id)!.id, "yes")).toThrow();
  expect(marked(offStagePool(data, katsura.id)!.id, true)).toThrow();
  expect(marked("orig", true)).toThrow();
});

test("a script's looks: each member carries on their own last model and expression, from lines they say", () => {
  const data = initialData(builtins);
  const group = createGroup(data, [katsura.id, takasugi.id], order, name);
  const script = createScript(data, group.id);
  const model = (id: string, owner: CharacterId) =>
    ({ id, characterId: owner, states: [{ id: "happy" }], motions: [] }) as unknown as AvatarModel;
  const models = [
    model("photo", katsura.id),
    model("katsura-default", katsura.id),
    model("takasugi-default", takasugi.id),
  ];
  const library = {
    get: (id: string | undefined | null) => models.find((m) => m.id === id),
    defaultFor: (owner: string) => models.find((m) => m.characterId === owner && m.id !== "photo"),
  };
  // Four lines in turns: 桂, 高杉, 桂, 高杉.
  const lines: string[] = [];
  for (let i = 0; i < 4; i++) lines.push(insertCustom(data, script, lines.at(-1)).id);
  selectLineModel(script, lines[0]!, katsura.id, "photo");
  selectLineState(script, lines[0]!, katsura.id, "photo", "happy");
  const shown = () => {
    const looks = scriptLooks(data, script, library);
    return lines.map((id) => [looks.get(id)?.model?.id, looks.get(id)?.stateId]);
  };
  expect(shown()).toEqual([
    ["photo", "happy"],
    ["takasugi-default", null],
    ["photo", "happy"],
    ["takasugi-default", null],
  ]);
  // The first line given to 高杉: what 桂 looked like there no longer counts.
  setSpeakers(data, lines[0]!, [takasugi.id]);
  expect(shown()[2]).toEqual(["katsura-default", null]);
});
