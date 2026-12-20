import { expect, test } from "@playwright/test";
import {
  addedMembers,
  addToCast,
  castIds,
  inCast,
  normalizeCast,
  pickerCollections,
  selectCollection,
  removeFromCast,
  setMain,
  toggleOther,
} from "../src/cast";
import type { CastSettings, Collection } from "../src/types";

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

const collection = (id: string, lines: string[], type: Collection["type"] = "user") =>
  ({ id, type, name: id, lines, notes: {}, display: { ja: true, zh: true, note: false } }) as Collection;
// Each line ID names its speakers, "a+b" is said by a and b.
const speakersOf = (id: string) => id.split("+") as never[];
const everyone = new Set(["a", "b", "c", "d"]);

test("a collection adds its other speakers in order of first appearance", () => {
  const settings = cast("a", ["b"]);
  const diary = collection("diary", ["c", "a+d", "c+b"]);
  const added = addedMembers(settings, diary, speakersOf, everyone);
  expect(added).toEqual(["c", "d"]);
  expect(castIds(settings, added)).toEqual(["a", "b", "c", "d"]);
  expect(inCast(settings, "d", added)).toBe(true);
  expect(addedMembers(settings, diary, speakersOf, new Set(["a", "b", "c"]))).toEqual(["c"]);
  expect(addedMembers(settings, collection("orig", ["c"], "orig"), speakersOf, everyone)).toEqual([]);
  expect(addedMembers(cast(null), diary, speakersOf, everyone)).toEqual([]);
});

test("removing an added member dismisses it until the collection changes", () => {
  const settings = { ...cast("a"), collectionId: "diary" };
  const diary = collection("diary", ["c", "d"]);
  const added = () => addedMembers(settings, diary, speakersOf, everyone);
  toggleOther(settings, "c", added());
  expect(settings.castDismissed).toEqual(["c"]);
  expect(added()).toEqual(["d"]);
  removeFromCast(settings, "d");
  expect(added()).toEqual([]);
  // Adding it again by hand makes it a member chosen by hand.
  toggleOther(settings, "c", added());
  expect(settings).toMatchObject({ others: ["c"], castDismissed: ["d"] });
  // Starring an added member makes it main.
  setMain(settings, "d");
  expect(settings).toMatchObject({ main: "d", others: ["a", "c"], castDismissed: [] });
  settings.castDismissed = ["c"];
  selectCollection(settings, "diary");
  expect(settings.castDismissed).toEqual(["c"]);
  selectCollection(settings, "orig");
  expect(settings.castDismissed).toEqual([]);
});

test("the picker lists collections featuring the cast chosen by hand, the selection and empty ones", () => {
  const collections = [
    collection("orig", [], "orig"),
    collection("pool", ["a"], "pool"),
    collection("withA", ["c", "a"]),
    collection("onlyC", ["c"]),
    collection("empty", []),
    collection("selected", ["d"]),
  ];
  const settings = { ...cast("a", ["b"]), collectionId: "selected" };
  const ids = (s: CastSettings) =>
    pickerCollections(s, collections, speakersOf).map((c) => c.id);
  expect(ids(settings)).toEqual(["orig", "withA", "empty", "selected"]);
  expect(ids(cast(null))).toEqual(["orig", "withA", "onlyC", "empty", "selected"]);
});
