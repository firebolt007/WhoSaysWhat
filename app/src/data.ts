import type {
  Character,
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
const colors = ["#b55335", "#467264", "#2f556b", "#775584"];
async function json<T>(path: string): Promise<T> {
  const response = await fetch(new URL(path, root));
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
  locations: Record<string, number> = {};
  reading = new Map<number, ReadingUnit[]>();
  private frontend!: FrontendManifest;

  async init() {
    const [manifest, catalog] = await Promise.all([
      json<Manifest>("manifest.json"),
      json<{
        characters: { name: string; line_count: number; episodes: number[] }[];
      }>("characters.json"),
    ]);
    if (manifest.schema !== "web/1" || manifest.identity?.field !== "uuid")
      throw new Error("需要 web/1 数据与持久 UUID");
    this.manifest = manifest;
    this.frontend = await json<FrontendManifest>(
      manifest.exports?.frontend ?? "frontend/manifest.json",
    );
    if (this.frontend.schema !== "frontend/2")
      throw new Error("需要 frontend/2 阅读视图");
    this.characters = catalog.characters.map((c, i) => ({
      id: c.name,
      name: c.name,
      color: colors[i % colors.length],
      lineCount: c.line_count,
      episodes: c.episodes,
    }));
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
      if (!this.character(entry.character)) continue;
      const counts = this.counts.get(entry.episode) ?? {};
      counts[entry.character] = (counts[entry.character] ?? 0) + 1;
      this.counts.set(entry.episode, counts);
      this.locations[entry.uuid] = entry.episode;
      const lines = this.characterLines.get(entry.character) ?? [];
      lines.push({
        uuid: entry.uuid,
        episode: entry.episode,
        start: entry.start_ms,
      });
      this.characterLines.set(entry.character, lines);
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
      const speakers = row.speakers.filter((name) => this.character(name));
      if (row.kind === "dialogue")
        for (const name of speakers) counts[name] = (counts[name] ?? 0) + 1;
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
        rawLabels: row.speaker_labels,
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
export function time(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}
export function plainJapanese(text: string) {
  return text.replace(/([一-龯々〆ヵヶ]+)[(（]([ぁ-ゖァ-ヺー\s]+)[)）]/g, "$1");
}
