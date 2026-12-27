import { expect, test } from "./fixtures";
import { assignLooks, nextLook, whoAppears, withinCapacity } from "../src/backstage";
import { removeModelReferences } from "../src/avatar/appearance";
import { allCharacters, createCharacter, setDefaultModel, toggleImageBase } from "../src/characters";
import { gintamaShown } from "../src/cast";
import { dropBackstageChecks, initialData, validateData } from "../src/store";
import type { Character, CharacterId, ReaderData } from "../src/types";

// The backstage rules (backstage.ts, CHARACTER_PAGE_V2 §3): who appears, the
// capacity, and the model each figure shows. A figure shows its chibi until
// the switch button on its tag changes it; nothing changes a model on its
// own, and heavy models (Live2D, PNGTuber) share a few loaded slots.

const katsura = "gintama:katsura" as CharacterId;
const builtins: Character[] = [
  {
    id: katsura,
    origin: "builtin",
    name: "桂",
    aliases: [],
    color: "#111111",
    defaultModelId: "chibi",
    lineCount: 3,
    episodes: [1],
  },
];
// Models whose ID starts with "heavy" are Live2D or PNGTuber.
const isHeavy = (_owner: string, id: string) => id.startsWith("heavy");

test("「属性开启」 is on by default; the old 「显示银魂人物」 value carries over", () => {
  const data = initialData(builtins);
  expect(gintamaShown(data.settings)).toBe(true);
  const old = JSON.parse(JSON.stringify(data));
  old.settings.showGintamaGuests = false;
  const loaded = validateData(old);
  expect(loaded.settings.showGintama).toBe(false);
  expect("showGintamaGuests" in loaded.settings).toBe(false);
  expect(gintamaShown(loaded.settings)).toBe(false);
});

test("older saved data drops the card's backstage check marks; an override left with nothing goes", () => {
  const data = initialData(builtins);
  createCharacter(data, "小樱", "#d94932");
  // As saved before the check marks went (2026-12-26).
  const old = JSON.parse(JSON.stringify(data)) as ReaderData;
  Object.assign(old.userCharacters[0]!, { backstageModelIds: ["chibi", "image-1"] });
  old.builtinOverrides = [
    { id: katsura, backstageModelIds: ["image-k"] } as ReaderData["builtinOverrides"][number],
    { id: "gintama:takasugi" as CharacterId, color: "#222222", backstageModelIds: [] } as ReaderData["builtinOverrides"][number],
  ];
  const loaded = validateData(old);
  dropBackstageChecks(loaded);
  expect("backstageModelIds" in loaded.userCharacters[0]!).toBe(false);
  expect(loaded.builtinOverrides).toEqual([{ id: "gintama:takasugi", color: "#222222" }]);
  // A new character saves no checks.
  expect("backstageModelIds" in createCharacter(data, "小枫", "#2f556b")!).toBe(false);
  expect(allCharacters(builtins, data).every((c) => !("backstageModelIds" in c))).toBe(true);
});

test("picture bases default to on, independently of the stage default", () => {
  const data = initialData(builtins);
  const me = createCharacter(data, "小樱", "#d94932")!.id;
  toggleImageBase(data, katsura, "site:katsura:portrait");
  toggleImageBase(data, me, "mine");
  toggleImageBase(data, me, "another");
  const saved = validateData(JSON.parse(JSON.stringify(data)));
  const [builtin, user] = allCharacters(builtins, saved);
  expect(builtin).toMatchObject({
    defaultModelId: "chibi", noBaseModelIds: ["site:katsura:portrait"],
  });
  expect(user.noBaseModelIds).toEqual(["mine", "another"]);
  removeModelReferences(saved, "mine");
  expect(saved.userCharacters[0].noBaseModelIds).toEqual(["another"]);
  expect(saved.builtinOverrides[0].noBaseModelIds).toEqual(["site:katsura:portrait"]);
  toggleImageBase(saved, me, "another");
  toggleImageBase(saved, katsura, "site:katsura:portrait");
  expect(saved.userCharacters[0]).not.toHaveProperty("noBaseModelIds");
  expect(saved.builtinOverrides).toEqual([]);
});

test("invalid base preferences are rejected for both kinds of character", () => {
  const data = initialData(builtins);
  createCharacter(data, "小樱", "#d94932");
  const user = { ...data.userCharacters[0], noBaseModelIds: "not-an-array" };
  const builtin = { id: katsura, noBaseModelIds: [1] };
  expect(() => validateData({ ...data, userCharacters: [user] })).toThrow("角色数据格式无效");
  expect(() => validateData({ ...data, builtinOverrides: [builtin] })).toThrow("角色数据格式无效");
});

test("deleting a model: a default on it falls back to the chibi", () => {
  const data = initialData(builtins);
  const me = createCharacter(data, "小樱", "#d94932")!.id;
  setDefaultModel(data, me, "m1");
  setDefaultModel(data, katsura, "m1");
  toggleImageBase(data, me, "m1");
  toggleImageBase(data, katsura, "m1");
  removeModelReferences(data, "m1");
  expect(data.userCharacters[0]!.defaultModelId).toBe("chibi");
  // The built-in's override changed nothing else, so it goes.
  expect(data.userCharacters[0]).not.toHaveProperty("noBaseModelIds");
  expect(data.builtinOverrides).toEqual([]);
});

