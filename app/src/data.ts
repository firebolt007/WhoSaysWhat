import type {
  Character,
  CharacterId,
  SiteCharacter,
  Episode,
  FrontendManifest,
  Line,
  Manifest,
  ReadingUnit,
  ReadingView,
  WebLine,
} from "./types";
import { resolveReading } from "./reading";

const root = new URL("./data/", document.baseURI);
const site = new URL("./", document.baseURI);
async function json<T>(path: string, base = root): Promise<T> {
  const response = await fetch(new URL(path, base));
  if (!response.ok)
    throw new Error(`数据加载失败 (${response.status}): ${path}`);
  return response.json();
}

export class Archive {
  manifest!: Manifest;
  characters: Character[] = [];
  lines = new Map<string, Line>();
  private cache = new Map<number, Promise<Line[]>>();
  characterLines = new Map<
    string,
    { uuid: string; episode: number; start: number }[]
  >();
  counts = new Map<number, Record<string, number>>();
  // Original line → speakers, from the character index: known without
  // loading the line's episode.
  lineSpeakers = new Map<string, CharacterId[]>();
  locations: Record<string, number> = {};
  reading = new Map<number, ReadingUnit[]>();
  private frontend!: FrontendManifest;
  // Speaker names and aliases from the dataset → built-in character IDs.
  private ids = new Map<string, CharacterId>();

