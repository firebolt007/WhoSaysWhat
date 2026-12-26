import type { Archive } from "./data";
import type { CharacterId, Line, ReaderData, ReadingUnit } from "./types";

/** A line ready to display. Original reading groups keep all their UUIDs. */
export interface Quote {
  id: string;
  speaker: CharacterId;
  source: "original" | "pool";
  ja: string;
  zh: string;
  origin?: { episode: number; start: number; memberIds: string[] };
}

type QuoteArchive = Pick<Archive, "characterLines" | "lineSpeakers" | "load" | "reading">;
type Random = () => number;

const originalSpeakers = new Set(["gintama:takasugi", "gintama:katsura"]);

function pick<T>(items: readonly T[], random: Random): T {
  return items[Math.floor(random() * items.length)]!;
}

/** Relax the oldest exclusions first for a character with very few lines. */
function available<T>(
  items: readonly T[],
  recent: readonly Quote[],
  key: (item: T) => string,
): readonly T[] {
  for (let i = 0; i < recent.length; i++) {
    const seen = new Set(recent.slice(i).flatMap((q) =>
      q.source === "original" && q.origin ? q.origin.memberIds : [q.id],
    ));
    const remaining = items.filter((item) => !seen.has(key(item)));
    if (remaining.length) return remaining;
  }
  return items;
}

/** Read the current pool on every draw, including after edits, undo or import. */
function poolQuotes(data: ReaderData, speaker: CharacterId): Quote[] {
  const pool = data.collections.find((c) => c.type === "pool" && c.owner === speaker);
  if (!pool?.lines?.length) return [];
  const lines = new Map(data.userLines.map((line) => [line.id, line]));
  return pool.lines.flatMap((id): Quote[] => {
    const line = lines.get(id);
    if (!line || line.kind !== "dialogue" || !(line.ja.trim() || line.zh.trim())) return [];
    const { ja, zh, origin } = line;
    return [{
      id, speaker, source: "pool", ja, zh,
      origin: origin && {
        episode: origin.episode, start: origin.start_ms, memberIds: [origin.uuid],
      },
    }];
  });
}

interface SpeakerState {
  recent: Quote[];
  next?: Promise<Quote | undefined>;
  request: number;
}

/** One prepared original per speaker. The archive owns the episode cache.
 * Each consumer can keep its own draw history without changing saved data. */
export class QuoteLibrary {
  private states = new Map<CharacterId, SpeakerState>();

  constructor(
    private archive: QuoteArchive,
    private getData: () => ReaderData,
    private random: Random = Math.random,
  ) {}

  private state(id: CharacterId): SpeakerState {
    let state = this.states.get(id);
    if (!state) {
      state = { recent: [], request: 0 };
      this.states.set(id, state);
    }
    return state;
  }

  /** Repeated home redraws keep the same pending line. Forget departed speakers. */
  prepare(ids: readonly CharacterId[]): void {
    const present = new Set(ids);
    for (const id of this.states.keys()) {
      if (!present.has(id)) this.states.delete(id);
    }
    for (const id of present) {
      if (!originalSpeakers.has(id) || !this.archive.characterLines.get(id)?.length) continue;
      const state = this.state(id);
      state.next ??= drawOriginal(this.archive, id, this.random, state.recent);
    }
  }

  clear(): void {
    this.states.clear();
  }

  async draw(
    id: CharacterId,
    source: "original" | "pool" | "both" = "both",
  ): Promise<Quote | undefined> {
    const state = this.state(id);
    const request = ++state.request;
    const original = source !== "pool" && originalSpeakers.has(id) &&
      this.archive.characterLines.get(id)?.length;
    let pool = source === "original" ? [] : poolQuotes(this.getData(), id);
    let quote: Quote | undefined;
    // Choose a source first so a large archive never drowns out a small pool.
    if (original && (!pool.length || this.random() < 0.5)) {
      state.next ??= drawOriginal(this.archive, id, this.random, state.recent);
      quote = await state.next;
      if (this.states.get(id) !== state || state.request !== request) return;
      state.next = undefined;
      if (!quote && source !== "original") pool = poolQuotes(this.getData(), id);
    }
    if (!quote && pool.length) {
      quote = pick(available(pool, state.recent, (q) => q.id), this.random);
    }
    if (quote) state.recent = [...state.recent.slice(-4), quote];
    if (original && !state.next) {
      state.next = drawOriginal(this.archive, id, this.random, state.recent);
    }
    return quote;
  }
}

function solo(unit: ReadingUnit, speaker: CharacterId, episode: Line[]): boolean {
  if (unit.kind !== "dialogue" || !(unit.line.ja.trim() || unit.line.zh.trim())) return false;
  return unit.members.every((m) =>
    m.speakers.length === 1 && m.speakers[0] === speaker && !m.otherSpeakers?.length &&
    // A shared translation may include a reply in a separate reading unit.
    (!m.group || !episode.some((line) => line.group === m.group && !unit.members.includes(line))),
  );
}

/** Sample the existing index, loading only the selected episode. The index
 * knows catalog speakers only, so check every subtitle in the reading group
 * for other voices as well. Bound retries on stale or unusable entries. */
export async function drawOriginal(
  archive: QuoteArchive,
  speaker: CharacterId,
  random: Random,
  recent: readonly Quote[] = [],
): Promise<Quote | undefined> {
  let entries = (archive.characterLines.get(speaker) ?? []).filter(
    ({ uuid }) => archive.lineSpeakers.get(uuid)?.length === 1,
  );
  for (let attempt = 0; entries.length && attempt < 3; attempt++) {
    const { uuid, episode } = pick(available(entries, recent, (e) => e.uuid), random);
    let lines: Line[];
    try {
      lines = await archive.load(episode);
    } catch {
      // The reader can retry this episode later. Don't block the pool on it.
      return;
    }
    const unit = archive.reading.get(episode)?.find((item) =>
      item.members.some((member) => member.id === uuid),
    );
    if (unit && solo(unit, speaker, lines)) {
      const { id, ja, zh, start } = unit.line;
      return {
        id, speaker, source: "original", ja, zh,
        origin: { episode, start, memberIds: unit.members.map((m) => m.id) },
      };
    }
    const skipped = new Set(unit?.members.map((m) => m.id) ?? [uuid]);
    entries = entries.filter((entry) => !skipped.has(entry.uuid));
  }
}
