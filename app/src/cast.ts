import type { CastSettings, CharacterId, Collection } from "./types";

// The cast (今天上场): main, then others (chosen by hand, in strip order),
// then the members the selected collection adds. Plain functions over the
// saved settings; callers persist and render afterwards. Added members are
// never stored: work them out with addedMembers and pass them in
// (doc/READER_DATA_V2.md, "The cast").

type Added = readonly CharacterId[];
type SpeakersOf = (lineId: string) => readonly CharacterId[];

/** 「属性开启」: the Gintama characters and the original are shown. */
export const gintamaShown = (settings: CastSettings) =>
  settings.showGintama !== false;
/**
 * The selected collection as shown: none while 「属性关闭」 hides the
 * original it points to (the saved selection stays).
 */
export function shownCollectionId(settings: CastSettings): string | null {
  return settings.collectionId === "orig" && !gintamaShown(settings)
    ? null
    : settings.collectionId;
}
/**
 * The cast as shown: members not in `shown` (built-ins while 「属性关闭」) are
 * left out without changing the saved cast. If main is one of them, the first
 * shown member stands in. Read the cast from this; change the saved one.
 */
export function shownCast(
  settings: CastSettings,
  shown: ReadonlySet<string>,
): CastSettings {
  const members = [settings.main, ...settings.others].filter(
    (id): id is CharacterId => !!id && shown.has(id),
  );
  return { ...settings, main: members[0] ?? null, others: members.slice(1) };
}
export function castIds(settings: CastSettings, added: Added = []): CharacterId[] {
  return settings.main ? [settings.main, ...settings.others, ...added] : [];
}
export function inCast(
  settings: CastSettings,
  id: string,
  added: Added = [],
): boolean {
  return (
    settings.main === id ||
    settings.others.some((other) => other === id) ||
    added.some((other) => other === id)
  );
}
/** Make a character the main character; the previous main stays in the cast. */
export function setMain(settings: CastSettings, id: CharacterId): void {
  const previous = settings.main;
  settings.others = settings.others.filter((other) => other !== id);
  if (previous && previous !== id) settings.others.unshift(previous);
  settings.main = id;
  settings.castDismissed = settings.castDismissed.filter((other) => other !== id);
}
/** Add a character by hand; the first one added to an empty cast becomes main. */
export function addToCast(settings: CastSettings, id: CharacterId): void {
  settings.castDismissed = settings.castDismissed.filter((other) => other !== id);
  if (inCast(settings, id)) return;
  if (!settings.main) settings.main = id;
  else settings.others.push(id);
}
/**
 * Remove a character. If it was main, the first of the others takes over.
 * It is also dismissed until the collection changes, so the selected
 * collection does not add it straight back.
 */
export function removeFromCast(settings: CastSettings, id: CharacterId): void {
  if (settings.main === id) settings.main = settings.others.shift() ?? null;
  else settings.others = settings.others.filter((other) => other !== id);
  if (!settings.castDismissed.includes(id)) settings.castDismissed.push(id);
}
export function toggleOther(
  settings: CastSettings,
  id: CharacterId,
  added: Added = [],
): void {
  if (inCast(settings, id, added)) removeFromCast(settings, id);
  else addToCast(settings, id);
}
/** Select the home page's collection; a different one clears dismissals. */
export function selectCollection(settings: CastSettings, id: string): void {
  if (settings.collectionId === id) return;
  settings.collectionId = id;
  settings.castDismissed = [];
}

/** A collection's speakers, in order of first appearance. */
export function collectionSpeakers(
  collection: Collection,
  speakersOf: SpeakersOf,
): CharacterId[] {
  if (collection.type === "orig") return [];
  return [...new Set((collection.lines ?? []).flatMap((id) => speakersOf(id)))];
}
/**
 * Members the selected collection adds: its speakers not chosen by hand, not
 * dismissed and available (hidden built-ins and unknown IDs left out). None
 * for the original collection, and none while main is null.
 */
export function addedMembers(
  settings: CastSettings,
  collection: Collection,
  speakersOf: SpeakersOf,
  available: ReadonlySet<string>,
): CharacterId[] {
  if (!settings.main) return [];
  return collectionSpeakers(collection, speakersOf).filter(
    (id) =>
      available.has(id) &&
      !inCast(settings, id) &&
      !settings.castDismissed.includes(id),
  );
}
/**
 * The home page's picker: the original (not while 「属性关闭」), then personal
 * collections featuring at least one character chosen by hand. The selection
 * and empty collections are always listed; with no one chosen, every
 * collection is. Off-stage lists never are.
 */
export function pickerCollections(
  settings: CastSettings,
  collections: Collection[],
  speakersOf: SpeakersOf,
): Collection[] {
  return collections.filter(
    (c) =>
      (c.type === "orig" && gintamaShown(settings)) ||
      (c.type === "user" &&
        (!settings.main ||
          c.id === settings.collectionId ||
          !c.lines?.length ||
          collectionSpeakers(c, speakersOf).some((id) => inCast(settings, id)))),
  );
}

/** Drop unknown IDs and duplicates after loading or importing. */
export function normalizeCast(settings: CastSettings, known: Set<CharacterId>): void {
  if (settings.main && !known.has(settings.main)) settings.main = null;
  settings.others = [...new Set(settings.others)].filter(
    (id) => known.has(id) && id !== settings.main,
  );
  if (!settings.main) settings.main = settings.others.shift() ?? null;
  settings.castDismissed = [...new Set(settings.castDismissed)].filter((id) =>
    known.has(id),
  );
}
