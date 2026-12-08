import { expect, test } from "@playwright/test";
import {
  collectionUnits,
  dialogueSteps,
  foldContext,
  memberIds,
  resolveReading,
} from "../src/reading";
import type { Line, ReadingView } from "../src/types";

const line = (
  id: string,
  kind: "dialogue" | "annotation" = "dialogue",
): Line => ({
  id,
  kind,
  ja: id,
  zh: kind === "dialogue" ? "共享中文" : "",
  speakers: kind === "dialogue" ? ["桂"] : [],
  start: 1000,
  end: 2000,
  scene: "S1",
  episode: 1,
});
const rows = [
  line("a", "annotation"),
  line("j1"),
  line("j2"),
  line("x"),
  line("end", "annotation"),
];
const view: ReadingView = {
  schema: "reading/1",
  schema_version: 1,
  episode: 1,
  lines_sha256: "test",
  items: [
    { kind: "annotation", members: ["a"] },
    { kind: "dialogue", members: ["j1", "j2"] },
    { kind: "dialogue", members: ["x"] },
    { kind: "annotation", members: ["end"] },
  ],
};

test("reading items resolve complete UUID membership and combine Japanese once", () => {
  const units = resolveReading(view, rows);
  expect(units[1].line.ja).toBe("j1\nj2");
  expect(units[1].line.zh).toBe("共享中文");
  expect(memberIds(units[1].line)).toEqual(["j1", "j2"]);
  const sequence = dialogueSteps(units);
  expect(sequence.steps).toHaveLength(2);
  expect(sequence.steps[0].annotations.map((l) => l.id)).toEqual(["a"]);
  expect(sequence.steps[1].annotations).toEqual([]);
  expect(sequence.trailing.map((l) => l.id)).toEqual(["end"]);
});

test("incomplete, duplicate, dangling and wrong-kind reading references fail", () => {
  for (const items of [
    view.items.slice(1),
    [...view.items, view.items[0]],
    [{ kind: "dialogue", members: ["gone"] }],
    [{ kind: "dialogue", members: ["a"] }],
  ]) {
    expect(() =>
      resolveReading({ ...view, items } as ReadingView, rows),
    ).toThrow();
  }
});

test("partial and reordered collection groups never pull extra members into a collection", () => {
  const units = resolveReading(view, rows);
  expect(collectionUnits([rows[1], rows[2]], units)).toHaveLength(1);
  expect(collectionUnits([rows[1]], units)[0].line.ja).toBe("j1");
  expect(
    collectionUnits([rows[2], rows[1]], units).map((u) => u.line.ja),
  ).toEqual(["j2", "j1"]);
});

test("folding preserves annotations, leading/trailing context and section boundaries", () => {
  const units = resolveReading(view, rows);
  const blocks = foldContext(units, () => false);
  expect(blocks.map((b) => b.kind)).toEqual([
    "annotation",
    "context",
    "annotation",
  ]);
  expect(blocks[1].kind === "context" && blocks[1].units).toHaveLength(2);
  units[2].line.scene = "S2";
  expect(foldContext(units, () => false).map((b) => b.kind)).toEqual([
    "annotation",
    "context",
    "context",
    "annotation",
  ]);
});
