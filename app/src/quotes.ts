import { gintamaShown } from "./cast";
import type { Archive } from "./data";
import { offStagePool } from "./store";
import type { CharacterId, CustomLine, GroupId, Line, ReaderData, ReadingUnit } from "./types";

interface QuoteText {
  id: string;
  speaker: CharacterId;
  ja: string;
  zh: string;
}

type OriginalQuote = QuoteText & {
  source: "original";
  episode: number;
  start: number;
  memberIds: string[];
};
type CollectionQuote = QuoteText & { source: "collection"; collectionId: string };
type PoolQuote = QuoteText & { source: "pool"; copiedFrom?: string };
export type ReaderQuote = OriginalQuote | CollectionQuote;
export type Quote = ReaderQuote | PoolQuote;
export type QuoteSource = Quote["source"];

type QuoteArchive = Pick<Archive, "characterLines" | "lineSpeakers" | "load" | "reading">;
type Random = () => number;

const originalSpeakers = new Set(["gintama:takasugi", "gintama:katsura"]);
const historyLength = 5;

/** The index can rule out shared subtitles before loading an episode. */
function indexedSolo(archive: QuoteArchive, speaker: CharacterId, uuid: string): boolean {
  const speakers = archive.lineSpeakers.get(uuid);
  return speakers?.length === 1 && speakers[0] === speaker;
}

function pick<T>(items: readonly T[], random: Random): T {
  return items[Math.floor(random() * items.length)]!;
}

/** A pool copy can match its immediate source. Never follow the copy chain. */
function quoteIds(quote: Quote): string[] {
  if (quote.source === "original") return quote.memberIds;
  if (quote.source === "pool" && quote.copiedFrom) return [quote.id, quote.copiedFrom];
  return [quote.id];
}

/** Relax the oldest exclusions first for a character with very few lines. */
function available<T>(
  items: readonly T[],
  recent: readonly Quote[],
  ids: (item: T) => string[],
): readonly T[] {
  for (let i = 0; i < recent.length; i++) {
    const seen = new Set(recent.slice(i).flatMap(quoteIds));
    const remaining = items.filter((item) => !ids(item).some((id) => seen.has(id)));
    if (remaining.length) return remaining;
  }
  return items;
}

interface CollectionEntry {
  collectionId: string;
  lineId: string;
  /** Short enough for a bubble (`fits`) when indexed. */
  short: boolean;
}

function hasDialogue(line: CustomLine): boolean {
  return line.kind === "dialogue" && !!(line.ja.trim() || line.zh.trim());
}

/** A backstage bubble's line: Japanese and Chinese each at most this many
 * characters, about two rows of the 240px bubble. The answer book has no limit. */
export const BUBBLE_LENGTH = 24;
export function fits({ ja, zh }: { ja: string; zh: string }): boolean {
  const length = (text: string) => [...text.replace(/\s/g, "")].length;
  return length(ja) <= BUBBLE_LENGTH && length(zh) <= BUBBLE_LENGTH;
}

/** One entry per personal dialogue line, regardless of the selected collection.
 * Only user characters participate. Original subtitle filters don't apply. */
export function buildCollectionIndex(data: ReaderData): Map<CharacterId, CollectionEntry[]> {
  const index = new Map<CharacterId, CollectionEntry[]>();
  for (const user of data.userCharacters) index.set(user.id, []);
  const lines = new Map(data.userLines.map((line) => [line.id, line]));
  for (const collection of data.collections) {
    if (collection.type !== "user") continue;
    for (const lineId of collection.lines ?? []) {
      const line = lines.get(lineId);
      if (!line || !hasDialogue(line) || line.speakerIds.length !== 1) continue;
      index.get(line.speakerIds[0])?.push({ collectionId: collection.id, lineId, short: fits(line) });
    }
  }
  return index;
}

/** A bubble's draw (`short`) takes only the short entries; none: undefined. */
function drawCollection(entries: CollectionEntry[], recent: Quote[], random: Random, short = false) {
  const choices = short ? entries.filter((entry) => entry.short) : entries;
  if (!choices.length) return;
  return pick(available(choices, recent, (entry) => [entry.lineId]), random);
}

/** Resolve the buffered IDs against today's text, owner and speaker. */
function collectionQuote(
  data: ReaderData,
  speaker: CharacterId,
  entry: Pick<CollectionEntry, "collectionId" | "lineId">,
  short = false,
): CollectionQuote | undefined {
  const { collectionId, lineId } = entry;
  if (!data.userCharacters.some((c) => c.id === speaker)) return;
  const collection = data.collections.find((c) => c.id === collectionId);
  if (collection?.type !== "user" || !collection.lines?.includes(lineId)) return;
  const line = data.userLines.find((l) => l.id === lineId);
  if (!line || !hasDialogue(line) || line.speakerIds.length !== 1 || line.speakerIds[0] !== speaker)
    return;
  // Edited since it was indexed: a bubble still takes only a short line.
  if (short && !fits(line)) return;
  return { id: lineId, speaker, source: "collection", collectionId, ja: line.ja, zh: line.zh };
}

