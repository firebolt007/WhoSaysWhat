import type { CastSettings, Character, CharacterId, Collection, GroupId, Languages, ReaderData } from "./types";
import { collectionSpeakers, normalizeCast } from "./cast";
import { allCharacters, isGroupId, visibleCharacters } from "./characters";
import { groupName } from "./groups";

const KEY = "whosayswhat.reader.v2";
export const defaultDisplay = () => ({ ja: true, zh: true, note: true });
export const backstageLanguages = (settings: CastSettings): Languages =>
  settings.backstageLanguages ?? { ja: true, zh: true };
export const newId = (prefix: string) => `${prefix}_${crypto.randomUUID()}`;
export function newCollection(name: string): Collection {
  return {
    id: newId("c"),
    type: "user",
    name,
    lines: [],
    notes: {},
    display: defaultDisplay(),
  };
}
/** A character's off-stage list (台下台词). Found by `owner`, never by its ID. */
/** A character's or a group's off-stage list (台下台词), empty. */
export function newPool(owner: { id: CharacterId | GroupId; name: string }): Collection {
  return {
    id: newId("c"),
    type: "pool",
    owner: owner.id,
    name: `${owner.name}的台下台词`,
    lines: [],
    notes: {},
    display: defaultDisplay(),
  };
}
/** The off-stage list of a character or a group, never one of its scripts. */
export function offStagePool(
  data: Pick<ReaderData, "collections">,
  owner: CharacterId | GroupId,
): Collection | undefined {
  return data.collections.find((c) => c.type === "pool" && !c.script && c.owner === owner);
}
/**
 * Give every known character exactly one off-stage list: drop lists of unknown
 * owners, create missing ones and merge duplicates into the first.
 */
