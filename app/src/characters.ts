import { BACKSTAGE, backstageModels, heavyChecked, type IsHeavy } from "./backstage";
import { collectionSpeakers } from "./cast";
import { CHIBI, storedModelId } from "./chibi/id";
import { removeLines } from "./lines";
import { newId, newPool } from "./store";
import type {
  CastSettings,
  Character,
  CharacterOverride,
  CharacterId,
  Collection,
  Group,
  GroupId,
  Line,
  ReaderData,
  UserCharacter,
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
            backstageModelIds: backstageModels(override),
            noBaseModelIds: override.noBaseModelIds,
          }
        : c;
    }),
    ...data.userCharacters.map(
      (c): Character => ({
        ...c,
        backstageModelIds: backstageModels(c),
        lineCount: 0,
        episodes: [],
      }),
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
/**
 * A line's speakers by name, joined with ・: its characters, then the names
 * the site has no character for; 未标注 when it has neither.
 */
export function speakerNames(
  line: Pick<Line, "speakers" | "otherSpeakers">,
  character: Lookup,
): string {
  const names = [
    ...line.speakers.flatMap((id) => character(id)?.name ?? []),
    ...(line.otherSpeakers ?? []),
  ];
  return names.join("・") || "未标注";
}
/** The first speaker's colour, grey when unknown. */
export function speakerColor(line: Pick<Line, "speakers">, character: Lookup): string {
  return character(line.speakers[0])?.color ?? "#686966";
}
/**
 * Set a character's default model; null restores the site's (a built-in's
 * override is dropped) or the chibi (a user character). A chibi is saved as
 * "chibi" (chibi/id.ts).
 */
export function setDefaultModel(
  data: Pick<ReaderData, "builtinOverrides" | "userCharacters">,
  id: CharacterId,
  chosen: string | null,
): void {
  const modelId = chosen === null ? null : storedModelId(chosen);
  const user = data.userCharacters.find((c) => c.id === id);
  if (user) {
    user.defaultModelId = modelId ?? CHIBI;
    user.updatedAt = new Date().toISOString();
    return;
  }
  let override = data.builtinOverrides.find((o) => o.id === id);
  if (!override && modelId === null) return;
  if (!override) data.builtinOverrides.push((override = { id }));
  if (modelId === null) delete override.defaultModelId;
  else override.defaultModelId = modelId;
  pruneOverride(data, override);
}
/** An override that changes nothing is dropped. */
function pruneOverride(
  data: Pick<ReaderData, "builtinOverrides">,
  override: CharacterOverride,
): void {
  if (
    override.color === undefined &&
    override.defaultModelId === undefined &&
    override.backstageModelIds === undefined &&
    override.noBaseModelIds === undefined
  )
    data.builtinOverrides = data.builtinOverrides.filter((o) => o !== override);
}
/** Store only the pictures whose owners chose to hide the base. */
export function toggleImageBase(
  data: Pick<ReaderData, "userCharacters" | "builtinOverrides">,
  id: CharacterId,
  modelId: string,
): void {
  const user = data.userCharacters.find((c) => c.id === id);
  let target = user ?? data.builtinOverrides.find((o) => o.id === id);
  if (!target) data.builtinOverrides.push((target = { id }));
  const off = new Set(target.noBaseModelIds);
  if (!off.delete(modelId)) off.add(modelId);
  if (off.size) target.noBaseModelIds = [...off];
  else delete target.noBaseModelIds;
  if (user) user.updatedAt = new Date().toISOString();
  else pruneOverride(data, target);
}
/**
 * The card's backstage check mark: check or uncheck a model (as saved, the
 * chibi is "chibi"). Checking a heavy model beyond the cap is refused with
 * "full" (「太多人啦」); unchecking is always allowed.
 */
export function toggleBackstage(
  data: Pick<
    ReaderData,
    "userCharacters" | "builtinOverrides" | "hiddenBuiltins"
  >,
  id: CharacterId,
  chosen: string,
  isHeavy: IsHeavy,
): "checked" | "unchecked" | "full" {
  const modelId = storedModelId(chosen);
  const user = data.userCharacters.find((c) => c.id === id);
  const override = user
    ? undefined
    : data.builtinOverrides.find((o) => o.id === id);
  const current = backstageModels(user ?? override ?? {});
  const checking = !current.includes(modelId);
  if (
    checking &&
    isHeavy(id, modelId) &&
    heavyChecked(data, isHeavy) >= BACKSTAGE.heavyCap
  )
    return "full";
  const next = checking
    ? [...current, modelId]
    : current.filter((m) => m !== modelId);
  if (user) {
    user.backstageModelIds = next;
    user.updatedAt = new Date().toISOString();
  } else {
    const target = override ?? { id };
    if (!override) data.builtinOverrides.push(target);
    // Only the chibi checked is the default: nothing to keep.
    if (next.length === 1 && next[0] === CHIBI) delete target.backstageModelIds;
    else target.backstageModelIds = next;
    pruneOverride(data, target);
  }
  return checking ? "checked" : "unchecked";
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
  leaveCast(data.settings, id);
}
/** Off the cast for good: main passes to the first other, or nobody. */
function leaveCast(settings: CastSettings, id: string): void {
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
/**
 * 「放进后台」: a user character drawn as the stick chibi, with an empty
 * off-stage list, outside the cast. A blank name is refused.
 */
export function createCharacter(
  data: ReaderData,
  name: string,
  color: string,
): UserCharacter | null {
  if (!name.trim()) return null;
  const now = new Date().toISOString();
  const character: UserCharacter = {
    id: newId("ch") as CharacterId, // the code that creates characters brands
    origin: "user",
    name: name.trim(),
    aliases: [],
    color,
    defaultModelId: "chibi",
    backstageModelIds: [CHIBI],
    chibi: { base: "stick" },
    createdAt: now,
    updatedAt: now,
  };
  data.userCharacters.push(character);
  data.collections.push(
    newPool({
      ...character,
      backstageModelIds: [CHIBI],
      lineCount: 0,
      episodes: [],
    }),
  );
  return character;
}
/** What deleting a user character touches, for its confirmation. */
export interface DeletionImpact {
  /** Lines it speaks, by collection; lists deleted with it left out. */
  collections: { collection: Collection; lines: string[] }[];
  /** Groups it belongs to: deleted with it. */
  groups: Group[];
  /** Lines in its own off-stage list. */
  poolLines: number;
}
export function deletionImpact(
  data: Pick<ReaderData, "collections" | "groups" | "userLines">,
  id: string,
): DeletionImpact {
  const groups = data.groups.filter((g) => g.memberIds.some((m) => m === id));
  const owners = new Set<string>([id, ...groups.map((g) => g.id)]);
  const speaking = new Set(
    data.userLines
      .filter((line) => line.speakerIds.some((s) => s === id))
      .map((line) => line.id),
  );
  const collections = data.collections
    .filter((c) => !(c.type === "pool" && c.owner && owners.has(c.owner)))
    .map((collection) => ({
      collection,
      lines: (collection.lines ?? []).filter((l) => speaking.has(l)),
    }))
    .filter((entry) => entry.lines.length);
  const pool = data.collections.find(
    (c) => c.type === "pool" && c.owner === id,
  );
  return { collections, groups, poolLines: pool?.lines?.length ?? 0 };
}
/** What happens to the lines a deleted character speaks elsewhere. */
export type LineChoice =
  | { kind: "unassign" }
  | { kind: "reassign"; to: CharacterId }
  | { kind: "delete" };
/**
 * Delete a user character (READER_DATA_V2.md, "Creating and deleting"): its
 * lines elsewhere are left unassigned, given to another character, or deleted
 * (a line shared with others keeps them); its off-stage list, its groups with
 * their lists, its line appearances and its cast places go. Returns the owners
 * whose models the caller deletes: the character and its groups.
 */
export function deleteCharacter(
  data: ReaderData,
  id: CharacterId,
  choice: LineChoice,
): (CharacterId | GroupId)[] {
  if (!data.userCharacters.some((c) => c.id === id)) return [];
  const impact = deletionImpact(data, id);
  for (const { collection, lines } of impact.collections) {
    const gone: string[] = [];
    for (const lineId of lines) {
      const line = data.userLines.find((l) => l.id === lineId);
      if (!line) continue;
      const others = line.speakerIds.filter((s) => s !== id);
      if (choice.kind === "delete" && !others.length) gone.push(lineId);
      else if (choice.kind === "reassign")
        line.speakerIds = [
          ...new Set(line.speakerIds.map((s) => (s === id ? choice.to : s))),
        ];
      else line.speakerIds = others;
    }
    removeLines(data, collection, gone);
  }
  const owners = [id, ...impact.groups.map((g) => g.id)];
  for (const pool of data.collections.filter(
    (c) => c.type === "pool" && c.owner && owners.includes(c.owner),
  )) {
    data.collections = data.collections.filter((c) => c !== pool);
    removeLines(data, pool, [...(pool.lines ?? [])]);
  }
  for (const collection of data.collections)
    for (const [lineId, looks] of Object.entries(collection.avatars?.lines ?? {})) {
      delete looks[id];
      if (!Object.keys(looks).length) delete collection.avatars!.lines[lineId];
    }
  data.groups = data.groups.filter((g) => !impact.groups.includes(g));
  leaveCast(data.settings, id);
  data.userCharacters = data.userCharacters.filter((c) => c.id !== id);
  return owners;
}
