import { expect, test } from "@playwright/test";
import {
  assignLooks,
  backstageModels,
  BACKSTAGE,
  heavyChecked,
  whoAppears,
  withinCapacity,
} from "../src/backstage";
import { removeModelReferences } from "../src/avatar/appearance";
import {
  allCharacters,
  createCharacter,
  toggleBackstage,
} from "../src/characters";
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

test("deleting a model unchecks it", () => {
  const data = initialData(builtins);
  const me = createCharacter(data, "小樱", "#d94932")!.id;
  toggleBackstage(data, me, "m1", isHeavy);
  toggleBackstage(data, katsura, "m1", isHeavy);
  removeModelReferences(data, "m1");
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

test("who appears: checked, off the cast, not floating; 「显示银魂人物」 hides built-ins only", () => {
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
