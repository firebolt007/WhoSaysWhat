import { expect, test } from "@playwright/test";
import {
  emotionFor,
  initialData,
  noteFor,
  sortedWithCustomAnchors,
  validateData,
} from "../src/store";

test("inheritance distinguishes absence, explicit none, and empty note", () => {
  const data = initialData([
    {
      id: "gintama:katsura",
      name: "桂",
      aliases: [],
      color: "#123456",
      defaultModelId: "chibi",
      lineCount: 1,
      episodes: [1],
    },
  ]);
  const original = data.collections[0],
    pool = data.collections[1];
  original.emotions.line = "happy";
  original.notes.line = "original";
  expect(emotionFor(data, pool, "line")).toBe("happy");
  expect(noteFor(data, pool, "line")).toBe("original");
  pool.emotions.line = "none";
  pool.notes.line = "";
  expect(emotionFor(data, pool, "line")).toBe("none");
  expect(noteFor(data, pool, "line")).toBe("");
  expect(original.emotions.line).toBe("happy");
});
test("sorting keeps custom lines attached to their preceding original", () => {
  expect(
    sortedWithCustomAnchors(["U_first", "b", "U_b", "a", "U_a"], (id) =>
      id === "a" ? 1 : 2,
    ),
  ).toEqual(["U_first", "a", "U_a", "b", "U_b"]);
});
test("import validation rejects invalid emotions, duplicate IDs and prototype keys", () => {
  const data = initialData([]);
  data.collections[0].emotions.line = "invalid" as "happy";
  expect(() => validateData(data)).toThrow();
  const duplicate = initialData([]);
  duplicate.collections.push(duplicate.collections[0]);
  expect(() => validateData(duplicate)).toThrow();
  const unsafe = JSON.parse('{"version":1,"__proto__":{}}');
  expect(() => validateData(unsafe)).toThrow();
  expect(validateData(initialData([])).version).toBe(1);
});
