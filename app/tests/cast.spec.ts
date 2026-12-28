import { expect, test } from "./fixtures";
import {
  addToCast, chooseCollection, expandedCast, normalizeCast, pickerCollections,
  removeFromCast, setMain, shownCast, shownCollectionId, toggleOther,
} from "../src/cast";
import type { CastSettings, Collection } from "../src/types";

const settings = (): CastSettings => ({ cast: [], main: null, collectionId: "orig" });
const available = new Set(["a", "b", "c"]);

test("reader viewpoint follows the visible cast and preserves strip order", () => {
  const data = settings();
  addToCast(data, "a");
  addToCast(data, "b");
  addToCast(data, "a");
  expect(shownCast(data, available).main).toBe("a");
  setMain(data, "b");
  expect(data.cast).toEqual(["a", "b"]);
  expect(shownCast(data, new Set(["a"])).main).toBe("a");
  expect(shownCast(data, available).main).toBe("b");
  removeFromCast(data, "b");
  expect(data.main).toBeNull();
  expect(shownCast(data, available).main).toBe("a");
  setMain(data, "c");
  expect(data.cast).toEqual(["a"]);
});

test("folding leaves the cast intact and changing viewpoint reopens dialogue", () => {
  const data = settings();
  data.cast = ["a", "b", "c"];
  toggleOther(data, "b");
  expect(expandedCast(shownCast(data, available))).toEqual(["a", "c"]);
  expect(data.cast).toEqual(["a", "b", "c"]);
  setMain(data, "b");
  expect(expandedCast(shownCast(data, available))).toEqual(data.cast);
  toggleOther(data, "c");
  toggleOther(data, "c");
  expect(expandedCast(shownCast(data, available))).toEqual(data.cast);
});

test("backstage choices replace the roster once, including on reselect", () => {
  const data = settings();
  const original = { type: "orig", id: "orig" } as Collection;
  const personal = { type: "user", id: "book", lines: ["1", "2"] } as Collection;
  const speakers = (id: string) => id === "1" ? ["b", "a"] : ["a", "hidden"];
  setMain(data, "c");
  expect(pickerCollections(data, [original, personal])).toEqual([original, personal]);
  chooseCollection(data, personal, speakers, available);
  expect(data.cast).toEqual(["b", "a"]);
  expect(data.main).toBeNull();
  removeFromCast(data, "b");
  addToCast(data, "c");
  expect(shownCast(data, available).cast).toEqual(["a", "c"]);
  chooseCollection(data, personal, speakers, available);
  expect(data.cast).toEqual(["b", "a"]);
  chooseCollection(data, original, speakers, available);
  expect(data.cast).toEqual([]);
  data.showGintama = false;
  expect(shownCollectionId(data)).toBeNull();
  expect(pickerCollections(data, [original, personal])).toEqual([personal]);
});

test("loading drops duplicates and unknown members", () => {
  const data = settings();
  data.cast = ["gone", "b", "b", "a"];
  data.main = "gone";
  normalizeCast(data, available);
  expect(data.cast).toEqual(["b", "a"]);
  expect(data.main).toBeNull();
});
