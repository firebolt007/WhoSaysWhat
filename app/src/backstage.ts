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
  /** How often the heavy slots rotate, and a figure switches its look. */
  rotation: [40_000, 90_000],
  switching: [20_000, 45_000],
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
 * 「属性关闭」 (`gintamaShown`). `characters` are the visible ones (no hidden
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

interface PoolOptions {
  /** The figure whose card is open: never switched or released. */
  pinned?: string | null;
  random: () => number;
  budget?: number;
}
const pickFrom = <T>(items: readonly T[], random: () => number): T | undefined =>
  items[Math.floor(random() * items.length)];
const lightOf = (
  figure: { id: CharacterId; models: readonly string[] },
  isHeavy: IsHeavy,
  random: () => number,
) =>
  pickFrom(
    figure.models.filter((m) => !isHeavy(figure.id, m)),
    random,
  ) ?? CHIBI;

/**
 * A figure switches its look: one figure (not the pinned one) with several
 * checked models takes another of them. A light model always can; a heavy
 * one only in place of a heavy one or into a free slot. Returns the change,
 * or nothing.
 */
export function switchLook(
  figures: readonly { id: CharacterId; models: readonly string[] }[],
  looks: ReadonlyMap<string, string>,
  isHeavy: IsHeavy,
  options: PoolOptions,
): Map<CharacterId, string> {
  const budget = options.budget ?? BACKSTAGE.heavyBudget;
  const heavyNow = heavyShown(figures, looks, isHeavy);
  const choices = figures.flatMap((figure) => {
    if (figure.id === options.pinned) return [];
    const current = looks.get(figure.id);
    const holdsHeavy = current !== undefined && isHeavy(figure.id, current);
    const others = figure.models.filter(
      (m) =>
        m !== current &&
        (!isHeavy(figure.id, m) || holdsHeavy || heavyNow < budget),
    );
    return others.length ? [{ figure, others }] : [];
  });
  const choice = pickFrom(choices, options.random);
  if (!choice) return new Map();
  return new Map([
    [choice.figure.id, pickFrom(choice.others, options.random)!],
  ]);
}

/** How many of these figures show a heavy model now. */
function heavyShown(
  figures: readonly { id: CharacterId }[],
  looks: ReadonlyMap<string, string>,
  isHeavy: IsHeavy,
): number {
  return figures.filter((f) => {
    const look = looks.get(f.id);
    return look !== undefined && isHeavy(f.id, look);
  }).length;
}

/**
 * The tag's switch button: the figure takes the next of its checked models
 * after the one it shows, in their saved order, going round. As in
 * `switchLook`, a light model always can; a heavy one only in place of a
 * heavy one or into a free slot (`figures`: those shown, for the count).
 * Returns the change, or nothing.
 */
export function nextLook(
  figure: { id: CharacterId; models: readonly string[] },
  figures: readonly { id: CharacterId }[],
  looks: ReadonlyMap<string, string>,
  isHeavy: IsHeavy,
  budget: number = BACKSTAGE.heavyBudget,
): Map<CharacterId, string> {
  const current = looks.get(figure.id);
  const holdsHeavy = current !== undefined && isHeavy(figure.id, current);
  const heavyNow = heavyShown(figures, looks, isHeavy);
  const { models } = figure;
  // Showing a model that is not checked (the chibi stand-in): from the first.
  const start = current === undefined ? -1 : models.indexOf(current);
  for (let step = 1; step <= models.length; step++) {
    const model = models[(start + step) % models.length]!;
    if (model !== current && (!isHeavy(figure.id, model) || holdsHeavy || heavyNow < budget))
      return new Map([[figure.id, model]]);
  }
  return new Map();
}

/**
 * One turn of the heavy pool (a, b, c → b, c, d): the figure that has
 * waited longest for a heavy model gets one; if the slots are full, the
 * figure that has held its slot longest (not the pinned one) goes back to a
 * light model or its chibi. `turns` holds when each figure last got a slot.
 * Returns the changes, or nothing when no one is waiting.
 */
export function rotatePool(
  figures: readonly { id: CharacterId; models: readonly string[] }[],
  looks: ReadonlyMap<string, string>,
  turns: ReadonlyMap<string, number>,
  isHeavy: IsHeavy,
  options: PoolOptions,
): Map<CharacterId, string> {
  const budget = options.budget ?? BACKSTAGE.heavyBudget;
  const heavy = (f: { id: CharacterId }) => {
    const look = looks.get(f.id);
    return look !== undefined && isHeavy(f.id, look);
  };
  const turn = (f: { id: CharacterId }) => turns.get(f.id) ?? -Infinity;
  const byTurn = <T extends { id: CharacterId }>(items: T[]) => {
    shuffle(items, options.random);
    return items.sort((a, b) => turn(a) - turn(b));
  };
  const waiting = byTurn(
    figures.filter(
      (f) =>
        f.id !== options.pinned &&
        !heavy(f) &&
        f.models.some((m) => isHeavy(f.id, m)),
    ),
  );
  const next = waiting[0];
  if (!next) return new Map();
  const changes = new Map<CharacterId, string>();
  const active = figures.filter(heavy);
  if (active.length >= budget) {
    const released = byTurn(active.filter((f) => f.id !== options.pinned))[0];
    if (!released) return changes;
    changes.set(released.id, lightOf(released, isHeavy, options.random));
  }
  changes.set(
    next.id,
    pickFrom(
      next.models.filter((m) => isHeavy(next.id, m)),
      options.random,
    )!,
  );
  return changes;
}
