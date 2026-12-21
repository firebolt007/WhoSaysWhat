import { expect, test } from "@playwright/test";
import {
  collectionUnits,
  stageSequence,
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
  // Stage steps: dialogue, plus annotations kept out of folds; the
  // annotations after the last dialogue go to the end screen.
  const ids = (lines: { id: string }[]) => lines.map((l) => l.id);
  const all = stageSequence(units, () => true);
  expect(all.trailing.map((l) => l.id)).toEqual(["end"]);
  const none = stageSequence(units, () => false);
  expect(ids(none.steps)).not.toContain("a");
  expect(none.trailing.map((l) => l.id)).toEqual(["end"]);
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

test("folding keeps annotations inside hidden content and respects section boundaries", () => {
  const units = resolveReading(view, rows);
  const blocks = foldContext(units, () => false);
  expect(blocks.map((block) => block.kind)).toEqual(["context"]);
  expect(
    blocks[0].kind === "context" &&
      blocks[0].units.flatMap((item) => memberIds(item.line)),
  ).toEqual(["a", "j1", "j2", "x", "end"]);
  units[2].line.scene = "S2";
  expect(foldContext(units, () => false).map((block) => block.kind)).toEqual([
    "context",
    "context",
    "context",
  ]);
});

test("situation lines show only between selected canonical dialogue, including consecutive annotations", () => {
  const source = [
    line("before"),
    line("sound1", "annotation"),
    line("sound2", "annotation"),
    line("after"),
  ];
  const reading: ReadingView = {
    ...view,
    items: source.map((item) => ({ kind: item.kind!, members: [item.id] })),
  };
  const units = resolveReading(reading, source);
  expect(foldContext(units, () => true).map((block) => block.kind)).toEqual([
    "dialogue",
    "annotation",
    "annotation",
    "dialogue",
  ]);
  const hidden = foldContext(units, (item) => item.id === "after");
  expect(hidden.map((block) => block.kind)).toEqual(["context", "dialogue"]);
  expect(
    hidden[0].kind === "context" && hidden[0].units.map((item) => item.line.id),
  ).toEqual(["before", "sound1", "sound2"]);
  units[0].line.speakers = [];
  expect(foldContext(units, () => true).map((block) => block.kind)).toEqual([
    "dialogue",
    "context",
    "dialogue",
  ]);
  units[0].line.speakers = ["桂"];
  // Explicit search reveals are distinct from the chosen canonical speaker set.
  expect(
    foldContext(
      units,
      () => true,
      (item) => item.id === "after",
    ).map((block) => block.kind),
  ).toEqual(["dialogue", "context", "dialogue"]);
});

test("stage steps: every dialogue line, and annotations only where text mode keeps them out of folds", () => {
  const source = [
    line("d1"),
    line("between", "annotation"),
    line("d2"),
    line("folded", "annotation"),
    line("unselected"),
    line("d3"),
    line("tail", "annotation"),
  ];
  const units = resolveReading(
    {
      ...view,
      items: source.map((item) => ({ kind: item.kind!, members: [item.id] })),
    },
    source,
  );
  const sequence = stageSequence(units, (item) => item.id !== "unselected");
  expect(sequence.steps.map((l) => l.id)).toEqual([
    "d1",
    "between",
    "d2",
    "unselected",
    "d3",
  ]);
  expect(sequence.trailing.map((l) => l.id)).toEqual(["tail"]);
  // No dialogue at all: nothing to play, the annotations go to the end.
  const notes = units.filter((unit) => unit.kind === "annotation");
  expect(stageSequence(notes, () => true)).toEqual({
    steps: [],
    trailing: notes.flatMap((unit) => unit.members),
  });
});
