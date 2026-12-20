import type { CollectionAvatars } from "./avatar/appearance";
export type Emotion = "happy" | "sad" | "angry" | "calm" | "none";
export type Source = "original" | "manga" | "fan" | "other";
export interface Display {
  ja: boolean;
  zh: boolean;
  note: boolean;
}
export interface Chibi {
  base: "elizabeth" | "stick";
  outfit?: string;
}
// A built-in character: the site catalog (app/public/characters.json) joined
// with the pipeline's line statistics for its name and aliases.
export interface Character {
  id: string;
  name: string;
  aliases: string[];
  color: string;
  defaultModelId: string;
  chibi?: Chibi;
  lineCount: number;
  episodes: number[];
}
export interface SiteCharacter {
  id: string;
  name: string;
  aliases?: string[];
  color: string;
  defaultModelId?: string;
  chibi?: Chibi;
}
export interface Episode {
  episode: number;
  netflix_episode: string;
  lines: string;
  counts: { spoken_lines: number };
}
export interface Manifest {
  schema: "web/1";
  identity: { field: "uuid" };
  episodes: Episode[];
  exports?: { frontend?: string };
}
export interface ReadingItem {
  kind: "dialogue" | "annotation";
  members: string[];
}
export interface ReadingView {
  schema: "reading/1";
  schema_version: 1;
  episode: number;
  lines_sha256: string;
  items: ReadingItem[];
}
export interface FrontendManifest {
  schema: "frontend/2";
  episodes: { episode: number; reading: string; sha256: string }[];
}
export interface WebLine {
  id: string;
  uuid: string;
  kind: "dialogue" | "annotation";
  episode: number;
  start_ms: number;
  end_ms: number;
  text: string;
  speakers: string[];
  speaker_labels: string[];
  speaker_source: string;
  translations?: {
    zh?: {
      text: string;
      confidence: number;
      alignment_id: string;
      scope: "line" | "alignment_group";
      shared_with: string[];
    };
  };
}
// Original text lives in memory; browser storage only holds IDs and annotations.
export interface Line {
  id: string;
  kind?: "dialogue" | "annotation";
  sourceId?: string;
  episode?: number;
  start: number;
  end: number;
  ja: string;
  zh: string;
  speakers: string[];
  speakerSource?: string;
  rawLabels?: string[];
  group?: string;
  confidence?: number;
  scene: string;
  custom?: boolean;
  source?: Source;
  missing?: boolean;
  // Present only on an in-memory reading group; never persisted as a new ID.
  memberIds?: string[];
}
export interface ReadingUnit {
  kind: "dialogue" | "annotation";
  line: Line;
  members: Line[];
}
export interface DialogueStep {
  line: Line;
  annotations: Line[];
}
export interface CustomLine {
  id: string;
  speaker: string;
  ja: string;
  zh: string;
  source: Source;
}
export interface Collection {
  id: string;
  type: "orig" | "pool" | "user";
  name: string;
  character?: string;
  lines?: string[];
  notes: Record<string, string>;
  emotions: Record<string, Emotion>;
  display: Display;
  avatars?: CollectionAvatars;
}
export interface CastSettings {
  main: string | null; // 主视角, chosen by hand; null when the cast is empty
  others: string[]; // 对话角色 chosen by hand, in strip order
  collectionId: string; // the collection selected on the home page
  castDismissed: string[]; // added members removed until the collection changes
}
export interface ReaderData {
  version: 2;
  avatarMigration?: 1;
  collections: Collection[];
  customLines: CustomLine[];
  settings: CastSettings;
  // Fetch hints, never copies of original subtitles. Included in backups/shares.
  locations: Record<string, number>;
}
