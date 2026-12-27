import type { AvatarLibrary } from "../avatar/library";
import type { LineChoice } from "../characters";
import type { QuoteLibrary, ReaderQuote } from "../quotes";
import type {
  CastSettings,
  Character,
  CharacterId,
  Collection,
  GroupId,
  ReaderData,
} from "../types";

/** What the home page uses of the app (main.ts provides it). */
export interface HomeContext {
  data: ReaderData;
  readonly quotes: Pick<QuoteLibrary, "canAnswer" | "drawAnswer">;
  openQuote(quote: ReaderQuote): void;
  /** Characters offered in lists: hidden built-ins left out, all built-ins while 「属性关闭」. */
  characters(): Character[];
  /** In the floating window now (the roster marks it 「浮窗中」). */
  isFloating(id: CharacterId): boolean;
  /** Hidden built-ins, for the roster's 「已隐藏 N」. */
  hiddenCharacters(): Character[];
  character(id: string): Character | undefined;
  collection(): Collection;
  chooseCollection(collection: Collection): void;
  confirmDeleteCollection(collection: Collection): void;
  /**
   * The cast as shown: built-ins left out while 「属性关闭」 (cast.ts
   * shownCast). Read it from here; change `data.settings`.
   */
  cast(): CastSettings;
  castIds(): CharacterId[];
  isCast(id: string): boolean;
  /** The collections the picker lists, the original first. */
  pickable(): Collection[];
  lineCount(collection: Collection): number;
  avatarLibrary?: AvatarLibrary;
  /** Delete a model file and every reference to it. */
  deleteModel(modelId: string): Promise<void>;
  /** Delete a user character, its models and its groups' models. */
  removeCharacter(id: CharacterId, choice: LineChoice): Promise<void>;
  /** An original or self-written line's speakers. */
  speakersOf(lineId: string): readonly CharacterId[];
  /** Save without a redraw (typing in the card). */
  persist(): void;
  /** Save and redraw after a change to the saved data. */
  changed(): void;
  /** Redraw only: the roster or card opened or closed. */
  redraw(): void;
  start(): void;
  /** 「导入」: choose a backup or collection file. */
  importAll(): void;
  /** 「导出全部」: download everything as a backup. */
  exportAll(): void;
  /** Put the backstage scene into this redraw's page (main.ts decides who). */
  showBackstage(host: HTMLElement): void;
  /**
   * A model clicked on the open card: the figure beside the card shows it
   * until the card closes (then its own look again). Takes effect with the
   * next redraw.
   */
  previewModel(id: CharacterId, modelId: string): void;
}

/**
 * The page's own state, kept across redraws: whether the roster is pinned
 * open, which character's or group's card is open, and whether 「已隐藏」 is
 * expanded.
 */
export const view: {
  pinned: boolean;
  /** The open card: a character's, or a group's (guide step 10c). */
  card: CharacterId | GroupId | null;
  hiddenOpen: boolean;
  /** 「小组 N」 expanded in the roster (guide step 10c). */
  groupsOpen: boolean;
  /** The row reached from a backstage nameplate. */
  highlight: CharacterId | null;
  /** A character just created: it drops into the scene. */
  dropping: CharacterId | null;
} = {
  pinned: false,
  card: null,
  hiddenOpen: false,
  groupsOpen: false,
  highlight: null,
  dropping: null,
};
