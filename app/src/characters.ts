import type { Character, ReaderData } from "./types";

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
/** The characters offered in pickers and lists: hidden built-ins left out. */
export function visibleCharacters(
  builtins: Character[],
  data: Saved,
): Character[] {
  const hidden = new Set(data.hiddenBuiltins);
  return allCharacters(builtins, data).filter((c) => !hidden.has(c.id));
}
