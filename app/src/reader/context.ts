import type { ResolvedAppearance } from "../avatar/appearance";
import type { AvatarLibrary } from "../avatar/library";
import type { AvatarStage } from "../avatar-ui/stage";
import type { Archive } from "../data";
import type { FloatingAvatarController } from "../avatar-ui/floating";
import type { Field } from "../lines";
import type {
  CastSettings,
  Character,
  CharacterId,
  Collection,
  Line,
  ReaderData,
  ReadingUnit,
} from "../types";

export type Page = "home" | "read";

/**
 * What the reader's screen modules (header, progress, text, edit, selection,
 * stage, search, collections, the model picker and avatar drag) use of the
 * app: its state, lookups and actions. ReaderApp in main.ts provides it.
 * Each module takes it as its first argument.
 */
export interface ReaderContext {
  // Saved and site data.
  data: ReaderData;
  archive: Archive;
  avatarLibrary?: AvatarLibrary;
  // Reader state.
  page: Page;
  mode: "text" | "stage";
  episode: number;
  /** The step on stage: an index into `shown`. */
  current: number;
  /** Indexes into `shown` of the dialogue lines on screen (text mode). */
  visible: number[];
  /** Lines to show outside their folds (search hits, the line returned to). */
  revealed: Set<string>;
  /** The dialogue steps on screen, in order. */
  shown: Line[];
  units: ReadingUnit[];
  selected: Set<string>;
  lastSelected: string | null;
  /** The line being edited in place, and the field that has the caret. */
  editingLine: string | null;
  editField: Field | null;
  /** Context folds the user opened, by their first line's ID. */
  contextOpen: Set<string>;
  /** Opens the fold that holds a line, by line ID. */
  contextReveals: Map<string, () => void>;
  // Lookups.
  collection(): Collection;
  line(id: string): Line;
  lineOf: (id: string) => Line;
  name(line: Line): string;
  color(line: Line): string;
  isMain(line: Line): boolean;
  isCast(id: string): boolean;
  castIds(): CharacterId[];
  /** The cast as shown (cast.ts shownCast). Read it here; change `data.settings`. */
  cast(): CastSettings;
  /** Members the selected collection adds to the cast (never stored). */
  added(): CharacterId[];
  characters(): Character[];
  hasSelectedSpeaker(line: Line): boolean;
  focused(line: Line): boolean;
  selectionIds(): string[];
  resolveAvatar(uuid: string, characterId: CharacterId): ResolvedAppearance;
  // Actions.
  avatar(line: Line, onClick: (event: MouseEvent) => void): HTMLElement;
  persist(): void;
  render(): void;
  refresh(focusId?: string): Promise<void>;
  setEpisode(episode: number): Promise<void>;
  navigate(page: Page): void;
  snapshot(): ReaderData;
  undo(before: ReaderData, selected?: string[]): void;
  // Reordering a personal collection (main.ts); its other actions are in
  // reader/collections.ts.
  moveLine(from: string, target: string, after?: boolean): void;
  sortCollection(): void;
  /** Delete a model file and every reference to it. */
  deleteModel(modelId: string): Promise<void>;
  // Stage mode (reader/stage.ts).
  stageEnded: boolean;
  /** Stage mode's playback steps: dialogue and the annotations kept out of folds. */
  stageSteps: Line[];
  trailingAnnotations: Line[];
  avatarStage?: AvatarStage;
  openingStage?: Promise<AvatarStage>;
  avatarResolutions: Map<string, Map<string, ResolvedAppearance>>;
  floating?: FloatingAvatarController;
  cancelAvatarDrag?: () => void;
  character(id?: string | null): Character | undefined;
  hasCanonicalSpeaker(line: Line): boolean;
  jump(id: string): void;
  setMode(mode: "text" | "stage"): void;
  /** The progress bar's container, filled by reader/progress.ts. */
  progress: HTMLElement | null;
  refreshAvatarThumbnails(): void;
  disposeModels(): void;
  adjacentEpisode(delta: number): void;
}
