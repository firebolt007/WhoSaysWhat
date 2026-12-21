import { test, expect } from "@playwright/test";
import { newCollection, initialData, validateData } from "../src/store";
import {
  avatarPreferences,
  removeModelReferences,
  resolveAppearance,
  resolveAppearances,
  selectLineModel,
  selectLineState,
  selectLineMotion,
} from "../src/avatar/appearance";
import { stateEmoji } from "../src/avatar/library";
import type { AvatarModel } from "../src/avatar/library";

const model = (id: string, characterId = "桂", image = false): AvatarModel => ({
  id,
  characterId,
  name: id,
  kind: image ? "image" : "pngtuber",
  source: "local",
  warnings: [],
  motions: [{ id: "float", label: "Float", emoji: "🌊" }],
  states: image
    ? []
    : [{ id: "state:1", label: "Second source state", emoji: "🌟" }],
});
const models = [
  model("image", "桂", true),
  model("png"),
  model("live"),
  model("foreign", "高杉"),
];
const library = {
  get: (id: string | null | undefined) =>
    models.find((model) => model.id === id),
  defaultFor: (id: string) =>
    models.find((model) => model.id === "image" && model.characterId === id),
};
// The same models, with a character default of `modelId` for 桂.
const defaulting = (modelId: string) => ({
  ...library,
  defaultFor: (id: string) =>
    id === "桂" ? models.find((model) => model.id === modelId) : undefined,
});

test("model inheritance respects collection order, character ownership and explicit overrides", () => {
  const collection = newCollection("one");
  const order = ["a", "b", "c", "d"];
  const library = defaulting("live");
  expect(resolveAppearance(collection, "a", "桂", order, library)).toMatchObject({
    model: { id: "live" },
    source: "character",
  });
  selectLineModel(collection, "b", "桂", "png");
  expect(
    resolveAppearance(collection, "c", "桂", order, library),
  ).toMatchObject({ model: { id: "png" }, source: "previous" });
  selectLineModel(collection, "c", "桂", "live");
  expect(
    resolveAppearance(collection, "d", "桂", order, library).model?.id,
  ).toBe("live");
  selectLineModel(collection, "c", "桂", null);
  expect(
    resolveAppearance(collection, "c", "桂", ["a", "c", "b", "d"], library)
      .model?.id,
  ).toBe("live");
  selectLineModel(collection, "c", "桂", "foreign");
  expect(
    resolveAppearance(collection, "c", "桂", order, library),
  ).toMatchObject({ model: { id: "png" }, missingModel: true });
});

test("states inherit along the same model while collections and model choices stay isolated", () => {
  const first = newCollection("first"),
    second = newCollection("second");
  selectLineModel(first, "a", "桂", "png");
  selectLineState(first, "a", "桂", "png", "state:1");
  expect(resolveAppearance(first, "a", "桂", ["a", "b"], library).stateId).toBe(
    "state:1",
  );
  expect(
    resolveAppearance(first, "b", "桂", ["a", "b"], library),
  ).toMatchObject({ model: { id: "png" }, stateId: "state:1" });
  expect(resolveAppearance(second, "a", "桂", ["a"], library)).toMatchObject({
    model: { id: "image" },
    stateId: null,
  });
  selectLineModel(first, "a", "桂", "live");
  expect(
    resolveAppearance(first, "a", "桂", ["a"], library).stateId,
  ).toBeNull();
  selectLineModel(first, "a", "桂", "png");
  expect(resolveAppearance(first, "a", "桂", ["a"], library).stateId).toBe(
    "state:1",
  );
  selectLineState(first, "a", "桂", "png", null);
  expect(
    resolveAppearance(first, "a", "桂", ["a"], library).stateId,
  ).toBeNull();
});

test("model deletion clears its line choices; a default on it falls back", () => {
  const data = initialData([]);
  selectLineModel(data.collections[0], "same", "桂", "png");
  selectLineState(data.collections[0], "same", "桂", "png", "state:1");
  expect(data.collections[0].avatars?.lines.same).toEqual({
    桂: { modelId: "png", stateByModel: { png: "state:1" } },
  });
  data.builtinOverrides.push({
    id: "gintama:katsura" as never,
    color: "#000000",
    defaultModelId: "png",
  });
  data.userCharacters.push({
    id: "ch_a" as never,
    origin: "user",
    name: "阿星",
    aliases: [],
    color: "#00ff00",
    defaultModelId: "png",
    createdAt: "2026-12-20T00:00:00Z",
    updatedAt: "2026-12-20T00:00:00Z",
  });
  removeModelReferences(data, "png");
  expect(data.builtinOverrides).toEqual([
    { id: "gintama:katsura", color: "#000000" },
  ]);
  expect(data.userCharacters[0].defaultModelId).toBe("chibi");
  expect(data.collections[0].avatars?.lines.same["桂"]).toEqual({
    stateByModel: {},
  });
  expect(validateData(JSON.parse(JSON.stringify(data)))).toEqual(data);
  expect(stateEmoji("model", "state:1")).toBe(stateEmoji("model", "state:1"));
});

test("collection backup validation rejects invalid avatar settings and keeps older backups readable", () => {
  const data = initialData([]);
  expect(validateData(data)).toBe(data);
  const prefs = avatarPreferences(data.collections[0]);
  prefs.lines.bad = {
    桂: { modelId: "png", stateByModel: { png: 123 as unknown as string } },
  };
  expect(() => validateData(data)).toThrow("头像设置格式无效");
});

