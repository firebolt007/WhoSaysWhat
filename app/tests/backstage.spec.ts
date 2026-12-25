import { expect, test } from "./fixtures";
import {
  assignLooks,
  backstageModels,
  BACKSTAGE,
  heavyChecked,
  rotatePool,
  switchLook,
  whoAppears,
  withinCapacity,
} from "../src/backstage";
import { removeModelReferences } from "../src/avatar/appearance";
import {
  allCharacters,
  createCharacter,
  toggleBackstage,
  toggleImageBase,
} from "../src/characters";
import { gintamaShown } from "../src/cast";
import { initialData, validateData } from "../src/store";
import type { Character, CharacterId } from "../src/types";

const katsura = "gintama:katsura" as CharacterId;
const builtins: Character[] = [
  {
    id: katsura,
    origin: "builtin",
    name: "桂",
    aliases: [],
    color: "#111111",
    defaultModelId: "chibi",
    backstageModelIds: ["chibi"],
    lineCount: 3,
    episodes: [1],
  },
];
// Models whose ID starts with "heavy" are Live2D or PNGTuber.
const isHeavy = (_owner: string, id: string) => id.startsWith("heavy");

test("only the chibi is checked by default, for built-ins and new characters", () => {
  const data = initialData(builtins);
  const made = createCharacter(data, "小樱", "#d94932")!;
  expect(backstageModels({})).toEqual(["chibi"]);
  expect(
    allCharacters(builtins, data).map((c) => c.backstageModelIds),
  ).toEqual([["chibi"], ["chibi"]]);
  expect(made.backstageModelIds).toEqual(["chibi"]);
  expect(validateData(data).userCharacters[0].backstageModelIds).toEqual([
    "chibi",
  ]);
});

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

test("check marks: several models, none at all, and a built-in's override", () => {
  const data = initialData(builtins);
  const me = createCharacter(data, "小樱", "#d94932")!.id;
  // An in-memory chibi ID is saved as "chibi".
  expect(toggleBackstage(data, me, "image-1", isHeavy)).toBe("checked");
  expect(toggleBackstage(data, me, `chibi:0:${me}`, isHeavy)).toBe("unchecked");
  expect(data.userCharacters[0].backstageModelIds).toEqual(["image-1"]);
  expect(toggleBackstage(data, me, "image-1", isHeavy)).toBe("unchecked");
  expect(data.userCharacters[0].backstageModelIds).toEqual([]);

  // A built-in keeps an override only while its checks differ from the chibi.
  toggleBackstage(data, katsura, "image-k", isHeavy);
  expect(data.builtinOverrides).toEqual([
    { id: katsura, backstageModelIds: ["chibi", "image-k"] },
  ]);
  expect(allCharacters(builtins, data)[0].backstageModelIds).toEqual([
    "chibi",
    "image-k",
  ]);
  toggleBackstage(data, katsura, "image-k", isHeavy);
  expect(data.builtinOverrides).toEqual([]);
  toggleBackstage(data, katsura, "chibi", isHeavy);
  expect(data.builtinOverrides).toEqual([
    { id: katsura, backstageModelIds: [] },
  ]);
});

test("「太多人啦」: heavy checks stop at the cap; unchecking always works; hidden built-ins do not count", () => {
  const data = initialData(builtins);
  const me = createCharacter(data, "小樱", "#d94932")!.id;
  for (let i = 0; i < BACKSTAGE.heavyCap - 1; i++)
    expect(toggleBackstage(data, me, `heavy-${i}`, isHeavy)).toBe("checked");
  expect(toggleBackstage(data, katsura, "heavy-k", isHeavy)).toBe("checked");
  expect(heavyChecked(data, isHeavy)).toBe(BACKSTAGE.heavyCap);
  expect(toggleBackstage(data, me, "heavy-extra", isHeavy)).toBe("full");
  // Light models are never refused.
  expect(toggleBackstage(data, me, "image-1", isHeavy)).toBe("checked");
  expect(toggleBackstage(data, me, "heavy-0", isHeavy)).toBe("unchecked");
  expect(toggleBackstage(data, me, "heavy-extra", isHeavy)).toBe("checked");
  data.hiddenBuiltins.push(katsura);
  expect(heavyChecked(data, isHeavy)).toBe(BACKSTAGE.heavyCap - 1);
});

