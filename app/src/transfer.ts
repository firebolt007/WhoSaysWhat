import { avatarPreferences } from "./avatar/appearance";
import { allCharacters } from "./characters";
import { ensurePools, newId } from "./store";
import type { Character, Collection, CustomLine, ReaderData } from "./types";

// Export, share links and import: plain functions over the saved data.
// Callers validate (validateData), persist, render and notify.

/**
 * One collection for 「分享」 and 「导出这个台词集」, with the original's model
 * settings for its lines. Private notes (备注) are left out of every
 * collection in it; 「导出全部」 exports `data` itself, notes included.
 */
export function exportCollection(
  data: ReaderData,
  collection: Collection,
): ReaderData {
  const ids = new Set([
    ...(collection.lines ?? []),
    ...Object.keys(collection.avatars?.lines ?? {}),
  ]);
  const original = data.collections.find((c) => c.type === "orig")!;
  const speakers = new Set(
    data.userLines
      .filter((line) => ids.has(line.id))
      .flatMap((line) => line.speakerIds),
  );
  return {
    version: 2,
    // Exported files carry the user characters their lines use.
    userCharacters: data.userCharacters.filter((c) => speakers.has(c.id)),
    builtinOverrides: [],
    hiddenBuiltins: [],
    groups: [],
    collections:
      collection.type === "orig"
        ? [{ ...collection, notes: {} }]
        : [
            {
              ...original,
              avatars: original.avatars
                ? {
                    ...original.avatars,
                    lines: Object.fromEntries(
                      Object.entries(original.avatars.lines).filter(([id]) =>
                        ids.has(id),
                      ),
                    ),
                  }
                : undefined,
              notes: {},
            },
            { ...collection, notes: {} },
          ],
    userLines: data.userLines.filter((line) => ids.has(line.id)),
    settings: data.settings,
    locations: Object.fromEntries(
      Object.entries(data.locations).filter(([id]) => ids.has(id)),
    ),
  };
}

/** Share-link payload: the JSON as unpadded base64url. */
export function encodeShare(value: ReaderData): string {
  let binary = "";
  new TextEncoder().encode(JSON.stringify(value)).forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
/** The parsed JSON of a share-link payload; validate it before use. */
export function decodeShare(encoded: string): unknown {
  const binary = atob(encoded.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}

/**
 * Merge a validated backup into the saved data. Every self-written line of an
 * imported collection gets a fresh ID, so each collection owns its lines
 * (doc/READER_DATA_V2.md, "Import"). Returns the ID of the last user
 * collection added, the one to open.
 */
export function mergeImport(
  data: ReaderData,
  imported: ReaderData,
  builtins: Character[],
): string | undefined {
  let opened: string | undefined;
  // Importing characters is not designed yet: add a user character only when
  // its ID is missing here, and never change one that exists.
  const known = () =>
    new Set<string>(allCharacters(builtins, data).map((c) => c.id));
  const before = known();
  for (const character of imported.userCharacters)
    if (!before.has(character.id))
      data.userCharacters.push(structuredClone(character));
  const characters = known();
  const incomingLines = new Map(imported.userLines.map((l) => [l.id, l]));
  for (const incoming of imported.collections) {
    if (
      incoming.type === "pool" &&
      !(incoming.owner && characters.has(incoming.owner))
    )
      continue;
    const copy = structuredClone(incoming);
    // Fresh IDs for its self-written lines; original line IDs stay.
    const fresh = new Map<string, CustomLine>();
    copy.lines = copy.lines?.map((id) => {
      const line = incomingLines.get(id);
      if (!line) return id;
      const renamed = { ...structuredClone(line), id: newId("U") };
      fresh.set(id, renamed);
      return renamed.id;
    });
    const rename = <T>(record: Record<string, T>) =>
      Object.fromEntries(
        Object.entries(record).map(([id, value]) => [
          fresh.get(id)?.id ?? id,
          value,
        ]),
      );
    copy.notes = rename(copy.notes);
    if (copy.avatars) copy.avatars.lines = rename(copy.avatars.lines);
    const keep = (ids: string[]) => {
      const lines = [...fresh.values()].filter((l) => ids.includes(l.id));
      data.userLines.push(...lines);
    };
    // Off-stage lists merge by owner; other collections by ID.
    const existing = data.collections.find((c) =>
      copy.type === "pool"
        ? c.type === "pool" && c.owner === copy.owner
        : c.id === copy.id,
    );
    if (copy.type === "user") {
      if (existing) {
        copy.id = newId("c");
        copy.name += "（导入）";
      }
      data.collections.push(copy);
      keep(copy.lines ?? []);
      opened = copy.id;
    } else if (existing) {
      existing.notes = { ...existing.notes, ...copy.notes };
      if (copy.avatars) {
        const target = avatarPreferences(existing);
        for (const [uuid, characters] of Object.entries(copy.avatars.lines))
          target.lines[uuid] = { ...target.lines[uuid], ...characters };
      }
      if (existing.type === "pool") {
        // Re-importing a backup must not double the list: skip a line that
        // is already there, or whose content matches one that is.
        const content = (id: string) => {
          const line =
            [...fresh.values()].find((l) => l.id === id) ??
            data.userLines.find((l) => l.id === id);
          return line ? JSON.stringify({ ...line, id: "" }) : id;
        };
        const present = new Set((existing.lines ?? []).map(content));
        const added = (copy.lines ?? []).filter((id) => !present.has(content(id)));
        existing.lines = [...(existing.lines ?? []), ...added];
        keep(added);
      }
    } else if (copy.type === "pool") {
      if (data.collections.some((c) => c.id === copy.id)) copy.id = newId("c");
      data.collections.push(copy);
      keep(copy.lines ?? []);
    }
  }
  data.locations = { ...data.locations, ...imported.locations };
  ensurePools(data, allCharacters(builtins, data));
  return opened;
}
