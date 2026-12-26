import type { CollectionAvatars } from "./avatar/appearance";
// "custom" = 「原创」, written by the user; "anime" = 「动画原作」, a copy of an original line.
export type Source = "custom" | "anime" | "manga" | "fan" | "other";
// Branded IDs (doc/READER_DATA_V2.md, "Types"): the compiler rejects a group
// where a character is expected, and the reverse. Only code that parses stored
// data or the catalog produces them (later also the code that creates
// characters and groups). Code that only reads or compares an ID takes a string.
export type CharacterId = string & { readonly __brand: "CharacterId" }; // "gintama:takasugi" | "ch_<uuid>"
export type GroupId = string & { readonly __brand: "GroupId" }; // "group_<uuid>"
export interface Languages {
  ja: boolean;
  zh: boolean;
}
export interface Display extends Languages {
  note: boolean;
}
export interface Chibi {
  base: "elizabeth" | "stick";
  outfit?: string;
}
// A character as the rest of the code sees it: a built-in (the site catalog,
// app/public/characters.json, joined with the pipeline's line statistics and
// with the user's override applied) or a user character (no statistics).
// Built from saved data in characters.ts; never stored in this shape.
export interface Character {
  id: CharacterId;
  origin: "builtin" | "user";
  name: string;
  aliases: string[];
  color: string;
  defaultModelId: string;
  // Models checked for the backstage, as saved ("chibi" for the chibi).
  backstageModelIds: string[];
  /** Images whose backstage base was turned off, independent of the checks. */
  noBaseModelIds?: string[];
  chibi?: Chibi;
  lineCount: number;
  episodes: number[];
}
// A character the user created, as saved in ReaderData.userCharacters.
export interface UserCharacter {
  id: CharacterId; // "ch_<uuid>"
  origin: "user";
  name: string;
  aliases: string[];
  color: string;
  defaultModelId: string; // one of its own models, or "chibi"
  backstageModelIds?: string[]; // checked for the backstage; missing: ["chibi"]
  noBaseModelIds?: string[];
  chibi?: Chibi;
  createdAt: string; // ISO 8601
  updatedAt: string;
}
// The user's changes to a built-in, applied on top of the site catalog.
export interface CharacterOverride {
  id: CharacterId; // a built-in ID
  color?: string;
  defaultModelId?: string;
  backstageModelIds?: string[]; // missing: ["chibi"]
  noBaseModelIds?: string[];
}
// A group discovered backstage. Never a speaker or a cast member.
export interface Group {
  id: GroupId; // "group_<uuid>"
  memberIds: CharacterId[]; // two or three character IDs, a set
  defaultModelId: string; // "chibi" (the group chibi) or one of its own models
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
  // Canonical names, then unmapped CC labels: the names to show.
  display_speakers?: string[];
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
  speakers: CharacterId[];
  speakerSource?: string;
  // Original lines: speakers the site has no character for (unpublished
  // characters, unmapped CC labels such as 土方), by name. Shown only.
  otherSpeakers?: string[];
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
// A self-written line, owned by one collection (doc/READER_DATA_V2.md).
export interface CustomLine {
  id: string; // "U_<uuid>"
  kind: "dialogue" | "annotation";
  speakerIds: CharacterId[]; // always [] for an annotation
  ja: string;
  zh: string;
  source: Source;
  // Where a copy of an original line came from: for attribution and sorting.
  origin?: { uuid: string; episode: number; start_ms: number; end_ms: number };
  copiedFrom?: string; // the line this copy was made from, original or custom
}
export interface Collection {
  id: string;
  type: "orig" | "pool" | "user";
  name: string;
  owner?: CharacterId | GroupId; // pool collections only: whose off-stage list it is
  lines?: string[];
  notes: Record<string, string>;
  display: Display;
  avatars?: CollectionAvatars;
}
export interface CastSettings {
  /** Shared by backstage cards and speech bubbles. Missing means bilingual. */
  backstageLanguages?: Languages;
  main: CharacterId | null; // 主视角, chosen by hand; null when the cast is empty
  others: CharacterId[]; // 对话角色 chosen by hand, in strip order
  collectionId: string; // the collection selected on the home page
  castDismissed: CharacterId[]; // members removed until the collection changes
  // 「属性开启 / 属性关闭」 on the home page: off hides the Gintama characters
  // and the original (CHARACTER_PAGE_V2.md §1). Missing: on. Was
  // `showGintamaGuests` (backstage only), read by validateData.
  showGintama?: boolean;
}
export interface ReaderData {
  version: 2;
  userCharacters: UserCharacter[];
  builtinOverrides: CharacterOverride[];
  hiddenBuiltins: CharacterId[]; // built-ins removed from the character page
  groups: Group[];
  collections: Collection[];
  userLines: CustomLine[];
  settings: CastSettings;
  // Fetch hints, never copies of original subtitles. Included in backups/shares.
  locations: Record<string, number>;
}