/** The off-stage list's lines: a group's scripts are never said at random. */
function poolLineIds(data: ReaderData, owner: CharacterId | GroupId) {
  return offStagePool(data, owner)?.lines;
}

/** Read the current pool on every draw, including after edits, undo or import.
 * The pool only speaks in bubbles, so its lines are short ones (`fits`). */
function poolQuotes(data: ReaderData, speaker: CharacterId, group?: GroupId): PoolQuote[] {
  const ids = poolLineIds(data, group ?? speaker);
  if (!ids?.length) return [];
  const lines = new Map(data.userLines.map((line) => [line.id, line]));
  return ids.flatMap((id): PoolQuote[] => {
    const line = lines.get(id);
    if (!line || !hasDialogue(line) || !fits(line) || (group && !line.speakerIds.includes(speaker)))
      return [];
    const { ja, zh, copiedFrom } = line;
    return [{ id, speaker, source: "pool", ja, zh, copiedFrom }];
  });
}

type Prepared =
  | { source: "original"; pending: Promise<OriginalQuote | undefined> }
  | { source: "collection"; entry: CollectionEntry };

interface SpeakerState {
  recent: Quote[];
  next?: Prepared;
  request: number;
}

/** One automatic line per speaker. The archive owns the episode cache. */
export class QuoteLibrary {
  private states = new Map<CharacterId, SpeakerState>();
  private index?: { data: ReaderData; entries: Map<CharacterId, CollectionEntry[]> };

  constructor(
    private archive: QuoteArchive,
    private getData: () => ReaderData,
    private random: Random = Math.random,
  ) {}

  /** Originals were resolved at draw time. A personal line may have changed since. */
  readerTarget(quote: ReaderQuote) {
    if (quote.source === "original")
      return { collectionId: "orig", lineId: quote.id, episode: quote.episode };
    const entry = { collectionId: quote.collectionId, lineId: quote.id };
    if (collectionQuote(this.getData(), quote.speaker, entry)) return entry;
  }

  private state(id: CharacterId): SpeakerState {
    let state = this.states.get(id);
    if (!state) {
      state = { recent: [], request: 0 };
      this.states.set(id, state);
    }
    return state;
  }

  /** Saved edits invalidate the index. Buffered IDs are rechecked at use. */
  invalidateCollections(): void {
    this.index = undefined;
  }

  private collectionEntries(data: ReaderData, id: CharacterId) {
    if (this.index?.data !== data) this.index = { data, entries: buildCollectionIndex(data) };
    return this.index.entries.get(id);
  }

  /**
   * Possible sources for a name slip: the original for 桂 and 高杉, personal
   * collections for a user character. Never 台下台词. No random draw,
   * preload or episode fetch.
   */
  canAnswer(id: CharacterId): boolean {
    const data = this.getData();
    if (originalSpeakers.has(id)) {
      if (!gintamaShown(data.settings) || data.hiddenBuiltins.includes(id)) return false;
      return !!this.archive.characterLines
        .get(id)
        ?.some(({ uuid }) => indexedSolo(this.archive, id, uuid));
    }
    return !!this.collectionEntries(data, id)?.length;
  }

  /** Draw speakers uniformly without replacement, stopping at the first usable line. */
  async drawAnswer(ids: readonly CharacterId[]): Promise<ReaderQuote | undefined> {
    const visit = this.states;
    const remaining = [...new Set(ids)];
    while (remaining.length) {
      const index = remaining.length === 1 ? 0 : Math.floor(this.random() * remaining.length);
      const [id] = remaining.splice(index, 1);
      if (!this.canAnswer(id)) continue;
      const quote = await this.answer(id);
      if (this.states !== visit) return; // Don't try another speaker after leaving home.
      if (quote) return quote;
    }
  }

  /**
   * The answer book's line: the original or a personal collection, any
   * length, drawn now. It skips the bubbles' buffer, but counts as recent.
   */
  private async answer(id: CharacterId): Promise<ReaderQuote | undefined> {
    const state = this.state(id);
    const data = this.getData();
    let quote: ReaderQuote | undefined;
    if (originalSpeakers.has(id)) {
      quote = await drawOriginal(this.archive, id, this.random, state.recent);
    } else {
      const entries = this.collectionEntries(data, id);
      const entry = entries?.length ? drawCollection(entries, state.recent, this.random) : undefined;
      if (entry) quote = collectionQuote(data, id, entry);
    }
    if (quote) {
      this.remember(state, quote);
      this.skipBuffered(state, quote);
    }
    return quote;
  }

