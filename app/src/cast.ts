import type { CastSettings, CharacterId } from "./types";

// The cast (今天上场): main, then others, in strip order. Plain functions over
// the saved settings; callers persist and render afterwards.
// Members added by the selected collection are derived once the home page's
// collection picker exists (see doc/READER_DATA_V2.md, "The cast").

export function castIds(settings: CastSettings): CharacterId[] {
  return settings.main ? [settings.main, ...settings.others] : [];
}
export function inCast(settings: CastSettings, id: CharacterId): boolean {
  return settings.main === id || settings.others.includes(id);
}
/** Make a character the main character; the previous main stays in the cast. */
export function setMain(settings: CastSettings, id: CharacterId): void {
  const previous = settings.main;
  settings.others = settings.others.filter((other) => other !== id);
  if (previous && previous !== id) settings.others.unshift(previous);
  settings.main = id;
  settings.castDismissed = settings.castDismissed.filter((other) => other !== id);
}
/** Add a character; the first one added to an empty cast becomes main. */
export function addToCast(settings: CastSettings, id: CharacterId): void {
  settings.castDismissed = settings.castDismissed.filter((other) => other !== id);
  if (inCast(settings, id)) return;
  if (!settings.main) settings.main = id;
  else settings.others.push(id);
}
/** Remove a character; if it was main, the first of the others takes over. */
export function removeFromCast(settings: CastSettings, id: CharacterId): void {
  if (settings.main === id) settings.main = settings.others.shift() ?? null;
  else settings.others = settings.others.filter((other) => other !== id);
}
export function toggleOther(settings: CastSettings, id: CharacterId): void {
  if (inCast(settings, id)) removeFromCast(settings, id);
  else addToCast(settings, id);
}
/** Select the home page's collection; a different one clears dismissals. */
export function selectCollection(settings: CastSettings, id: string): void {
  if (settings.collectionId === id) return;
  settings.collectionId = id;
  settings.castDismissed = [];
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