export function ensurePools(data: ReaderData, characters: Character[]): void {
  // Groups own pools too; theirs are kept while the group exists, and a
  // group without one gets one (guide step 10c), whatever scripts it has.
  const known = new Set<string>([
    ...characters.map((c) => c.id),
    ...data.groups.map((g) => g.id),
  ]);
  data.collections = data.collections.filter(
    (c) => c.type !== "pool" || (!!c.owner && known.has(c.owner)),
  );
  for (const character of characters) {
    const [pool, ...extra] = data.collections.filter(
      (c) => c.type === "pool" && c.owner === character.id,
    );
    if (!pool) {
      data.collections.push(newPool(character));
      continue;
    }
    for (const duplicate of extra) {
      pool.lines = [...new Set([...(pool.lines ?? []), ...(duplicate.lines ?? [])])];
      pool.notes = { ...duplicate.notes, ...pool.notes };
      if (duplicate.avatars)
        pool.avatars = {
          lines: { ...duplicate.avatars.lines, ...pool.avatars?.lines },
        };
    }
    data.collections = data.collections.filter((c) => !extra.includes(c));
  }
  const names = new Map<string, string>(characters.map((c) => [c.id, c.name]));
  for (const group of data.groups)
    if (!offStagePool(data, group.id))
      data.collections.push(
        newPool({ id: group.id, name: groupName(group, (id) => names.get(id)) }),
      );
}
// The first visit starts with an empty cast (doc/CHARACTER_PAGE_V2.md §1):
// the user picks who goes on stage.
export function initialData(characters: Character[]): ReaderData {
  return {
    version: 2,
    userCharacters: [],
    builtinOverrides: [],
    hiddenBuiltins: [],
    groups: [],
    collections: [
      {
        id: "orig",
        type: "orig",
        name: "原作台词",
        notes: {},
        display: defaultDisplay(),
      },
      ...characters.map(newPool),
    ],
    userLines: [],
    settings: {
      main: null,
      cast: [],
      collectionId: "orig",
    },
    locations: {},
  };
}
const sources = new Set(["custom", "anime", "manga", "fan", "other"]);
const forbiddenKeys = new Set(["__proto__", "constructor", "prototype"]);
function safeRecord(value: unknown): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).every((key) => !forbiddenKeys.has(key))
  );
}
export function validateData(value: unknown, lineSpeakers?: ReadonlyMap<string, readonly CharacterId[]>): ReaderData {
  if (
    !safeRecord(value) ||
    value.version !== 2 ||
    !Array.isArray(value.collections) ||
    !Array.isArray(value.userLines) ||
    !safeRecord(value.settings) ||
    (value.settings.main !== null && typeof value.settings.main !== "string") ||
    typeof value.settings.collectionId !== "string" ||
    !["undefined", "boolean"].includes(typeof value.settings.showGintama) ||
    !["undefined", "boolean"].includes(typeof value.settings.showGintamaGuests) ||
    (value.settings.foldedSpeakers !== undefined && !strings(value.settings.foldedSpeakers)) ||
    !(value.settings.cast === undefined
      ? [value.settings.others, value.settings.castDismissed]
      : [value.settings.cast]).every(
      (ids) => Array.isArray(ids) && ids.every((v) => typeof v === "string"),
    )
  )
    throw new Error("不是有效的台词集备份");
  const ids = new Set<string>();
  for (const c of value.collections) {
    if (
      !safeRecord(c) ||
      typeof c.id !== "string" ||
      ids.has(c.id) ||
      typeof c.name !== "string" ||
      !["orig", "pool", "user"].includes(String(c.type)) ||
      !safeRecord(c.notes) ||
      !safeRecord(c.display) ||
      !Object.values(c.notes).every((v) => typeof v === "string") ||
      !Object.values(c.display).every((v) => typeof v === "boolean") ||
      (c.type === "orig"
        ? c.id !== "orig"
        : !Array.isArray(c.lines) ||
          !c.lines.every((v) => typeof v === "string")) ||
      (c.type === "pool" && typeof c.owner !== "string") ||
      (c.script !== undefined &&
        (c.script !== true || c.type !== "pool" || !isGroupId(c.owner as GroupId)))
    )
      throw new Error("台词集格式无效");
    if (c.avatars !== undefined) {
      const a = c.avatars;
      if (
        !safeRecord(a) ||
        !safeRecord(a.lines) ||
        !Object.values(a.lines).every(
          (characters) =>
            safeRecord(characters) &&
            Object.values(characters).every(
              (line) =>
                safeRecord(line) &&
                (line.modelId === undefined ||
                  typeof line.modelId === "string") &&
                (line.motionByModel === undefined ||
                  (safeRecord(line.motionByModel) &&
                    Object.values(line.motionByModel).every(
                      (v) => v === null || typeof v === "string",
                    ))) &&
                safeRecord(line.stateByModel) &&
                Object.values(line.stateByModel).every(
                  (v) => v === null || typeof v === "string",
                ),
            ),
        )
      )
        throw new Error("头像设置格式无效");
    }
    ids.add(c.id);
    c.display = { ...defaultDisplay(), ...c.display };
  }
  const customIds = new Set<string>();
  for (const l of value.userLines) {
    if (
      !safeRecord(l) ||
      typeof l.id !== "string" ||
      !l.id.startsWith("U_") ||
      customIds.has(l.id) ||
      typeof l.ja !== "string" ||
      typeof l.zh !== "string" ||
      !["dialogue", "annotation"].includes(String(l.kind)) ||
      !Array.isArray(l.speakerIds) ||
      !l.speakerIds.every((v) => typeof v === "string") ||
      (l.kind === "annotation" && l.speakerIds.length > 0) ||
      (l.copiedFrom !== undefined && typeof l.copiedFrom !== "string") ||
      (l.origin !== undefined &&
        (!safeRecord(l.origin) ||
          typeof l.origin.uuid !== "string" ||
          !["episode", "start_ms", "end_ms"].every(
            (key) => typeof (l.origin as Record<string, unknown>)[key] === "number",
          ))) ||
      !sources.has(String(l.source))
    )
      throw new Error("自写台词格式无效");
    customIds.add(l.id);
  }
  validateCharacters(value);
  if (!value.collections.some((c) => c.type === "orig"))
    throw new Error("缺少原作台词集");
  value.locations ??= {};
  if (
    !safeRecord(value.locations) ||
    !Object.values(value.locations).every(
      (v) => Number.isInteger(v) && Number(v) > 0,
    )
  )
    throw new Error("集数索引格式无效");
  // The backstage-only 「显示银魂人物」 became the site-wide 「属性开启」.
  const rawSettings = value.settings;
  const languages = rawSettings.backstageLanguages;
  if (languages !== undefined) {
    if (
      !safeRecord(languages) ||
      typeof languages.ja !== "boolean" ||
      typeof languages.zh !== "boolean" ||
      !(languages.ja || languages.zh)
    ) throw new Error("后台语言设置无效");
    rawSettings.backstageLanguages = { ja: languages.ja, zh: languages.zh };
  }
  if ("showGintamaGuests" in rawSettings) {
    rawSettings.showGintama ??= rawSettings.showGintamaGuests;
    delete rawSettings.showGintamaGuests;
  }
  const data = value as unknown as ReaderData;
  const settings = data.settings;
  if (value.settings.cast === undefined) {
    const dismissed = new Set(value.settings.castDismissed as string[]);
    settings.cast = [...(settings.main ? [settings.main] : []), ...(value.settings.others as CharacterId[])];
    const selected = data.collections.find((c) => c.id === settings.collectionId);
    if (selected?.type === "user" && settings.cast.length) {
      const speakers = collectionSpeakers(selected, (id) =>
        data.userLines.find((line) => line.id === id)?.speakerIds ?? lineSpeakers?.get(id) ?? [],
      );
      settings.cast = [...new Set([...settings.cast, ...speakers.filter((id) => !dismissed.has(id))])];
    }
  }
  delete value.settings.others;
  delete value.settings.castDismissed;
  return data;
}
const strings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((v) => typeof v === "string");
const optionalString = (value: unknown) =>
  value === undefined || typeof value === "string";
