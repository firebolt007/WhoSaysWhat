import type { Chibi } from "../types";

// The chibi's model ID (doc/READER_DATA_V2.md, "Chibi"). Saved data uses the
// one word "chibi" for every character's chibi, always under its owner. In
// memory each chibi gets its own ID, so that one ID always means one
// picture: the stage, the floating window, the picker and the caches then
// treat it like any other model. The library builds that ID when it reads
// "chibi" (AvatarLibrary.get with the owner, and defaultFor); writing turns
// it back with `storedModelId`.

/** The reserved model ID in saved data. */
export const CHIBI = "chibi";

/** What the chibi is drawn from: its design and its owner's colour. */
export interface ChibiLook {
  base: Chibi["base"];
  outfit?: string;
  color: string;
}

/** Group members are ordered from the ground up. The stack is computed from the roster. */
export type ChibiDesign = ChibiLook | { members: ChibiLook[] };

/** A missing `chibi` uses the figure in the owner's robe colour. */
export function chibiLook(owner: { color: string; chibi?: Chibi }): ChibiLook {
  return {
    base: owner.chibi?.base ?? "stick",
    ...(owner.chibi?.outfit ? { outfit: owner.chibi.outfit } : {}),
    color: owner.color,
  };
}

/**
 * The in-memory ID: "chibi:<look>:<owner>". The look is part of it, so a
 * new colour is a new ID and every cache and canvas redraws.
 */
export function chibiId(ownerId: string, look: ChibiDesign): string {
  let hash = 0;
  for (const char of JSON.stringify(look))
    hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
  return `${CHIBI}:${hash.toString(16)}:${ownerId}`;
}

export function isChibiId(id: string | null | undefined): boolean {
  return !!id && (id === CHIBI || id.startsWith(`${CHIBI}:`));
}

/** The owner an in-memory chibi ID was made for. */
export function chibiOwner(id: string): string | undefined {
  if (!id.startsWith(`${CHIBI}:`)) return undefined;
  const rest = id.slice(CHIBI.length + 1);
  const colon = rest.indexOf(":");
  return colon < 0 ? undefined : rest.slice(colon + 1);
}

/** The ID as saved data spells it: every chibi is "chibi". */
export function storedModelId(id: string): string {
  return isChibiId(id) ? CHIBI : id;
}
