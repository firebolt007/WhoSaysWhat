import { collectionSpeakers } from "./cast";
import type {
  Character,
  CharacterId,
  Collection,
  GroupId,
  Line,
  ReaderData,
} from "./types";

type Saved = Pick<
  ReaderData,
  "userCharacters" | "builtinOverrides" | "hiddenBuiltins"
>;

// Characters as the rest of the code sees them (doc/READER_DATA_V2.md):
// built-ins with the user's overrides applied, then user characters.

/** Every character, hidden built-ins included: for names, colours and speakers. */
export function allCharacters(builtins: Character[], data: Saved): Character[] {
  const overrides = new Map(data.builtinOverrides.map((o) => [o.id, o]));
  return [
    ...builtins.map((c) => {
      const override = overrides.get(c.id);
      return override
        ? {
            ...c,
            color: override.color ?? c.color,
            defaultModelId: override.defaultModelId ?? c.defaultModelId,
          }
        : c;
    }),
    ...data.userCharacters.map(
      (c): Character => ({ ...c, lineCount: 0, episodes: [] }),
    ),
  ];
}
/** Pool owners are characters or groups; group IDs start "group_". */
export function isGroupId(id: CharacterId | GroupId): id is GroupId {
  return id.startsWith("group_");
}
/** Whether a character speaks a line; any string compares, nothing is stored. */
export function speaks(line: Pick<Line, "speakers">, id?: string | null): boolean {
  return !!id && line.speakers.some((speaker) => speaker === id);
}
type Lookup = (id: string) => Character | undefined;
/** A line's speakers by name, joined with ・; 未标注 when unknown. */
export function speakerNames(line: Pick<Line, "speakers">, character: Lookup): string {
  return (
    line.speakers.map((id) => character(id)?.name ?? "未标注").join("・") ||
    "未标注"
  );
}
/** The first speaker's colour, grey when unknown. */
export function speakerColor(line: Pick<Line, "speakers">, character: Lookup): string {
  return character(line.speakers[0])?.color ?? "#686966";
}
/**
 * Set a character's default model; null restores the site's (a built-in's
 * override is dropped) or the chibi (a user character).
 */
export function setDefaultModel(
  data: Pick<ReaderData, "builtinOverrides" | "userCharacters">,
  id: CharacterId,
  modelId: string | null,
): void {
  const user = data.userCharacters.find((c) => c.id === id);
  if (user) {
    user.defaultModelId = modelId ?? "chibi";
    user.updatedAt = new Date().toISOString();
    return;
  }
  let override = data.builtinOverrides.find((o) => o.id === id);
  if (!override && modelId === null) return;
  if (!override) data.builtinOverrides.push((override = { id }));
  if (modelId === null) delete override.defaultModelId;
  else override.defaultModelId = modelId;
  if (override.color === undefined && override.defaultModelId === undefined)
    data.builtinOverrides = data.builtinOverrides.filter((o) => o !== override);
}
/** The card's colour: a built-in's override, or a user character's own. */
export function setColor(
  data: Pick<ReaderData, "builtinOverrides" | "userCharacters">,
  id: CharacterId,
  color: string,
): void {
  const user = data.userCharacters.find((c) => c.id === id);
  if (user) {
    user.color = color;
    user.updatedAt = new Date().toISOString();
    return;
  }
  const override = data.builtinOverrides.find((o) => o.id === id);
  if (override) override.color = color;
  else data.builtinOverrides.push({ id, color });
}
/** A user character's name; a blank name is refused. Built-in names are read-only. */
export function renameCharacter(
  data: Pick<ReaderData, "userCharacters">,
  id: CharacterId,
  name: string,
): boolean {
  const user = data.userCharacters.find((c) => c.id === id);
  if (!user || !name.trim()) return false;
  user.name = name.trim();
  user.updatedAt = new Date().toISOString();
  return true;
}
/**
 * Hide a built-in from the character page: it leaves the cast (main passes
 * to the first other) and its groups stay inactive (READER_DATA_V2.md).
 */
export function hideBuiltin(
  data: Pick<ReaderData, "hiddenBuiltins" | "settings">,
  id: CharacterId,
): void {
  if (!data.hiddenBuiltins.includes(id)) data.hiddenBuiltins.push(id);
  const settings = data.settings;
  settings.others = settings.others.filter((other) => other !== id);
  if (settings.main === id) settings.main = settings.others.shift() ?? null;
  settings.castDismissed = settings.castDismissed.filter((other) => other !== id);
}
/** Show a hidden built-in again: backstage, outside the cast. */
export function showBuiltin(
  data: Pick<ReaderData, "hiddenBuiltins">,
  id: CharacterId,
): void {
  data.hiddenBuiltins = data.hiddenBuiltins.filter((other) => other !== id);
}
/**
 * 「出现在」 on the card: the original when the character has lines there,
 * then the user's collections it speaks in. Off-stage lists never count.
 */
export function appearsIn(
  character: Pick<Character, "id" | "lineCount">,
  collections: Collection[],
  speakersOf: (lineId: string) => readonly CharacterId[],
): Collection[] {
  return collections.filter((c) =>
    c.type === "orig"
      ? character.lineCount > 0
      : c.type === "user" &&
        collectionSpeakers(c, speakersOf).includes(character.id),
  );
}
/** The characters offered in pickers and lists: hidden built-ins left out. */
export function visibleCharacters(
  builtins: Character[],
  data: Saved,
): Character[] {
  const hidden = new Set(data.hiddenBuiltins);
  return allCharacters(builtins, data).filter((c) => !hidden.has(c.id));
}
