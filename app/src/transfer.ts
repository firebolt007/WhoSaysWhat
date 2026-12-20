import { avatarPreferences } from "./avatar/appearance";
import { allCharacters } from "./characters";
import { ensurePools, newId } from "./store";
import type { Character, Collection, ReaderData } from "./types";

// Export, share links and import: plain functions over the saved data.
// Callers validate (validateData), persist, render and notify.
// Import still keeps line IDs unless they collide; v2 gives fresh IDs (step 4).

/** One collection as a backup file: with the original's notes and models for its lines. */
export function exportCollection(
  data: ReaderData,
  collection: Collection,
): ReaderData {
  const ids = new Set([
    ...(collection.lines ?? []),
    ...Object.keys(collection.notes),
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
        ? [collection]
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
              notes: Object.fromEntries(
                Object.entries(original.notes).filter(([id]) => ids.has(id)),
              ),
            },
            collection,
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
 * Merge a validated backup into the saved data. Returns the ID of the last
 * user collection added, the one to open.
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
  const remap = new Map<string, string>();
  for (const line of imported.userLines) {
    const duplicate = data.userLines.find((l) => l.id === line.id);
    if (duplicate && JSON.stringify(duplicate) !== JSON.stringify(line))
      remap.set(line.id, newId("U"));
    const id = remap.get(line.id) ?? line.id;
    if (!data.userLines.some((l) => l.id === id))
      data.userLines.push({ ...line, id });
  }
  for (const incoming of imported.collections) {
    if (
      incoming.type === "pool" &&
      !(incoming.owner && characters.has(incoming.owner))
    )
      continue;
    const copy = structuredClone(incoming);
    copy.lines = copy.lines?.map((id) => remap.get(id) ?? id);
    copy.notes = Object.fromEntries(
      Object.entries(copy.notes).map(([id, value]) => [
        remap.get(id) ?? id,
        value,
      ]),
    );
    if (copy.avatars)
      copy.avatars.lines = Object.fromEntries(
        Object.entries(copy.avatars.lines).map(([id, value]) => [
          remap.get(id) ?? id,
          value,
        ]),
      );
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
      opened = copy.id;
    } else if (existing) {
      existing.notes = { ...existing.notes, ...copy.notes };
      if (copy.avatars) {
        const target = avatarPreferences(existing);
        Object.assign(target.defaults, copy.avatars.defaults);
        for (const [uuid, characters] of Object.entries(copy.avatars.lines))
          target.lines[uuid] = { ...target.lines[uuid], ...characters };
      }
      if (existing.type === "pool")
        existing.lines = [
          ...new Set([...(existing.lines ?? []), ...(copy.lines ?? [])]),
        ];
    } else if (copy.type === "pool") {
      if (data.collections.some((c) => c.id === copy.id)) copy.id = newId("c");
      data.collections.push(copy);
    }
  }
  data.locations = { ...data.locations, ...imported.locations };
  ensurePools(data, allCharacters(builtins, data));
  return opened;
}