  async init() {
    const [manifest, stats, catalog] = await Promise.all([
      json<Manifest>("manifest.json"),
      json<{
        characters: { name: string; line_count: number; episodes: number[] }[];
      }>("characters.json"),
      json<{ schema: string; characters: SiteCharacter[] }>(
        "characters.json",
        site,
      ),
    ]);
    if (
      catalog.schema !== "site-characters/1" ||
      !Array.isArray(catalog.characters)
    )
      throw new Error("网站角色目录格式无效");
    if (manifest.schema !== "web/1" || manifest.identity?.field !== "uuid")
      throw new Error("需要 web/1 数据与持久 UUID");
    this.manifest = manifest;
    this.frontend = await json<FrontendManifest>(
      manifest.exports?.frontend ?? "frontend/manifest.json",
    );
    if (this.frontend.schema !== "frontend/2")
      throw new Error("需要 frontend/2 阅读视图");
    for (const c of catalog.characters) {
      if (!c.id?.includes(":") || !c.name || !c.color)
        throw new Error("网站角色目录包含无效角色");
      for (const name of [c.name, ...(c.aliases ?? [])]) {
        if (this.ids.has(name) || this.ids.has(c.id))
          throw new Error(`网站角色目录重复：${name}`);
        this.ids.set(name, c.id as CharacterId); // validated above
      }
    }
    this.characters = catalog.characters.map((c) => {
      const rows = stats.characters.filter(
        (row) => this.ids.get(row.name) === c.id,
      );
      return {
        id: c.id as CharacterId,
        origin: "builtin" as const,
        name: c.name,
        aliases: c.aliases ?? [],
        color: c.color,
        defaultModelId: c.defaultModelId ?? "chibi",
        backstageModelIds: ["chibi"],
        chibi: c.chibi,
        lineCount: rows.reduce((sum, row) => sum + row.line_count, 0),
        episodes: [...new Set(rows.flatMap((row) => row.episodes))].sort(
          (a, b) => a - b,
        ),
      };
    });
    if (!this.characters.length) throw new Error("角色表为空");
    const index = await fetch(new URL("character_index.jsonl", root));
    if (!index.ok) throw new Error("角色索引加载失败");
    for (const row of (await index.text()).split(/\r?\n/).filter(Boolean)) {
      const entry: {
        character: string;
        uuid: string;
        episode: number;
        start_ms: number;
      } = JSON.parse(row);
      const id = this.ids.get(entry.character);
      if (!id) continue;
      const counts = this.counts.get(entry.episode) ?? {};
      counts[id] = (counts[id] ?? 0) + 1;
      this.counts.set(entry.episode, counts);
      this.locations[entry.uuid] = entry.episode;
      const speakers = this.lineSpeakers.get(entry.uuid) ?? [];
      if (!speakers.includes(id)) speakers.push(id);
      this.lineSpeakers.set(entry.uuid, speakers);
      const lines = this.characterLines.get(id) ?? [];
      lines.push({
        uuid: entry.uuid,
        episode: entry.episode,
        start: entry.start_ms,
      });
      this.characterLines.set(id, lines);
    }
    this.characterLines.forEach((lines) =>
      lines.sort((a, b) => a.episode - b.episode || a.start - b.start),
    );
  }
  get episodes(): Episode[] {
    return this.manifest.episodes;
  }
  character(id?: string) {
    return this.characters.find((c) => c.id === id);
  }
  /** The built-in character ID for a dataset speaker name or alias. */
  characterId(name: string): CharacterId | undefined {
    return this.ids.get(name);
  }
  load(episode: number): Promise<Line[]> {
    const cached = this.cache.get(episode);
    if (cached) return cached;
    const promise = this.fetchEpisode(episode).catch((error) => {
      this.cache.delete(episode);
      throw error;
    });
    this.cache.set(episode, promise);
    return promise;
  }
  private async fetchEpisode(number: number): Promise<Line[]> {
    const episode = this.episodes.find((e) => e.episode === number);
    if (!episode) throw new Error(`没有第 ${number} 集数据`);
    const response = await fetch(new URL(episode.lines, root));
    if (!response.ok)
      throw new Error(`第 ${number} 集加载失败 (${response.status})`);
    const bytes = await response.arrayBuffer();
    const text = new TextDecoder().decode(bytes);
    const rows: WebLine[] = text
      .split(/\r?\n/)
      .filter(Boolean)
      .map((row) => JSON.parse(row));
    const counts: Record<string, number> = {};
    let scene = 1;
    let previousEnd = 0;
    const lines = rows.map((row): Line => {
      if (
        !row.uuid ||
        !Array.isArray(row.speakers) ||
        typeof row.text !== "string"
      )
        throw new Error(`第 ${number} 集格式无效`);
      if (row.kind === "dialogue") {
        if (previousEnd && row.start_ms - previousEnd > 20000) scene++;
        previousEnd = row.end_ms;
      }
      const speakers = [
        ...new Set(
          row.speakers.flatMap((name) => this.ids.get(name) ?? []),
        ),
      ];
      if (row.kind === "dialogue")
        for (const id of speakers) counts[id] = (counts[id] ?? 0) + 1;
      const otherSpeakers = otherNames(row, speakers, this.ids);
      const t = row.translations?.zh;
      const line: Line = {
        id: row.uuid,
        sourceId: row.id,
        kind: row.kind,
        episode: number,
        start: row.start_ms,
        end: row.end_ms,
        ja: row.text,
        zh: t?.text ?? "",
        speakers,
        ...(otherSpeakers.length ? { otherSpeakers } : {}),
        speakerSource: row.speaker_source,
        // A parent alignment can contain independent or separately shared
        // translations. Only members of the same shared assignment collapse.
        group:
          t?.scope === "alignment_group" && t.shared_with.length
            ? JSON.stringify([
                t.alignment_id,
                [row.id, ...t.shared_with].sort(),
              ])
            : undefined,
        confidence: t?.confidence,
        scene: `片段 ${scene} · 自动分段`,
      };
      return line;
    });
    const entry = this.frontend.episodes.find(
      (item) => item.episode === number,
    );
    if (!entry) throw new Error(`第 ${number} 集缺少阅读视图`);
    const view = await json<ReadingView>(entry.reading);
    const hash = [
      ...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    ]
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
    if (view.episode !== number || view.lines_sha256 !== hash)
      throw new Error(`第 ${number} 集阅读视图已过期，请重新生成数据`);
    const units = resolveReading(view, lines);
    this.reading.set(number, units);
    for (const line of lines) this.lines.set(line.id, line);
    this.counts.set(number, counts);
    return lines;
  }
  async resolve(ids: string[], locations: Record<string, number>) {
    const episodes = [
      ...new Set(
        ids
          .filter((id) => !this.lines.has(id))
          .map((id) => locations[id] ?? this.locations[id])
          .filter(Boolean),
      ),
    ];
    await Promise.all(episodes.map((episode) => this.load(episode)));
  }
}

/**
 * A row's display names that are not one of its site characters, without a
 * reading: 「銀時(ぎんとき)」 shows as 「銀時」.
 */
function otherNames(
  row: Pick<WebLine, "display_speakers">,
  speakers: CharacterId[],
  ids: Map<string, CharacterId>,
): string[] {
  const names = (row.display_speakers ?? [])
    .filter((name) => !speakers.includes(ids.get(name) as CharacterId))
    .map((name) => name.replace(/[(（][^()（）]*[)）]$/, "").trim())
    .filter(Boolean);
  return [...new Set(names)];
}