test("picture bases default to on, independently of checks and the stage default", () => {
  const data = initialData(builtins);
  const me = createCharacter(data, "小樱", "#d94932")!.id;
  toggleImageBase(data, katsura, "site:katsura:portrait");
  toggleImageBase(data, me, "mine");
  toggleImageBase(data, me, "another");
  toggleBackstage(data, katsura, "local", isHeavy);
  toggleBackstage(data, katsura, "local", isHeavy);
  const saved = validateData(JSON.parse(JSON.stringify(data)));
  const [builtin, user] = allCharacters(builtins, saved);
  expect(builtin).toMatchObject({
    defaultModelId: "chibi", backstageModelIds: ["chibi"], noBaseModelIds: ["site:katsura:portrait"],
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

test("deleting a model unchecks it and clears its base preference", () => {
  const data = initialData(builtins);
  const me = createCharacter(data, "小樱", "#d94932")!.id;
  toggleBackstage(data, me, "m1", isHeavy);
  toggleBackstage(data, katsura, "m1", isHeavy);
  toggleImageBase(data, me, "m1");
  toggleImageBase(data, katsura, "m1");
  removeModelReferences(data, "m1");
  expect(data.userCharacters[0]).not.toHaveProperty("noBaseModelIds");
  expect(data.userCharacters[0].backstageModelIds).toEqual(["chibi"]);
  expect(data.builtinOverrides).toEqual([]);
});

const character = (
  id: string,
  origin: "builtin" | "user",
  backstageModelIds: string[] = ["chibi"],
): Character => ({
  id: id as CharacterId,
  origin,
  name: id,
  aliases: [],
  color: "#111111",
  defaultModelId: "chibi",
  backstageModelIds,
  lineCount: 0,
  episodes: [],
});
// A fixed sequence instead of Math.random.
const sequence = (...values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length]!;
};

test("who appears: checked, off the cast, not floating; 「属性关闭」 hides built-ins only", () => {
  const all = [
    character("gintama:katsura", "builtin"),
    character("gintama:takasugi", "builtin"),
    character("gintama:okita", "builtin", []),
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

test("looks: the heavy budget, the card's priority, kept looks and the chibi stand-in", () => {
  const id = (s: string) => s as CharacterId;
  const figures = [
    { id: id("a"), models: ["heavy-a"] },
    { id: id("b"), models: ["heavy-b", "image-b"] },
    { id: id("c"), models: ["heavy-c"] },
  ];
  // Budget 1: the first figure takes the slot; b falls back to its image;
  // c has only a heavy model and shows its chibi meanwhile.
  const first = assignLooks(figures, new Map(), isHeavy, {
    random: sequence(0),
    budget: 1,
  });
  expect([...first]).toEqual([
    ["a", "heavy-a"],
    ["b", "image-b"],
    ["c", "chibi"],
  ]);
  // The card's character goes first; the kept heavy look gives way.
  const card = assignLooks(figures, first, isHeavy, {
    priority: "c",
    random: sequence(0),
    budget: 1,
  });
  expect(card.get(id("c"))).toBe("heavy-c");
  expect(card.get(id("a"))).toBe("chibi");
  // Without the card, kept looks stay as long as they are checked.
  expect([...assignLooks(figures, first, isHeavy, { random: sequence(0.99), budget: 1 })]).toEqual([...first]);
  const unchecked = [{ id: id("b"), models: ["image-b2"] }];
  expect(
    assignLooks(unchecked, first, isHeavy, { random: sequence(0) }).get(id("b")),
  ).toBe("image-b2");
});

test("switching: another checked model; heavy only in place of heavy or into a free slot; never the pinned figure", () => {
  const id = (s: string) => s as CharacterId;
  const figures = [
    { id: id("a"), models: ["chibi", "image-a"] },
    { id: id("b"), models: ["heavy-b", "heavy-b2", "image-b"] },
    { id: id("c"), models: ["chibi"] },
  ];
  const looks = new Map([
    ["a", "chibi"],
    ["b", "image-b"],
    ["c", "chibi"],
  ]);
  // 0 picks the first figure with a choice (a), then its first other model.
  expect([...switchLook(figures, looks, isHeavy, { random: sequence(0) })]).toEqual([["a", "image-a"]]);
  // No free slot (budget 0): b's heavy models are out of reach and its light
  // one is already shown, so only a can switch.
  expect(
    [...switchLook(figures, looks, isHeavy, { random: sequence(0.99), budget: 0 })],
  ).toEqual([["a", "image-a"]]);
  // Holding a heavy model, b may swap it for another heavy one.
  const holding = new Map(looks).set("b", "heavy-b");
  expect(
    [...switchLook(figures, holding, isHeavy, { random: sequence(0.99, 0.4), budget: 1 })],
  ).toEqual([["b", "heavy-b2"]]);
  // c has nothing else; a pinned a leaves no one.
  expect(
    [...switchLook([figures[0]!, figures[2]!], looks, isHeavy, { pinned: "a", random: Math.random })],
  ).toEqual([]);
});

test("rotation: the longest waiter gets a heavy slot; the longest holder goes back to light", () => {
  const id = (s: string) => s as CharacterId;
  const figures = ["a", "b", "c", "d"].map((x) => ({
    id: id(x),
    models: [`heavy-${x}`, `image-${x}`],
  }));
  let looks = new Map([
    ["a", "heavy-a"],
    ["b", "heavy-b"],
    ["c", "heavy-c"],
    ["d", "image-d"],
  ]);
  const turns = new Map([
    ["a", 1],
    ["b", 2],
    ["c", 3],
  ]);
  // a, b, c → b, c, d.
  const first = rotatePool(figures, looks, turns, isHeavy, { random: sequence(0), budget: 3 });
  expect([...first]).toEqual([
    ["a", "image-a"],
    ["d", "heavy-d"],
  ]);
  looks = new Map([...looks, ...first]);
  turns.set("d", 4);
  // Next a has waited longest; b has held its slot longest.
  expect([...rotatePool(figures, looks, turns, isHeavy, { random: sequence(0), budget: 3 })]).toEqual([
    ["b", "image-b"],
    ["a", "heavy-a"],
  ]);
  // The pinned figure keeps its slot: the next holder gives way instead.
  expect(
    [...rotatePool(figures, looks, turns, isHeavy, { pinned: "b", random: sequence(0), budget: 3 })],
  ).toEqual([
    ["c", "image-c"],
    ["a", "heavy-a"],
  ]);
  // A free slot is filled without releasing anyone; nobody waiting, nothing.
  const free = new Map(looks).set("b", "image-b");
  expect(
    [...rotatePool(figures.slice(0, 2), free, turns, isHeavy, { random: sequence(0), budget: 3 })],
  ).toEqual([["a", "heavy-a"]]);
  expect(
    [...rotatePool(figures, new Map(figures.map((f) => [f.id, `heavy-${f.id}`])), turns, isHeavy, {
      random: Math.random,
      budget: 4,
    })],
  ).toEqual([]);
  // With only heavy models, the released figure shows its chibi.
  const heavyOnly = [
    { id: id("x"), models: ["heavy-x"] },
    { id: id("y"), models: ["heavy-y"] },
  ];
  expect(
    [...rotatePool(heavyOnly, new Map([["x", "heavy-x"], ["y", "chibi"]]), new Map(), isHeavy, {
      random: sequence(0),
      budget: 1,
    })],
  ).toEqual([
    ["x", "chibi"],
    ["y", "heavy-y"],
  ]);
});