  /** The bubbles' buffered line, when the book has just said it: draw another. */
  private skipBuffered(state: SpeakerState, quote: ReaderQuote): void {
    const next = state.next;
    if (!next) return;
    const { speaker, id } = quote;
    if (next.source === "collection") {
      if (next.entry.lineId === id) state.next = this.drawAutomatic(speaker, state);
      return;
    }
    next.pending = next.pending.then((line) => {
      if (this.states.get(speaker) !== state || line?.id !== id) return line;
      return drawOriginal(this.archive, speaker, this.random, state.recent, true);
    });
  }

  /** The bubbles' next automatic line, short (`fits`). */
  private drawAutomatic(id: CharacterId, state: SpeakerState): Prepared | undefined {
    if (originalSpeakers.has(id)) {
      if (!this.archive.characterLines.get(id)?.length) return;
      return {
        source: "original",
        pending: drawOriginal(this.archive, id, this.random, state.recent, true),
      };
    }
    const entries = this.collectionEntries(this.getData(), id);
    const entry = entries?.length ? drawCollection(entries, state.recent, this.random, true) : undefined;
    return entry && { source: "collection", entry };
  }

  private readCollection(id: CharacterId, state: SpeakerState, entry: CollectionEntry) {
    const data = this.getData();
    const quote = collectionQuote(data, id, entry, true);
    if (quote) return quote;
    // The collection, speaker or line changed while this entry was buffered.
    this.invalidateCollections();
    const replacement = this.drawAutomatic(id, state);
    if (replacement?.source === "collection")
      return collectionQuote(data, id, replacement.entry, true);
  }

  private remember(state: SpeakerState, quote: Quote): void {
    state.recent = [...state.recent, quote].slice(-historyLength);
    const next = state.next;
    if (quote.source !== "pool" || !quote.copiedFrom || !next) return;
    // A copy may have been spoken since its source was buffered. If the
    // episode is still loading, the next click must await the checked result.
    const { speaker, copiedFrom } = quote;
    if (next.source === "collection") {
      if (next.entry.lineId === copiedFrom) state.next = this.drawAutomatic(speaker, state);
    } else {
      next.pending = next.pending.then((line) => {
        if (this.states.get(speaker) !== state || !line?.memberIds.includes(copiedFrom)) return line;
        return drawOriginal(this.archive, speaker, this.random, state.recent, true);
      });
    }
  }

  /** Preload visible figures. Every speaker keeps their buffer until the visit ends. */
  prepare(ids: readonly CharacterId[]): void {
    for (const id of ids) {
      const state = this.state(id);
      state.next ??= this.drawAutomatic(id, state);
    }
  }

  clear(): void {
    this.states = new Map();
    this.invalidateCollections();
  }

  /**
   * A backstage bubble's line (the home page, the floating window): its
   * automatic source and its 台下台词, short lines only (`fits`).
   */
  async draw(
    id: CharacterId,
    source: QuoteSource | "both" = "both",
    group?: GroupId,
  ): Promise<Quote | undefined> {
    const state = this.state(id);
    const request = ++state.request;
    const automatic = originalSpeakers.has(id) ? "original" : "collection";
    const useAutomatic = source === "both" || source === automatic;
    const usePool = source === "both" || source === "pool";
    // In a meeting, prefer this member's group lines and keep their personal buffer.
    if (group && usePool) {
      const lines = poolQuotes(this.getData(), id, group);
      if (lines.length) {
        const quote = pick(available(lines, state.recent, quoteIds), this.random);
        this.remember(state, quote);
        return quote;
      }
    }
    let pool = usePool ? poolQuotes(this.getData(), id) : [];
    if (useAutomatic) state.next ??= this.drawAutomatic(id, state);
    let quote: Quote | undefined;
    // Choose a source before a line so a large collection never drowns out a small pool.
    if (useAutomatic && state.next && (!pool.length || this.random() < 0.5)) {
      const next = state.next;
      if (next.source === "original") {
        quote = await next.pending;
        if (this.states.get(id) !== state || state.request !== request) return;
        if (!quote && usePool) pool = poolQuotes(this.getData(), id);
      } else {
        quote = this.readCollection(id, state, next.entry);
      }
      state.next = undefined;
    }
    if (!quote && pool.length) quote = pick(available(pool, state.recent, quoteIds), this.random);
    if (quote) this.remember(state, quote);
    if (useAutomatic) state.next ??= this.drawAutomatic(id, state);
    return quote;
  }
}

