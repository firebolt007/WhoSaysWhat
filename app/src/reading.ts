import type { Line, ReadingUnit, ReadingView } from "./types";

export function memberIds(line: Line): string[] {
  return line.memberIds ?? [line.id];
}

function unit(members: Line[], kind: ReadingUnit["kind"]): ReadingUnit {
  const first = members[0];
  return {
    kind,
    members,
    line: {
      ...first,
      kind,
      memberIds: members.map((line) => line.id),
      ja: members.map((line) => line.ja).join("\n"),
      zh: [...new Set(members.map((line) => line.zh).filter(Boolean))].join(
        "\n",
      ),
      end: Math.max(...members.map((line) => line.end)),
      speakers: kind === "annotation" ? [] : first.speakers,
    },
  };
}

// The export owns grouping and order. The UI resolves references, never invents
// new persistent group IDs or merges unrelated shared translations.
export function resolveReading(
  view: ReadingView,
  lines: Line[],
): ReadingUnit[] {
  if (view.schema !== "reading/1" || !Array.isArray(view.items))
    throw new Error("阅读视图格式无效");
  const byId = new Map(lines.map((line) => [line.id, line]));
  const seen = new Set<string>();
  const units = view.items.map((item) => {
    if (
      !["dialogue", "annotation"].includes(item.kind) ||
      !Array.isArray(item.members) ||
      !item.members.length
    )
      throw new Error("阅读项格式无效");
    const members = item.members.map((id) => {
      const line = byId.get(id);
      if (!line || seen.has(id) || line.kind !== item.kind)
        throw new Error("阅读项引用缺失、重复或类型不符");
      seen.add(id);
      return line;
    });
    return unit(members, item.kind);
  });
  if (seen.size !== lines.length)
    throw new Error("阅读视图不完整，请重新生成数据");
  return units;
}

// A collection can reuse a group only if ALL its members remain consecutive and
// in the exported order. A partial selection or reordered group stays separate.
export function collectionUnits(
  lines: Line[],
  originals: ReadingUnit[],
): ReadingUnit[] {
  const starts = new Map(originals.map((item) => [item.members[0].id, item]));
  const result: ReadingUnit[] = [];
  for (let i = 0; i < lines.length;) {
    const candidate = starts.get(lines[i].id);
    const members =
      candidate &&
      candidate.members.every(
        (line, offset) => lines[i + offset]?.id === line.id,
      )
        ? lines.slice(i, i + candidate.members.length)
        : [lines[i]];
    result.push(
      unit(
        members,
        members[0].kind === "annotation" ? "annotation" : "dialogue",
      ),
    );
    i += members.length;
  }
  return result;
}

/**
 * Stage mode's playback steps (FRONTEND_DESIGN_V2 §3.6): every dialogue line,
 * and each annotation that text mode keeps out of folds by the default rule
 * (between dialogue with a selected speaker, in one section). Annotations
 * after the last dialogue go to the end screen instead.
 */
export function stageSequence(
  units: ReadingUnit[],
  selected: (line: Line) => boolean,
): { steps: Line[]; trailing: Line[] } {
  const kept = new Set(
    foldContext(units, () => true, selected).flatMap((block) =>
      block.kind === "annotation" ? block.members.map((line) => line.id) : [],
    ),
  );
  const last = units.map((unit) => unit.kind).lastIndexOf("dialogue");
  const steps = units.slice(0, last + 1).flatMap((unit) =>
    unit.kind === "dialogue"
      ? [unit.line]
      : unit.members.filter((line) => kept.has(line.id)),
  );
  return { steps, trailing: units.slice(last + 1).flatMap((u) => u.members) };
}

export type ReaderBlock =
  ReadingUnit | { kind: "context"; units: ReadingUnit[] };
export function foldContext(
  units: ReadingUnit[],
  focused: (line: Line) => boolean,
  selected: (line: Line) => boolean = focused,
  // An annotation that must stay out of any fold (the one being edited).
  pinned: (line: Line) => boolean = () => false,
): ReaderBlock[] {
  const blocks: ReaderBlock[] = [];
  const sameSection = (a: Line, b: Line) =>
    a.scene === b.scene && a.episode === b.episode;
  const append = (item: ReadingUnit, expanded: boolean) => {
    if (expanded) {
      blocks.push(item);
      return;
    }
    const previous = blocks.at(-1);
    const last =
      previous?.kind === "context" ? previous.units.at(-1)?.line : undefined;
    if (previous?.kind === "context" && last && sameSection(last, item.line))
      previous.units.push(item);
    else blocks.push({ kind: "context", units: [item] });
  };
  let before: ReadingUnit | undefined;
  for (let i = 0; i < units.length;) {
    const item = units[i];
    if (item.kind === "dialogue") {
      append(item, focused(item.line));
      before = item;
      i++;
      continue;
    }
    // Treat consecutive annotations together, using the nearest dialogue on each side.
    let end = i + 1;
    while (end < units.length && units[end].kind === "annotation") end++;
    const after = units[end];
    const betweenSelected = Boolean(
      before?.line.speakers.length &&
      after?.line.speakers.length &&
      selected(before.line) &&
      selected(after.line),
    );
    for (; i < end; i++) {
      const annotation = units[i];
      append(
        annotation,
        pinned(annotation.line) ||
          (betweenSelected &&
            sameSection(before!.line, annotation.line) &&
            sameSection(annotation.line, after.line)),
      );
    }
  }
  return blocks;
}
