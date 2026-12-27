import { avatarPreferences } from "./avatar/appearance";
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
// One owner per line (doc/READER_DATA_V2.md): adding a line to a collection
// or to an off-stage list copies it, and removing a line deletes it.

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
      // A copy of an original line keeps its place in the original.
      episode: custom.origin?.episode,
      start: custom.origin?.start_ms ?? 0,
      end: custom.origin?.end_ms ?? 0,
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

/**
 * 「＋台词集」: append a copy of each dialogue line to a personal collection
 * (doc/READER_DATA_V2.md, "Copying dialogue"). A copy of an original line is
 * 「动画原作」 and keeps the line's place in `origin`; a self-written line is
 * copied as it is. The note and model settings in `source` come along.
 * Returns the new line IDs.
 */
export function copyLines(
  data: ReaderData,
  source: Collection,
  target: Collection,
  ids: string[],
  lineOf: LineOf,
): string[] {
  const copies: string[] = [];
  for (const id of ids) {
    const line = lineOf(id);
    if (line.missing || line.kind === "annotation") continue;
    const copy = copyOf(data, id, lineOf);
    data.userLines.push(copy);
    const note = noteFor(data, source, id);
    if (note) target.notes[copy.id] = note;
    const looks = source.avatars?.lines[id];
    if (looks) avatarPreferences(target).lines[copy.id] = structuredClone(looks);
    copies.push(copy.id);
  }
  target.lines = [...(target.lines ?? []), ...copies];
  return copies;
}
/**
 * A new, independent copy of a line (not yet stored). An original becomes
 * 「动画原作」 and keeps its place in `origin`; a self-written line is copied as
 * it is, origin included.
 */
function copyOf(
  data: Pick<ReaderData, "userLines">,
  id: string,
  lineOf: LineOf,
): CustomLine {
  const custom = data.userLines.find((l) => l.id === id);
  if (custom) return { ...structuredClone(custom), id: newId("U"), copiedFrom: id };
  const line = lineOf(id);
  return {
    id: newId("U"),
    kind: "dialogue",
    speakerIds: [...line.speakers],
    ja: line.ja,
    zh: line.zh,
    source: "anime",
    ...(line.episode !== undefined && {
      origin: {
        uuid: line.id,
        episode: line.episode,
        start_ms: line.start,
        end_ms: line.end,
      },
    }),
    copiedFrom: id,
  };
}
/**
 * Remove lines from a collection, with their notes and model settings there.
 * A self-written line is deleted, since the collection owns it (older data
 * listing one line in two collections keeps it for the other).
 */
