import { isGroupId } from "./characters";
import { newId, noteFor, sortedWithCustomAnchors } from "./store";
import type {
  CharacterId,
  Collection,
  CustomLine,
  Line,
  ReaderData,
} from "./types";

// Lines and the collections that list them: plain functions over the saved
// data. They change it in place; callers persist, render and notify.
// These still follow v1 rules where v2 differs (see local/implement_progress.md,
// step 4): removing a line keeps it, and 「台下」 lists the same line.

type LineOf = (id: string) => Line;

/** A line by ID: a self-written line, an original, or a missing placeholder. */
export function resolveLine(
  data: Pick<ReaderData, "userLines">,
  originals: Map<string, Line>,
  id: string,
): Line {
  const custom = data.userLines.find((l) => l.id === id);
  if (custom)
    return {
      id,
      kind: custom.kind,
      ja: custom.ja,
      zh: custom.zh,
      speakers: [...custom.speakerIds],
      start: 0,
      end: 0,
      scene: "自写",
      custom: true,
      source: custom.source,
    };
  return (
    originals.get(id) ?? {
      id,
      ja: "这句台词已不存在",
      zh: "",
      speakers: [],
      start: 0,
      end: 0,
      scene: "",
      missing: true,
    }
  );
}

/** Append lines a collection does not list yet. */
export function addLines(collection: Collection, ids: string[]): void {
  collection.lines = [...new Set([...(collection.lines ?? []), ...ids])];
}
export function removeLines(collection: Collection, ids: string[]): void {
  collection.lines = collection.lines?.filter((id) => !ids.includes(id));
}
/** Move a line before (or after) another; false when nothing moved. */
export function moveLine(
  collection: Collection,
  from: string,
  target: string,
  after = false,
): boolean {
  if (!collection.lines?.includes(from) || from === target) return false;
  const lines = collection.lines.filter((id) => id !== from);
  lines.splice(lines.indexOf(target) + Number(after), 0, from);
  collection.lines = lines;
  return true;
}
/** Original order; self-written lines stay after the line they follow. */
export function sortLines(collection: Collection, lineOf: LineOf): boolean {
  if (!collection.lines) return false;
  collection.lines = sortedWithCustomAnchors(collection.lines, (id) => {
    const line = lineOf(id);
    return (line.episode ?? 99999) * 100000000 + line.start;
  });
  return true;
}

/**
 * Who says a new line in this collection: a pool's owner (a group's members;
 * a group never speaks), otherwise the main character.
 */
export function newLineSpeakers(
  data: Pick<ReaderData, "groups" | "settings">,
  collection: Collection,
): CharacterId[] {
  const owner = collection.owner;
  if (!owner) return data.settings.main ? [data.settings.main] : [];
  if (!isGroupId(owner)) return [owner];
  return [...(data.groups.find((g) => g.id === owner)?.memberIds ?? [])];
}
/** Add an empty self-written line after `after`, or at the end. */
export function insertCustom(
  data: ReaderData,
  collection: Collection,
  after?: string,
): CustomLine {
  const line: CustomLine = {
    id: newId("U"),
    kind: "dialogue",
    speakerIds: newLineSpeakers(data, collection),
    ja: "",
    zh: "",
    source: "custom",
  };
  data.userLines.push(line);
  const index = after
    ? (collection.lines?.indexOf(after) ?? -1) + 1
    : (collection.lines?.length ?? 0);
  collection.lines ??= [];
  collection.lines.splice(index, 0, line.id);
  return line;
}
/** A self-written line with no text and no note in this collection. */
export function isEmptyCustom(
  data: ReaderData,
  collection: Collection,
  id: string,
): boolean {
  const line = data.userLines.find((l) => l.id === id);
  return (
    !!line &&
    !line.ja.trim() &&
    !line.zh.trim() &&
    !noteFor(data, collection, id).trim()
  );
}
/** Drop an empty self-written line; false when it was kept. */
export function removeEmptyCustom(
  data: ReaderData,
  collection: Collection,
  id: string,
): boolean {
  if (!isEmptyCustom(data, collection, id) || !collection.lines?.includes(id))
    return false;
  removeLines(collection, [id]);
  // Keep a custom line if another collection still references it.
  if (!data.collections.some((c) => c.lines?.includes(id)))
    data.userLines = data.userLines.filter((l) => l.id !== id);
  return true;
}

/** Each line paired with the off-stage list of every speaker that has one. */
export function poolTargets(
  data: Pick<ReaderData, "collections">,
  ids: string[],
  lineOf: LineOf,
): { pool: Collection; id: string }[] {
  return ids.flatMap((id) =>
    lineOf(id).speakers.flatMap((speaker) => {
      const pool = data.collections.find(
        (c) => c.type === "pool" && c.owner === speaker,
      );
      return pool ? [{ pool, id }] : [];
    }),
  );
}
export function inPools(
  data: Pick<ReaderData, "collections">,
  ids: string[],
  lineOf: LineOf,
): boolean {
  const targets = poolTargets(data, ids, lineOf);
  return (
    targets.length > 0 &&
    targets.every(({ pool, id }) => pool.lines?.includes(id))
  );
}
/**
 * 「台下」: add the lines to their speakers' off-stage lists, or remove them
 * when every one is listed already.
 */
export function togglePools(
  data: Pick<ReaderData, "collections">,
  ids: string[],
  lineOf: LineOf,
): { removed: boolean; targets: number } {
  const targets = poolTargets(data, ids, lineOf);
  const removed = inPools(data, ids, lineOf);
  for (const { pool, id } of targets)
    pool.lines = removed
      ? pool.lines?.filter((item) => item !== id)
      : [...new Set([...(pool.lines ?? []), id])];
  return { removed, targets: targets.length };
}
