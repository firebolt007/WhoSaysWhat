import type { CastSettings, CharacterId, Collection } from "./types";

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
  const cast = settings.cast.filter((id) => shown.has(id));
  const main = settings.main && cast.includes(settings.main) ? settings.main : cast[0] ?? null;
  return { ...settings, cast, main };
}

export function inCast(settings: CastSettings, id: string): boolean {
  return settings.cast.some((member) => member === id);
}

export function setMain(settings: CastSettings, id: CharacterId): void {
  if (!inCast(settings, id)) return;
  settings.main = id;
  settings.foldedSpeakers = settings.foldedSpeakers?.filter((member) => member !== id);
}

export function addToCast(settings: CastSettings, id: CharacterId): void {
  if (!inCast(settings, id)) settings.cast.push(id);
}

export function removeFromCast(settings: CastSettings, id: string): void {
  settings.cast = settings.cast.filter((member) => member !== id);
  if (settings.main === id) settings.main = null;
  settings.foldedSpeakers = settings.foldedSpeakers?.filter((member) => member !== id);
}

export function toggleOther(settings: CastSettings, id: CharacterId): void {
  if (!inCast(settings, id)) return;
  const folded = new Set(settings.foldedSpeakers);
  if (!folded.delete(id)) folded.add(id);
  settings.foldedSpeakers = [...folded];
}

/** The viewpoint always stays open, including when it falls back to the first member. */
export function expandedCast({ cast, main, foldedSpeakers }: CastSettings): CharacterId[] {
  return cast.filter((id) => id === main || !foldedSpeakers?.includes(id));
}

export function selectCollection(settings: CastSettings, id: string): void {
  settings.collectionId = id;
}

/** A collection's speakers, in order of first appearance. */
export function collectionSpeakers(
  collection: Collection,
  speakersOf: SpeakersOf,
): CharacterId[] {
  if (collection.type === "orig") return [];
  return [...new Set((collection.lines ?? []).flatMap((id) => speakersOf(id)))];
}

/** Only an explicit backstage choice replaces the entire roster. */
export function chooseCollection(
  settings: CastSettings,
  collection: Collection,
  speakersOf: SpeakersOf,
  available: ReadonlySet<string>,
): void {
  const cast = collectionSpeakers(collection, speakersOf).filter((id) => available.has(id));
  settings.collectionId = collection.id;
  settings.cast = cast;
  delete settings.foldedSpeakers;
  if (settings.main && !cast.includes(settings.main)) settings.main = null;
}

export function pickerCollections(settings: CastSettings, collections: Collection[]): Collection[] {
  return collections.filter((c) =>
    c.type === "user" || (c.type === "orig" && gintamaShown(settings)),
  );
}

export function normalizeCast(settings: CastSettings, known: Set<CharacterId>): void {
  settings.cast = [...new Set(settings.cast)].filter((id) => known.has(id));
  if (settings.main && !settings.cast.includes(settings.main)) settings.main = null;
  if (settings.foldedSpeakers)
    settings.foldedSpeakers = settings.foldedSpeakers.filter((id) => settings.cast.includes(id));
}
