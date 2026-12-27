import { expect, test } from "./fixtures";
import {
  allCharacters,
  appearsIn,
  createCharacter,
  deleteCharacter,
  deletionImpact,
  hideBuiltin,
  isGroupId,
  renameCharacter,
  setColor,
  showBuiltin,
  setDefaultModel,
  speakerColor,
  speakerNames,
  speaks,
  visibleCharacters,
} from "../src/characters";
import { initialData, newCollection } from "../src/store";
import type { Character, CharacterId, CustomLine, GroupId } from "../src/types";

const builtin = (id: string, name: string): Character => ({
  id,
  origin: "builtin",
  name,
  aliases: [],
  color: "#111111",
  defaultModelId: "chibi",
  lineCount: 3,
  episodes: [1],
});
const builtins = [
  builtin("gintama:katsura", "桂"),
  builtin("gintama:takasugi", "高杉"),
];

test("built-ins take the user's colour and default model; user characters follow", () => {
  const data = initialData(builtins);
  data.builtinOverrides.push({
    id: "gintama:katsura",
    color: "#ff0000",
    defaultModelId: "site:katsura:portrait",
  });
  data.userCharacters.push({
    id: "ch_a",
    origin: "user",
    name: "阿星",
    aliases: [],
    color: "#00ff00",
    defaultModelId: "chibi",
    createdAt: "2026-12-20T00:00:00Z",
    updatedAt: "2026-12-20T00:00:00Z",
  });
  const all = allCharacters(builtins, data);
  expect(all.map((c) => c.id)).toEqual([
    "gintama:katsura",
    "gintama:takasugi",
    "ch_a",
  ]);
  expect(all[0]).toMatchObject({
    color: "#ff0000",
    defaultModelId: "site:katsura:portrait",
    name: "桂",
  });
  expect(all[1].color).toBe("#111111");
  expect(all[2]).toMatchObject({ origin: "user", lineCount: 0, episodes: [] });
  expect(builtins[0].color).toBe("#111111");
});

test("hidden built-ins stay known but are left out of lists", () => {
  const data = initialData(builtins);
  data.hiddenBuiltins.push("gintama:takasugi");
  expect(allCharacters(builtins, data)).toHaveLength(2);
  expect(visibleCharacters(builtins, data).map((c) => c.id)).toEqual([
    "gintama:katsura",
  ]);
});

test("group IDs are told apart from character IDs; speaks compares IDs", () => {
  expect(isGroupId("group_a" as never)).toBe(true);
  expect(isGroupId("gintama:katsura" as never)).toBe(false);
  expect(isGroupId("ch_a" as never)).toBe(false);
  const line = { speakers: ["gintama:katsura"] as never[] };
  expect(speaks(line, "gintama:katsura")).toBe(true);
  expect(speaks(line, "gintama:takasugi")).toBe(false);
  expect(speaks(line, null)).toBe(false);
  expect(speaks({ speakers: [] }, "unknown")).toBe(false);
});

test("a line is labelled with its speakers' names and the first one's colour", () => {
  const lookup = (id: string) => builtins.find((c) => c.id === id);
  const both = { speakers: ["gintama:katsura", "gintama:takasugi"] as never[] };
  expect(speakerNames(both, lookup)).toBe("桂・高杉");
  expect(speakerColor(both, lookup)).toBe("#111111");
  expect(speakerNames({ speakers: ["gone"] as never[] }, lookup)).toBe("未标注");
  expect(speakerNames({ speakers: [] }, lookup)).toBe("未标注");
  // Speakers the site has no character for are shown by the data's name.
  const other = { speakers: ["gintama:katsura"] as never[], otherSpeakers: ["銀時"] };
  expect(speakerNames(other, lookup)).toBe("桂・銀時");
  expect(speakerNames({ speakers: [], otherSpeakers: ["土方"] }, lookup)).toBe("土方");
  expect(speakerColor({ speakers: [] }, lookup)).toBe("#686966");
});

