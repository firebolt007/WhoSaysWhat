import type { ResolvedAppearance } from "../avatar/appearance";
import type { AvatarLibrary } from "../avatar/library";
import type { Archive } from "../data";
import type { Field } from "../lines";
import type {
  Character,
  CharacterId,
  Collection,
  Line,
  ReaderData,
  ReadingUnit,
} from "../types";

export type Page = "home" | "read" | "edit";

/**
 * What the reader's screen modules (text, selection; later edit, header and
 * stage) use of the app: its state, lookups and actions. ReaderApp in main.ts
 * provides it. Each module takes it as its first argument.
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
  editing: string;
  current: number;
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
  characters(): Character[];
  hasSelectedSpeaker(line: Line): boolean;
  focused(line: Line): boolean;
  selectionIds(): string[];
  resolveAvatar(uuid: string, characterId: CharacterId): ResolvedAppearance;
  // Actions.
  avatar(line: Line, onClick: (event: MouseEvent) => void): HTMLElement;
  openAppearance(anchor: HTMLElement, ids: string[]): void;
  persist(): void;
  render(): void;
  refresh(focusId?: string): Promise<void>;
  updateVisible(): void;
  setEpisode(episode: number): Promise<void>;
  navigate(page: Page): void;
  snapshot(): ReaderData;
  undo(before: ReaderData, selected?: string[]): void;
  // The collection's actions (main.ts; the editor page shares them until 4d).
  moveLine(from: string, target: string, after?: boolean): void;
  sortCollection(): void;
  shareCollection(): void;
  exportCollection(collection: Collection): ReaderData;
  download(value: ReaderData, name: string): void;
  confirmDelete(collection: Collection): void;
}
