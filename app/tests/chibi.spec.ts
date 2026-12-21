import { expect, test } from "@playwright/test";
import {
  CHIBI,
  chibiId,
  chibiLook,
  chibiOwner,
  isChibiId,
  storedModelId,
} from "../src/chibi/id";

test("each character's chibi has its own in-memory ID; saved data spells every one 「chibi」", () => {
  const katsura = chibiLook({ color: "#2f556b", chibi: { base: "elizabeth" } });
  const sakura = chibiLook({ color: "#d94932" });
  expect(sakura).toEqual({ base: "stick", color: "#d94932" });
  const a = chibiId("gintama:katsura", katsura);
  const b = chibiId("ch_1", sakura);
  expect(a).not.toBe(b);
  expect(chibiId("gintama:katsura", katsura)).toBe(a);
  // A new colour is a new ID, so every cache and canvas redraws.
  expect(chibiId("ch_1", { ...sakura, color: "#5d9b4a" })).not.toBe(b);
  // Owners with colons are read back whole.
  expect(chibiOwner(a)).toBe("gintama:katsura");
  expect(chibiOwner(b)).toBe("ch_1");
  expect(isChibiId(a) && isChibiId(CHIBI)).toBe(true);
  expect(isChibiId("site:katsura:portrait")).toBe(false);
  expect(storedModelId(a)).toBe("chibi");
  expect(storedModelId("site:katsura:portrait")).toBe("site:katsura:portrait");
});