test("a default model is the user's override for a built-in, or a user character's own", () => {
  const data = initialData(builtins);
  setDefaultModel(data, "gintama:katsura" as never, "m1");
  expect(allCharacters(builtins, data)[0].defaultModelId).toBe("m1");
  setDefaultModel(data, "gintama:katsura" as never, null);
  expect(data.builtinOverrides).toEqual([]);
  expect(allCharacters(builtins, data)[0].defaultModelId).toBe("chibi");
  data.builtinOverrides.push({ id: "gintama:takasugi" as never, color: "#ff0000" });
  setDefaultModel(data, "gintama:takasugi" as never, "m2");
  setDefaultModel(data, "gintama:takasugi" as never, null);
  expect(data.builtinOverrides).toEqual([{ id: "gintama:takasugi", color: "#ff0000" }]);
  data.userCharacters.push({
    id: "ch_a" as never,
    origin: "user",
    name: "阿星",
    aliases: [],
    color: "#00ff00",
    defaultModelId: "chibi",
    createdAt: "2026-12-20T00:00:00Z",
    updatedAt: "2026-12-20T00:00:00Z",
  });
  setDefaultModel(data, "ch_a" as never, "m3");
  expect(data.userCharacters[0].defaultModelId).toBe("m3");
  setDefaultModel(data, "ch_a" as never, null);
  expect(data.userCharacters[0].defaultModelId).toBe("chibi");
});

test("the card sets colour and a user character's name; hiding takes a built-in off the cast", () => {
  const data = initialData(builtins);
  const k = "gintama:katsura" as never, t = "gintama:takasugi" as never;
  setColor(data, k, "#123123");
  expect(allCharacters(builtins, data)[0].color).toBe("#123123");
  data.userCharacters.push({
    id: "ch_a" as never,
    origin: "user",
    name: "阿星",
    aliases: [],
    color: "#00ff00",
    defaultModelId: "chibi",
    createdAt: "2026-12-20T00:00:00Z",
    updatedAt: "2026-12-20T00:00:00Z",
  });
  setColor(data, "ch_a" as never, "#ff00ff");
  expect(renameCharacter(data, "ch_a" as never, " 星星 ")).toBe(true);
  expect(renameCharacter(data, "ch_a" as never, "  ")).toBe(false);
  expect(renameCharacter(data, k, "改名")).toBe(false);
  expect(data.userCharacters[0]).toMatchObject({ name: "星星", color: "#ff00ff" });

  data.settings.main = k;
  data.settings.cast = [k, t];
  hideBuiltin(data, k);
  expect(data.settings).toMatchObject({ main: null, cast: [t] });
  expect(visibleCharacters(builtins, data).map((c) => c.id)).toEqual([t, "ch_a"]);
  showBuiltin(data, k);
  // Shown again: back on the page, but not in the cast.
  expect(visibleCharacters(builtins, data)).toHaveLength(3);
  expect(data.settings).toMatchObject({ main: null, cast: [t] });
});

test("「出现在」: the original when a character has lines there, then collections it speaks in", () => {
  const data = initialData(builtins);
  const collection = (id: string, type: "user" | "pool", lines: string[]) => ({
    id,
    type,
    name: id,
    lines,
    notes: {},
    display: { ja: true, zh: true, note: false },
  });
  data.collections.push(
    collection("withK", "user", ["l_k", "l_t"]),
    collection("onlyT", "user", ["l_t"]),
  );
  const speakersOf = (id: string) =>
    (id === "l_k" ? ["gintama:katsura"] : ["gintama:takasugi"]) as never[];
  const names = (c: Character) =>
    appearsIn(c, data.collections, speakersOf).map((x) => x.name);
  expect(names(builtins[0])).toEqual(["原作台词", "withK"]);
  // No lines in the original, and the pools are left out.
  expect(names({ ...builtins[1], lineCount: 0 })).toEqual(["withK", "onlyT"]);
});

test("choosing a chibi as the default saves 「chibi」", () => {
  const data = initialData(builtins);
  const made = createCharacter(data, "小樱", "#d94932")!;
  setDefaultModel(data, made.id, "local-1");
  setDefaultModel(data, made.id, `chibi:abc:${made.id}`);
  expect(data.userCharacters[0].defaultModelId).toBe("chibi");
  setDefaultModel(data, "gintama:katsura" as CharacterId, "chibi:def:gintama:katsura");
  expect(data.builtinOverrides).toEqual([
    { id: "gintama:katsura", defaultModelId: "chibi" },
  ]);
});