export function removeLines(
  data: ReaderData,
  collection: Collection,
  ids: string[],
): void {
  const gone = new Set(ids);
  collection.lines = collection.lines?.filter((id) => !gone.has(id));
  for (const id of gone) {
    delete collection.notes[id];
    delete collection.avatars?.lines[id];
  }
  data.userLines = data.userLines.filter(
    (line) =>
      !gone.has(line.id) ||
      data.collections.some((c) => c.lines?.includes(line.id)),
  );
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
/**
 * 「按原作排序」: lines with a place in the original by episode and time; the
 * others stay after the line before them.
 */
export function sortLines(collection: Collection, lineOf: LineOf): boolean {
  if (!collection.lines) return false;
  collection.lines = sortedWithCustomAnchors(collection.lines, (id) => {
    const line = lineOf(id);
    return line.episode === undefined
      ? undefined
      : line.episode * 100000000 + line.start;
  });
  return true;
}

/**
 * Who says a new line in this collection: a pool's owner; in a group's pool
 * one member (a group never speaks), the one after whoever says the line
 * above (`after`), so the members take turns, the first member for the
 * first line (CHARACTER_PAGE_V2 "Group lines"); otherwise the main character.
 */
export function newLineSpeakers(
  data: Pick<ReaderData, "groups" | "settings" | "userLines">,
  collection: Collection,
  after?: string,
): CharacterId[] {
  const owner = collection.owner;
  if (!owner) {
    const main = data.settings.main ?? data.settings.cast[0];
    return main ? [main] : [];
  }
  if (!isGroupId(owner)) return [owner];
  const members = data.groups.find((g) => g.id === owner)?.memberIds ?? [];
  const above = after ? data.userLines.find((l) => l.id === after)?.speakerIds[0] : undefined;
  const next = members[(members.indexOf(above as CharacterId) + 1) % members.length];
  return next ? [next] : [];
}
/**
 * A new line's speaker in the reader (FRONTEND_DESIGN_V2 §3.5): the other
 * party to the previous dialogue line. After the main character, the most
 * recent other speaker, else the first other cast member; otherwise main.
 * `cast` is main first, in strip order.
 */
export function defaultSpeakers(
  before: readonly Line[],
  cast: readonly CharacterId[],
): CharacterId[] {
  const [main, ...others] = cast;
  if (!main) return [];
  const dialogue = before.filter((line) => line.kind !== "annotation");
  if (!dialogue.at(-1)?.speakers.includes(main)) return [main];
  const other =
    dialogue
      .flatMap((line) => line.speakers)
      .reverse()
      .find((id) => id !== main) ?? others[0];
  return [other ?? main];
}
/** Add an empty self-written line after `after`, or at the end. */
export function insertCustom(
  data: ReaderData,
  collection: Collection,
  after?: string,
  speakerIds: CharacterId[] = newLineSpeakers(data, collection, after),
): CustomLine {
  const line: CustomLine = {
    id: newId("U"),
    kind: "dialogue",
    speakerIds,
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
/** 「台词 | 注记」: an annotation has no speaker; dialogue gets `speakers`. */
export function setKind(
  data: Pick<ReaderData, "userLines">,
  id: string,
  kind: CustomLine["kind"],
  speakers: CharacterId[] = [],
): void {
  const line = data.userLines.find((l) => l.id === id);
  if (!line) return;
  line.kind = kind;
  line.speakerIds = kind === "annotation" ? [] : [...speakers];
}
/** A speaker chip: one character, or [] for 「?」 (未标注). */
export function setSpeakers(
  data: Pick<ReaderData, "userLines">,
  id: string,
  speakers: CharacterId[],
): void {
  const line = data.userLines.find((l) => l.id === id);
  if (line?.kind === "dialogue") line.speakerIds = [...speakers];
}
/**
 * Tab in an empty line: the main character, then the other cast members,
 * then 注记, then main again (FRONTEND_DESIGN_V2 §3.5).
 */
export function nextSpeaker(
  line: Pick<CustomLine, "kind" | "speakerIds">,
  cast: readonly CharacterId[],
): { kind: CustomLine["kind"]; speakerIds: CharacterId[] } {
  const steps = [
    ...cast.map((id) => ({ kind: "dialogue" as const, speakerIds: [id] })),
    { kind: "annotation" as const, speakerIds: [] },
  ];
  const index =
    line.kind === "annotation"
      ? steps.length - 1
      : line.speakerIds.length === 1
        ? cast.indexOf(line.speakerIds[0])
        : -1;
  return steps[(index + 1) % steps.length];
}
/** Speaker chips: the cast in strip order, then everyone else. */
export function speakerChoices<T extends { id: CharacterId }>(
  characters: readonly T[],
  cast: readonly CharacterId[],
): T[] {
  const inCast = cast.flatMap((id) => characters.filter((c) => c.id === id));
  return [...inCast, ...characters.filter((c) => !cast.includes(c.id))];
}
export type Field = "ja" | "zh" | "note";
/**
 * Write a field while editing: the text of a self-written line, or a line's
 * note in this collection (an empty note is dropped).
 */
export function setField(
  data: ReaderData,
  collection: Collection,
  id: string,
  field: Field,
  value: string,
): void {
  if (field === "note") {
    if (value) collection.notes[id] = value;
    else delete collection.notes[id];
    return;
  }
  const line = data.userLines.find((l) => l.id === id);
  if (line) line[field] = value;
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
  removeLines(data, collection, [id]);
  return true;
}

/** Each dialogue line paired with the off-stage list of every speaker that has one. */
export function poolTargets(
  data: Pick<ReaderData, "collections">,
  ids: string[],
  lineOf: LineOf,
): { pool: Collection; id: string }[] {
  return ids.flatMap((id) => {
    const line = lineOf(id);
    if (line.missing || line.kind === "annotation") return [];
    return line.speakers.flatMap((speaker) => {
      const pool = data.collections.find(
        (c) => c.type === "pool" && c.owner === speaker,
      );
      return pool ? [{ pool, id }] : [];
    });
  });
}
/** The copies of a line in an off-stage list. */
function copiesIn(
  data: Pick<ReaderData, "userLines">,
  pool: Collection,
  id: string,
): string[] {
  return (pool.lines ?? []).filter(
    (item) =>
      data.userLines.find((line) => line.id === item)?.copiedFrom === id,
  );
}
/** 「从台下移除」 applies: every line has a copy in every speaker's list. */
export function inPools(
  data: Pick<ReaderData, "collections" | "userLines">,
  ids: string[],
  lineOf: LineOf,
): boolean {
  const targets = poolTargets(data, ids, lineOf);
  return (
    targets.length > 0 &&
    targets.every(({ pool, id }) => copiesIn(data, pool, id).length > 0)
  );
}
/**
 * 「台下」: copy each line into the off-stage list of every speaker that lacks
 * one, without its note or model settings (the card shows neither).
 * 「从台下移除」, when every line is there already: delete those copies.
 * Returns whether copies were removed, and how many lines had a list.
 */
export function togglePools(
  data: ReaderData,
  ids: string[],
  lineOf: LineOf,
): { removed: boolean; placed: number } {
  const targets = poolTargets(data, ids, lineOf);
  const removed = inPools(data, ids, lineOf);
  for (const { pool, id } of targets) {
    const copies = copiesIn(data, pool, id);
    if (removed) removeLines(data, pool, copies);
    else if (!copies.length) {
      const copy = copyOf(data, id, lineOf);
      data.userLines.push(copy);
      pool.lines = [...(pool.lines ?? []), copy.id];
    }
  }
  return { removed, placed: new Set(targets.map((t) => t.id)).size };
}
