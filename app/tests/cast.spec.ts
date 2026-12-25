import { expect, test } from "./fixtures";
import {
  addedMembers,
  addToCast,
  castIds,
  gintamaShown,
  inCast,
  normalizeCast,
  pickerCollections,
  selectCollection,
  removeFromCast,
  setMain,
  shownCast,
  shownCollectionId,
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

test("「属性关闭」: the shown cast leaves built-ins out; the saved cast stays", () => {
  // "a" and "b" are built-ins, hidden while off; "me" is the user's own.
  const settings = { ...cast("a", ["b", "me"]), showGintama: false };
  const shown = new Set(["me"]);
  const view = shownCast(settings, shown);
  expect(view.main).toBe("me");
  expect(castIds(view)).toEqual(["me"]);
  expect(settings.main).toBe("a");
  expect(settings.others).toEqual(["b", "me"]);
  // Nothing of the user's own: no main, so 开始！ waits.
  expect(shownCast(cast("a", ["b"]), shown).main).toBeNull();
  // Adding one while off: the saved main stays and comes back with 属性开启.
  const empty = cast("a", ["b"]);
  addToCast(empty, "me");
  expect(shownCast(empty, shown).main).toBe("me");
  expect(castIds(empty)).toEqual(["a", "b", "me"]);
});

test("「属性关闭」: the original leaves the picker and the selection", () => {
  const collections = [collection("orig", [], "orig"), collection("mine", ["me"])];
  const off = { ...cast(null), showGintama: false };
  expect(gintamaShown(off)).toBe(false);
  expect(pickerCollections(off, collections, speakersOf).map((c) => c.id)).toEqual(["mine"]);
  expect(shownCollectionId(off)).toBeNull();
  expect(off.collectionId).toBe("orig");
  expect(shownCollectionId({ ...off, collectionId: "mine" })).toBe("mine");
  expect(shownCollectionId(cast(null))).toBe("orig");
});
