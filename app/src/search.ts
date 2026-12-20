import { inCast } from "./cast";
import { plainJapanese } from "./text";
import type { CastSettings, Character, Episode, Line } from "./types";

// Line search over the original: which episodes to load and which lines match.

/** The episodes to search: all, or those where a cast member speaks. */
export function searchEpisodes(
  episodes: Episode[],
  characters: Character[],
  settings: CastSettings,
  castOnly: boolean,
): Episode[] {
  if (!castOnly) return episodes;
  return episodes.filter((ep) =>
    characters.some(
      (c) => inCast(settings, c.id) && c.episodes.includes(ep.episode),
    ),
  );
}
/** Dialogue whose Japanese (ruby removed) or Chinese contains the query. */
export function searchHits(
  lines: Line[],
  query: string,
  settings: CastSettings,
  castOnly: boolean,
): Line[] {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return [];
  return lines.filter(
    (line) =>
      line.kind !== "annotation" &&
      (!castOnly || line.speakers.some((id) => inCast(settings, id))) &&
      (plainJapanese(line.ja).toLocaleLowerCase().includes(needle) ||
        line.zh.toLocaleLowerCase().includes(needle)),
  );
}