test("motions and expressions are independent, model-specific and isolated between collections", () => {
  const first = newCollection("first"),
    second = newCollection("second");
  selectLineModel(first, "a", "桂", "png");
  selectLineState(first, "a", "桂", "png", "state:1");
  selectLineMotion(first, "a", "桂", "png", "float");
  expect(
    resolveAppearance(first, "a", "桂", ["a", "b"], library),
  ).toMatchObject({ stateId: "state:1", motionId: "float" });
  expect(
    resolveAppearance(first, "b", "桂", ["a", "b"], library).motionId,
  ).toBe("float");
  expect(
    resolveAppearance(second, "a", "桂", ["a"], library).motionId,
  ).toBeNull();
  selectLineModel(first, "a", "桂", "image");
  expect(
    resolveAppearance(first, "a", "桂", ["a"], library).motionId,
  ).toBeNull();
  selectLineModel(first, "a", "桂", "png");
  expect(resolveAppearance(first, "a", "桂", ["a"], library).motionId).toBe(
    "float",
  );
  const data = initialData([]);
  data.collections.push(first);
  expect(
    validateData(JSON.parse(JSON.stringify(data))).collections.at(-1)?.avatars,
  ).toEqual(first.avatars);
  removeModelReferences(data, "png");
  expect(first.avatars?.lines.a["桂"].motionByModel).toEqual({});
  first.avatars!.lines.a["桂"].motionByModel = { png: 12 as unknown as string };
  expect(() => validateData(data)).toThrow("头像设置格式无效");
});

test("expressions and motions inherit independently through a character default and explicit resets", () => {
  const collection = newCollection("inherit");
  const order = ["a", "b", "c", "d", "e"];
  const library = defaulting("png");
  selectLineState(collection, "a", "桂", "png", "state:1");
  selectLineMotion(collection, "a", "桂", "png", "float");
  selectLineState(collection, "c", "桂", "png", null);
  selectLineMotion(collection, "d", "桂", "png", null);
  const resolved = resolveAppearances(collection, "桂", order, library);
  expect(resolved.get("b")).toMatchObject({
    model: { id: "png" },
    stateId: "state:1",
    motionId: "float",
  });
  expect(resolved.get("c")).toMatchObject({ stateId: null, motionId: "float" });
  expect(resolved.get("d")).toMatchObject({ stateId: null, motionId: null });
  expect(resolved.get("e")).toMatchObject({ stateId: null, motionId: null });
  expect(collection.avatars?.lines.c["桂"].stateByModel.png).toBeNull();
  expect(collection.avatars?.lines.d["桂"].motionByModel?.png).toBeNull();
  const data = initialData([]);
  data.collections.push(collection);
  const restored = validateData(
    JSON.parse(JSON.stringify(data)),
  ).collections.at(-1)!;
  expect(resolveAppearance(restored, "e", "桂", order, library)).toMatchObject({
    stateId: null,
    motionId: null,
  });
  // Inheritance is derived from collection order, not copied into every next line.
  expect(
    resolveAppearance(collection, "b", "桂", ["c", "b", "a", "d", "e"], library)
      .stateId,
  ).toBeNull();
  selectLineState(collection, "c", "桂", "png", "state:1");
  expect(
    resolveAppearance(collection, "e", "桂", order, library),
  ).toMatchObject({ stateId: "state:1", motionId: null });
});

test("changing model resets inherited choices even when option IDs overlap, and rejects unavailable choices", () => {
  const collection = newCollection("switch");
  const order = ["a", "b", "c", "d", "e"];
  selectLineModel(collection, "a", "桂", "png");
  selectLineState(collection, "a", "桂", "png", "state:1");
  selectLineMotion(collection, "a", "桂", "png", "float");
  selectLineModel(collection, "b", "桂", "live");
  selectLineState(collection, "c", "桂", "live", "state:1");
  selectLineModel(collection, "d", "桂", "png");
  expect(
    resolveAppearance(collection, "b", "桂", order, library),
  ).toMatchObject({ stateId: null, motionId: null });
  expect(
    resolveAppearance(collection, "c", "桂", order, library),
  ).toMatchObject({ stateId: "state:1", motionId: null });
  expect(
    resolveAppearance(collection, "d", "桂", order, library),
  ).toMatchObject({ stateId: null, motionId: null });
  selectLineState(collection, "d", "桂", "png", "unavailable");
  selectLineMotion(collection, "d", "桂", "png", "unavailable");
  expect(
    resolveAppearance(collection, "e", "桂", order, library),
  ).toMatchObject({ stateId: null, motionId: null });
});

test("the chibi: the default when the saved one is gone; chosen on a line, saved as 「chibi」", () => {
  const chibi = (owner: string): AvatarModel => ({
    ...model(`chibi:0:${owner}`, owner),
    name: "Q版",
    kind: "chibi",
    source: "chibi",
    states: [],
  });
  // As the library does: "chibi" needs its owner; a gone default falls back.
  const library = {
    get: (id: string | null | undefined, owner?: string) =>
      id === "chibi"
        ? owner
          ? chibi(owner)
          : undefined
        : id?.startsWith("chibi:")
          ? chibi(id.split(":").slice(2).join(":"))
          : models.find((model) => model.id === id),
    defaultFor: (owner: string) => chibi(owner),
  };
  const collection = newCollection("one");
  expect(
    resolveAppearance(collection, "a", "桂", ["a", "b"], library),
  ).toMatchObject({ model: { id: "chibi:0:桂" }, source: "character" });
  selectLineModel(collection, "a", "桂", "png");
  selectLineModel(collection, "b", "桂", "chibi:0:桂");
  selectLineState(collection, "b", "桂", "chibi:0:桂", null);
  expect(avatarPreferences(collection).lines.b["桂"]).toEqual({
    modelId: "chibi",
    stateByModel: { chibi: null },
  });
  expect(
    resolveAppearance(collection, "b", "桂", ["a", "b"], library),
  ).toMatchObject({ model: { id: "chibi:0:桂" }, source: "line" });
});