function validateCharacters(value: Record<string, unknown>) {
  const ids = new Set<string>();
  const fresh = (id: unknown, prefix: string) =>
    typeof id === "string" && id.startsWith(prefix) && !ids.has(id) && !!ids.add(id);
  if (
    !Array.isArray(value.userCharacters) ||
    !value.userCharacters.every(
      (c) =>
        safeRecord(c) &&
        fresh(c.id, "ch_") &&
        c.origin === "user" &&
        typeof c.name === "string" &&
        !!c.name.trim() &&
        strings(c.aliases) &&
        typeof c.color === "string" &&
        typeof c.defaultModelId === "string" &&
        (c.backstageModelIds === undefined || strings(c.backstageModelIds)) &&
        (c.noBaseModelIds === undefined || strings(c.noBaseModelIds)) &&
        (c.chibi === undefined || safeRecord(c.chibi)) &&
        typeof c.createdAt === "string" &&
        typeof c.updatedAt === "string",
    ) ||
    !Array.isArray(value.builtinOverrides) ||
    !value.builtinOverrides.every(
      (o) =>
        safeRecord(o) &&
        fresh(o.id, "") &&
        optionalString(o.color) &&
        optionalString(o.defaultModelId) &&
        (o.backstageModelIds === undefined || strings(o.backstageModelIds)) &&
        (o.noBaseModelIds === undefined || strings(o.noBaseModelIds)),
    ) ||
    !strings(value.hiddenBuiltins) ||
    !Array.isArray(value.groups) ||
    !value.groups.every(
      (g) =>
        safeRecord(g) &&
        fresh(g.id, "group_") &&
        strings(g.memberIds) &&
        new Set(g.memberIds).size === g.memberIds.length &&
        g.memberIds.length >= 2 &&
        g.memberIds.length <= 3 &&
        typeof g.defaultModelId === "string",
    )
  )
    throw new Error("角色数据格式无效");
}
/**
 * The card's backstage check marks are gone (2026-12-26: a figure shows its
 * chibi until the switch button changes it): older saved data drops its
 * `backstageModelIds`, and a built-in override left with nothing goes.
 */
export function dropBackstageChecks(data: ReaderData): void {
  const old = (record: object) => delete (record as { backstageModelIds?: unknown }).backstageModelIds;
  data.userCharacters.forEach(old);
  data.builtinOverrides.forEach(old);
  data.builtinOverrides = data.builtinOverrides.filter(
    (o) => o.color !== undefined || o.defaultModelId !== undefined,
  );
}
/** `builtins` are the site's characters; user characters come from saved data. */
export function loadData(builtins: Character[], lineSpeakers?: ReadonlyMap<string, readonly CharacterId[]>): {
  data: ReaderData;
  warning?: string;
} {
  const defaults = initialData(builtins);
  try {
    const saved = localStorage.getItem(KEY);
    if (!saved) return { data: defaults };
    const data = validateData(JSON.parse(saved), lineSpeakers);
    dropBackstageChecks(data);
    ensurePools(data, allCharacters(builtins, data));
    normalizeCast(
      data.settings,
      new Set(visibleCharacters(builtins, data).map((c) => c.id)),
    );
    // The reader opens the original and personal collections, never a pool.
    if (
      !data.collections.some(
        (c) => c.id === data.settings.collectionId && c.type !== "pool",
      )
    )
      data.settings.collectionId = "orig";
    return { data };
  } catch {
    return {
      data: defaults,
      warning: "无法读取本地备份。原记录仍保留，请先导出或检查浏览器存储。",
    };
  }
}
export function saveData(data: ReaderData) {
  localStorage.setItem(KEY, JSON.stringify(data));
}
export function noteFor(data: ReaderData, collection: Collection, id: string) {
  return (
    collection.notes[id] ??
    data.collections.find((c) => c.id === "orig")?.notes[id] ??
    ""
  );
}
/**
 * Sort by `order`; a line without a place in the original (order undefined)
 * stays after the line before it.
 */
export function sortedWithCustomAnchors(
  ids: string[],
  order: (id: string) => number | undefined,
) {
  const blocks: { anchor: number; ids: string[] }[] = [{ anchor: -1, ids: [] }];
  for (const id of ids) {
    const anchor = order(id);
    if (anchor !== undefined) blocks.push({ anchor, ids: [id] });
    else blocks[blocks.length - 1].ids.push(id);
  }
  return blocks
    .sort((a, b) => a.anchor - b.anchor)
    .flatMap((block) => block.ids);
}
