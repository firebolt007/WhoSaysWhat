import { CHIBI } from "./chibi/id";
import type { Character, CharacterId, ReaderData } from "./types";

// The backstage rules (doc/CHARACTER_PAGE_V2.md §3 "Who appears" and "Model
// pool"). Models are checked for the backstage on the character card; heavy
// models (Live2D, PNGTuber) share a pool. The numbers are provisional.

export const BACKSTAGE = {
  /** Heavy models all characters together may check. */
  heavyCap: 8,
  /** Heavy models loaded at once (step 8c). */
  heavyBudget: 3,
  /** Characters on the veranda at most (step 8c). */
  capacity: 12,
} as const;

export const HEAVY_KINDS: ReadonlySet<string> = new Set(["live2d", "pngtuber"]);

/** A character's checked models, as saved; missing means only the chibi. */
export function backstageModels(character: {
  backstageModelIds?: readonly string[];
}): string[] {
  return [...(character.backstageModelIds ?? [CHIBI])];
}

/** Whether a saved model ID of this owner is heavy. */
export type IsHeavy = (ownerId: CharacterId, modelId: string) => boolean;

/**
 * Heavy models checked by every character that can appear: user characters
 * and built-ins with their checks changed. Hidden built-ins do not count.
 */
export function heavyChecked(
  data: Pick<ReaderData, "userCharacters" | "builtinOverrides" | "hiddenBuiltins">,
  isHeavy: IsHeavy,
): number {
  const hidden = new Set<string>(data.hiddenBuiltins);
  const owners = [
    ...data.userCharacters,
    ...data.builtinOverrides.filter((o) => !hidden.has(o.id)),
  ];
  return owners.reduce(
    (sum, owner) =>
      sum +
      backstageModels(owner).filter((id) => isHeavy(owner.id, id)).length,
    0,
  );
}

/**
 * Who is on the veranda: characters with a checked model, off the cast (cast
 * members have gone on stage), not floating, and not Gintama characters when
 * 「显示银魂人物」 is off. `characters` are the visible ones (no hidden
 * built-ins).
 */
export function whoAppears(
  characters: readonly Character[],
  options: {
    cast: ReadonlySet<string>;
    floating: ReadonlySet<string>;
    showGintama: boolean;
  },
): Character[] {
  return characters.filter(
    (c) =>
      backstageModels(c).length > 0 &&
      !options.cast.has(c.id) &&
      !options.floating.has(c.id) &&
      (options.showGintama || c.origin !== "builtin"),
  );
}

/**
 * The capacity is a safety cap: over it, a random pick that stays for the
 * visit (`kept`, the previous pick, keeps its members while they qualify).
 */
export function withinCapacity(
  ids: readonly CharacterId[],
  kept: readonly CharacterId[] | undefined,
  random: () => number,
  capacity: number = BACKSTAGE.capacity,
): CharacterId[] {
  if (ids.length <= capacity) return [...ids];
  const staying = ids.filter((id) => kept?.includes(id));
  const others = ids.filter((id) => !staying.includes(id));
  shuffle(others, random);
  const picked = new Set([...staying, ...others].slice(0, capacity));
  return ids.filter((id) => picked.has(id));
}

/**
 * The model each figure shows (saved IDs). A previous look stays while it is
 * still checked and, for a heavy model, within the budget. The priority
 * figure (its card is open) goes first, then figures keeping a heavy model,
 * then the rest. A new look is picked at random among the checked models,
 * heavy ones only while a slot is free; with only heavy models and no slot,
 * the chibi stands in.
 */
export function assignLooks(
  figures: readonly { id: CharacterId; models: readonly string[] }[],
  previous: ReadonlyMap<string, string>,
  isHeavy: IsHeavy,
  options: { priority?: string | null; random: () => number; budget?: number },
): Map<CharacterId, string> {
  const rank = (f: (typeof figures)[number]) => {
    if (f.id === options.priority) return 0;
    const kept = previous.get(f.id);
    return kept && f.models.includes(kept) && isHeavy(f.id, kept) ? 1 : 2;
  };
  const ordered = figures
    .map((figure, index) => ({ figure, index }))
    .sort((a, b) => rank(a.figure) - rank(b.figure) || a.index - b.index)
    .map(({ figure }) => figure);
  let slots = options.budget ?? BACKSTAGE.heavyBudget;
  const looks = new Map<CharacterId, string>();
  for (const { id, models } of ordered) {
    const heavy = (m: string) => isHeavy(id, m);
    const kept = previous.get(id);
    let look: string;
    if (kept && models.includes(kept) && (!heavy(kept) || slots > 0))
      look = kept;
    else {
      const allowed = slots > 0 ? [...models] : models.filter((m) => !heavy(m));
      look = allowed.length
        ? allowed[Math.floor(options.random() * allowed.length)]!
        : CHIBI;
    }
    if (heavy(look)) slots--;
    looks.set(id, look);
  }
  return looks;
}

function shuffle<T>(items: T[], random: () => number): void {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j]!, items[i]!];
  }
}
