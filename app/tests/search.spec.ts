import { expect, test } from "@playwright/test";
import { searchEpisodes, searchHits } from "../src/search";
import { plainJapanese } from "../src/text";
import type { CastSettings, Character, Episode, Line } from "../src/types";

const settings: CastSettings = {
  main: "gintama:katsura" as never,
  others: [],
  collectionId: "orig",
  castDismissed: [],
};
const character = (id: string, episodes: number[]) =>
  ({ id, episodes }) as unknown as Character;
const episode = (n: number) => ({ episode: n }) as Episode;
const line = (id: string, ja: string, zh: string, speakers: string[], kind?: "annotation") =>
  ({ id, ja, zh, speakers, kind, start: 0, end: 0, scene: "" }) as Line;

test("cast-only search loads just the episodes where a cast member speaks", () => {
  const episodes = [episode(1), episode(2), episode(3)];
  const characters = [
    character("gintama:katsura", [2]),
    character("gintama:takasugi", [3]),
  ];
  expect(searchEpisodes(episodes, characters, settings, false)).toBe(episodes);
  expect(
    searchEpisodes(episodes, characters, settings, true).map((e) => e.episode),
  ).toEqual([2]);
});

test("search matches Japanese without furigana or Chinese, case-insensitive", () => {
  const lines = [
    line("a", "銀髪（ぎんぱつ）の侍", "银发武士", ["gintama:katsura"]),
    line("b", "ZURA じゃない", "不是假发", ["gintama:takasugi"]),
    line("c", "銀髪", "注释", [], "annotation"),
  ];
  expect(plainJapanese("銀髪（ぎんぱつ）の侍")).toBe("銀髪の侍");
  expect(searchHits(lines, "銀髪の", settings, false).map((l) => l.id)).toEqual(["a"]);
  expect(searchHits(lines, " zura ", settings, false).map((l) => l.id)).toEqual(["b"]);
  expect(searchHits(lines, "假发", settings, true)).toEqual([]);
  expect(searchHits(lines, "  ", settings, false)).toEqual([]);
});
