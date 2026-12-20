import { expect, test } from "@playwright/test";
import {
  addToCast,
  castIds,
  normalizeCast,
  removeFromCast,
  setMain,
  toggleOther,
} from "../src/cast";
import type { CastSettings } from "../src/types";

const cast = (main: string | null, others: string[] = []): CastSettings => ({
  main,
  others,
  collectionId: "orig",
  castDismissed: [],
});

test("the first character added to an empty cast becomes main", () => {
  const settings = cast(null);
  addToCast(settings, "a");
  addToCast(settings, "b");
  addToCast(settings, "b");
  expect(castIds(settings)).toEqual(["a", "b"]);
  expect(settings.main).toBe("a");
});

test("starring another member keeps the previous main in the cast", () => {
  const settings = cast("a", ["b", "c"]);
  setMain(settings, "c");
  expect(castIds(settings)).toEqual(["c", "a", "b"]);
  setMain(settings, "d");
  expect(castIds(settings)).toEqual(["d", "c", "a", "b"]);
});

test("when main leaves, the first other takes over; an empty cast has no main", () => {
  const settings = cast("a", ["b", "c"]);
  removeFromCast(settings, "a");
  expect(castIds(settings)).toEqual(["b", "c"]);
  toggleOther(settings, "c");
  toggleOther(settings, "b");
  expect(settings.main).toBeNull();
  expect(castIds(settings)).toEqual([]);
});

test("choosing a dismissed member again clears the dismissal", () => {
  const settings = { ...cast("a"), castDismissed: ["b"] };
  addToCast(settings, "b");
  expect(settings.castDismissed).toEqual([]);
  expect(castIds(settings)).toEqual(["a", "b"]);
});

test("normalizing drops unknown and duplicate IDs and refills main", () => {
  const settings = {
    ...cast("gone", ["b", "b", "gone", "c"]),
    castDismissed: ["gone", "c", "c"],
  };
  normalizeCast(settings, new Set(["b", "c"]));
  expect(castIds(settings)).toEqual(["b", "c"]);
  expect(settings.castDismissed).toEqual(["c"]);
});