test("a new character is a stick chibi with an empty off-stage list, outside the cast", () => {
  const data = initialData(builtins);
  expect(createCharacter(data, "  ", "#d94932")).toBeNull();
  const made = createCharacter(data, " 小樱 ", "#d94932")!;
  expect(made).toMatchObject({
    origin: "user",
    name: "小樱",
    color: "#d94932",
    defaultModelId: "chibi",
    chibi: { base: "stick" },
  });
  expect(made.id).toMatch(/^ch_/);
  const pools = data.collections.filter(
    (c) => c.type === "pool" && c.owner === made.id,
  );
  expect(pools).toHaveLength(1);
  expect(pools[0].lines).toEqual([]);
  expect(data.settings.main).not.toBe(made.id);
  expect(data.settings.cast).not.toContain(made.id);
});

test("deleting a user character: its lines elsewhere, its list, groups, looks and cast places", () => {
  const setup = () => {
    const data = initialData(builtins);
    const me = createCharacter(data, "小樱", "#d94932")!.id;
    const katsura = "gintama:katsura" as CharacterId;
    const line = (id: string, speakerIds: CharacterId[]): CustomLine => ({
      id,
      kind: "dialogue",
      speakerIds,
      ja: id,
      zh: "",
      source: "custom",
    });
    const scene = newCollection("场景");
    scene.lines = ["U_alone", "U_shared", "U_other"];
    scene.notes = { U_alone: "备注" };
    scene.avatars = {
      lines: {
        U_alone: { [me]: { stateByModel: {} } },
        U_shared: {
          [me]: { stateByModel: {} },
          [katsura]: { stateByModel: {} },
        },
      },
    } as never;
    data.collections.push(scene);
    const pool = data.collections.find((c) => c.owner === me)!;
    pool.lines = ["U_pool"];
    const group = "group_1" as GroupId;
    data.groups.push({ id: group, memberIds: [me, katsura], defaultModelId: "chibi" });
    data.collections.push({
      id: "c_group",
      type: "pool",
      owner: group,
      name: "小组",
      lines: ["U_group"],
      notes: {},
      display: { ja: true, zh: true, note: true },
    });
    data.userLines.push(
      line("U_alone", [me]),
      line("U_shared", [me, katsura]),
      line("U_other", [katsura]),
      line("U_pool", [me]),
      line("U_group", [me, katsura]),
    );
    data.settings.main = me;
    data.settings.cast = [me, katsura];
    return { data, me, katsura, scene, group };
  };

  const { data, me, katsura, scene, group } = setup();
  const impact = deletionImpact(data, me);
  expect(impact.collections).toEqual([
    { collection: scene, lines: ["U_alone", "U_shared"] },
  ]);
  expect(impact.groups.map((g) => g.id)).toEqual([group]);
  expect(impact.poolLines).toBe(1);

  // Left unassigned (the default).
  expect(deleteCharacter(data, me, { kind: "unassign" })).toEqual([me, group]);
  const speakers = (id: string) =>
    data.userLines.find((l) => l.id === id)?.speakerIds;
  expect(speakers("U_alone")).toEqual([]);
  expect(speakers("U_shared")).toEqual([katsura]);
  expect(speakers("U_pool")).toBeUndefined();
  expect(speakers("U_group")).toBeUndefined();
  expect(data.collections.some((c) => c.owner === me || c.owner === group)).toBe(false);
  expect(data.groups).toEqual([]);
  expect(scene.avatars?.lines).toEqual({
    U_shared: { [katsura]: { stateByModel: {} } },
  });
  expect(data.settings.main).toBeNull();
  expect(data.settings.cast).toEqual([katsura]);
  expect(data.userCharacters).toEqual([]);

  // Given to another character.
  const second = setup();
  deleteCharacter(second.data, second.me, { kind: "reassign", to: second.katsura });
  const after = (id: string) =>
    second.data.userLines.find((l) => l.id === id)?.speakerIds;
  expect(after("U_alone")).toEqual([second.katsura]);
  expect(after("U_shared")).toEqual([second.katsura]);

  // Deleted: a shared line keeps its other speaker.
  const third = setup();
  deleteCharacter(third.data, third.me, { kind: "delete" });
  expect(third.scene.lines).toEqual(["U_shared", "U_other"]);
  expect(third.scene.notes).toEqual({});
  expect(third.data.userLines.map((l) => l.id)).toEqual(["U_shared", "U_other"]);

  // Built-ins are never deleted.
  expect(deleteCharacter(third.data, katsura, { kind: "delete" })).toEqual([]);
});