function solo(unit: ReadingUnit, speaker: CharacterId, episode: Line[]): boolean {
  return unit.members.every((m) =>
    m.speakers.length === 1 && m.speakers[0] === speaker && !m.otherSpeakers?.length &&
    // A shared translation may include a reply in a separate reading unit.
    (!m.group || !episode.some((line) => line.group === m.group && !unit.members.includes(line))),
  );
}

// Japanese ー lengthens a vowel (リーダー). It isn't a continuation dash.
function continues(line: Line): boolean {
  return /[\p{Dash_Punctuation}−][\s」』”’）)]*$/u.test(line.ja.trim() || line.zh);
}

/** Match whole utterances only. Keep short replies and speech after a laugh.
 * Normalize kana for matching without touching the displayed subtitle. */
function onlySounds(line: Line): boolean {
  const text = (line.ja.trim() || line.zh).normalize("NFKC")
    .replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60))
    .replace(/[ー〜~]/g, "");
  const words = text.match(/[\p{L}\p{N}]+/gu) ?? [];
  return words.every((word) =>
    /^[アァウゥエェオォンッ]+$/.test(word) ||
    /^[ハヒフヘホプ][ハヒフヘホァアィイゥウェエォオッン]*$/.test(word) ||
    /^(?:[クグワヤヌム]|ウワ|ドワ|[キギ]ャ|デヤ|テエ|ノォ)[アァオォンッ]*$/.test(word) ||
    /^(?:ゼ[ェエ]|ゲホ|ゴホ|ムニャ|ポ)+[ンッ]*$/.test(word) ||
    /^(?:エイ|オイ|アノ|ナ|テ|チョ|ウム|アベシ)ッ*$/.test(word) ||
    /^[啊哈嘿呀哇噢哦呃呵唔呜喔嘻哼诶咦哎唉喂嗯欸]+$/.test(word),
  );
}

/** Check the previous dialogue in episode order, even when another person
 * spoke it or it was itself ineligible. Annotations aren't spoken lines. */
function eligibleUnits(units: ReadingUnit[], speaker: CharacterId, lines: Line[], short = false) {
  const eligible = new Map<string, ReadingUnit>();
  let previousContinues = false;
  for (const unit of units) {
    if (unit.kind !== "dialogue") continue;
    const continuesNext = continues(unit.line);
    const fragment = previousContinues || continuesNext;
    previousContinues = continuesNext;
    if (fragment || !solo(unit, speaker, lines) || onlySounds(unit.line)) continue;
    if (short && !fits(unit.line)) continue;
    for (const member of unit.members) eligible.set(member.id, unit);
  }
  return eligible;
}

/** Sample the existing index, loading only the selected episode. The index
 * knows catalog speakers only, so check every subtitle in the reading group
 * for other voices as well. Bound retries on stale or unusable entries. */
export async function drawOriginal(
  archive: QuoteArchive,
  speaker: CharacterId,
  random: Random,
  recent: readonly Quote[] = [],
  /** A bubble's draw: short lines only (`fits`). */
  short = false,
): Promise<OriginalQuote | undefined> {
  let entries = (archive.characterLines.get(speaker) ?? []).filter(
    ({ uuid }) => indexedSolo(archive, speaker, uuid),
  );
  // Re-roll across the index. After three episodes restrict further draws
  // to known good lines, so rejected fragments don't cause extra downloads.
  const checked = new Map<number, Map<string, ReadingUnit>>();
  while (entries.length) {
    const choices = available(entries, recent, (e) =>
      checked.get(e.episode)?.get(e.uuid)?.members.map((m) => m.id) ?? [e.uuid],
    );
    const { uuid, episode } = pick(choices, random);
    let eligible = checked.get(episode);
    if (!eligible) {
      let lines: Line[];
      try {
        lines = await archive.load(episode);
      } catch {
        // The reader can retry this episode later. Don't block the pool on it.
        return;
      }
      eligible = eligibleUnits(archive.reading.get(episode) ?? [], speaker, lines, short);
      checked.set(episode, eligible);
      entries = entries.filter((entry) =>
        checked.get(entry.episode)?.has(entry.uuid) ?? (checked.size < 3),
      );
      // A sibling UUID can reveal a group containing a recent pool source.
      if (eligible.get(uuid)?.members.some((m) =>
        recent.some((q) => q.source === "pool" && q.copiedFrom === m.id),
      )) continue;
    }
    const unit = eligible.get(uuid);
    if (unit) {
      const { id, ja, zh, start } = unit.line;
      return {
        id, speaker, source: "original", ja, zh,
        episode, start, memberIds: unit.members.map((m) => m.id),
      };
    }
  }
}
