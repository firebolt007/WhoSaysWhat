import type { Character, CharacterId, GroupId, Line, ReaderData } from "./types";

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
/** The characters offered in pickers and lists: hidden built-ins left out. */
export function visibleCharacters(
  builtins: Character[],
  data: Saved,
): Character[] {
  const hidden = new Set(data.hiddenBuiltins);
  return allCharacters(builtins, data).filter((c) => !hidden.has(c.id));
}