const character = (id: string, origin: "builtin" | "user"): Character => ({
  id: id as CharacterId,
  origin,
  name: id,
  aliases: [],
  color: "#111111",
  defaultModelId: "chibi",
  lineCount: 0,
  episodes: [],
});
// A fixed sequence instead of Math.random.
const sequence = (...values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length]!;
};

test("who appears: off the cast, not floating; 「属性关闭」 hides built-ins only", () => {
  const all = [
    character("gintama:katsura", "builtin"),
    character("gintama:takasugi", "builtin"),
    character("ch_a", "user"),
    character("ch_b", "user"),
  ];
  const ids = (showGintama: boolean) =>
    whoAppears(all, {
      cast: new Set(["gintama:katsura"]),
      floating: new Set(["ch_b"]),
      showGintama,
    }).map((c) => c.id);
  expect(ids(true)).toEqual(["gintama:takasugi", "ch_a"]);
  expect(ids(false)).toEqual(["ch_a"]);
});

test("over the capacity, a random pick that keeps its members for the visit", () => {
  const ids = ["a", "b", "c", "d"] as CharacterId[];
  expect(withinCapacity(ids, undefined, Math.random, 5)).toEqual(ids);
  const first = withinCapacity(ids, undefined, sequence(0.9, 0.1, 0.5), 2);
  expect(first).toHaveLength(2);
  // A redraw keeps the same pick; a member who leaves is replaced.
  expect(withinCapacity(ids, first, Math.random, 2)).toEqual(first);
  const rest = ids.filter((id) => id !== first[0]);
  const next = withinCapacity(rest, first, Math.random, 2);
  expect(next).toContain(first[1]);
  expect(next).toHaveLength(2);
});

test("looks: the chibi at first; a look switched to stays while it exists and, heavy, within the budget; the card's character first", () => {
  const id = (s: string) => s as CharacterId;
  const figures = [
    { id: id("a"), models: ["chibi", "heavy-a"] },
    { id: id("b"), models: ["chibi", "heavy-b", "image-b"] },
    { id: id("c"), models: ["chibi", "heavy-c"] },
  ];
  // Nothing switched yet: every figure shows its chibi.
  expect([...assignLooks(figures, new Map(), isHeavy)]).toEqual([
    ["a", "chibi"],
    ["b", "chibi"],
    ["c", "chibi"],
  ]);
  // Switched looks stay; over the budget (1), a later heavy one shows the chibi.
  const switched = new Map([
    ["a", "heavy-a"],
    ["b", "image-b"],
    ["c", "heavy-c"],
  ]);
  expect([...assignLooks(figures, switched, isHeavy, { budget: 1 })]).toEqual([
    ["a", "heavy-a"],
    ["b", "image-b"],
    ["c", "chibi"],
  ]);
  // The card's character claims the slot first.
  const card = assignLooks(figures, switched, isHeavy, { priority: "c", budget: 1 });
  expect(card.get(id("c"))).toBe("heavy-c");
  expect(card.get(id("a"))).toBe("chibi");
  // A model that is gone (deleted) gives the chibi.
  const gone = [{ id: id("b"), models: ["chibi"] }];
  expect(assignLooks(gone, switched, isHeavy).get(id("b"))).toBe("chibi");
});

test("the switch button: the next model in the card's order, going round; heavy only in place of heavy or into a free slot", () => {
  const id = (s: string) => s as CharacterId;
  const a = { id: id("a"), models: ["chibi", "image-a", "heavy-a"] };
  const b = { id: id("b"), models: ["heavy-b"] };
  const next = (looks: Map<string, string>, budget?: number) =>
    [...nextLook(a, [a, b], looks, isHeavy, budget)];
  // In the card's order, then round to the first.
  expect(next(new Map([["a", "chibi"]]))).toEqual([["a", "image-a"]]);
  expect(next(new Map([["a", "image-a"]]))).toEqual([["a", "heavy-a"]]);
  expect(next(new Map([["a", "heavy-a"]]))).toEqual([["a", "chibi"]]);
  // Showing a model not among them (the chibi stand-in): the first one.
  const other = { id: id("a"), models: ["image-a", "image-a2"] };
  expect([...nextLook(other, [other], new Map([["a", "chibi"]]), isHeavy)]).toEqual([
    ["a", "image-a"],
  ]);
  // No free slot (b holds the only one): the heavy model is skipped.
  const full = new Map([["a", "image-a"], ["b", "heavy-b"]]);
  expect(next(full, 1)).toEqual([["a", "chibi"]]);
  // One model: nothing to switch to.
  expect([...nextLook(b, [b], new Map([["b", "heavy-b"]]), isHeavy)]).toEqual([]);
});
