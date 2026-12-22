import { plainJapanese, searchable } from "./text";
import type { Character, Episode, Line } from "./types";

// Line search over the original: which episodes to load and which lines match.

/** The episodes to search: all, or those where a cast member speaks. */
export function searchEpisodes(
  episodes: Episode[],
  characters: Character[],
  cast: ReadonlySet<string>,
  castOnly: boolean,
): Episode[] {
  if (!castOnly) return episodes;
  return episodes.filter((ep) =>
    characters.some((c) => cast.has(c.id) && c.episodes.includes(ep.episode)),
  );
}
/** Dialogue whose Japanese (ruby removed) or Chinese contains the query. */
export function searchHits(
  lines: Line[],
  query: string,
  cast: ReadonlySet<string>,
  castOnly: boolean,
): Line[] {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return [];
  return lines.filter(
    (line) =>
      line.kind !== "annotation" &&
      (!castOnly || line.speakers.some((id) => cast.has(id))) &&
      // Caption breaks are ignored: a phrase split across them is found.
      (searchable(plainJapanese(line.ja)).toLocaleLowerCase().includes(needle) ||
        searchable(line.zh).toLocaleLowerCase().includes(needle)),
  );
}
