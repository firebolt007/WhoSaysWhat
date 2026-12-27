import { CHIBI } from "./chibi/id";
import type { Character, CharacterId } from "./types";

// The backstage rules (doc/CHARACTER_PAGE_V2.md §3 "Who appears" and "Model
// pool"). A figure shows its chibi until the switch button on its tag (⇄)
// changes it: a model changes only then, never on its own. Heavy models
// (Live2D, PNGTuber) share a few loaded slots. The numbers are provisional.

export const BACKSTAGE = {
  /** Heavy models loaded at once (step 8c). */
  heavyBudget: 3,
  /** Characters on the veranda at most (step 8c). */
  capacity: 12,
} as const;

export const HEAVY_KINDS: ReadonlySet<string> = new Set(["live2d", "pngtuber"]);

/** Whether a saved model ID of this owner is heavy. */
export type IsHeavy = (ownerId: CharacterId, modelId: string) => boolean;

/**
 * Who is on the veranda: characters off the cast (cast members have gone on
 * stage), not floating, and not Gintama characters when 「属性关闭」
 * (`gintamaShown`). `characters` are the visible ones (no hidden built-ins).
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
 * The model each figure shows (saved IDs; `models`: each character's own).
 * A figure keeps the look it had this visit (the switch button's choice)
 * while the model is still there and, for a heavy one, while a slot is
 * free; otherwise, and at first, its chibi. The priority figure (its card is
 * open) claims a slot first, then the others in order.
 */
export function assignLooks(
  figures: readonly { id: CharacterId; models: readonly string[] }[],
  previous: ReadonlyMap<string, string>,
  isHeavy: IsHeavy,
  options: { priority?: string | null; budget?: number } = {},
): Map<CharacterId, string> {
  const ordered = [
    ...figures.filter((f) => f.id === options.priority),
    ...figures.filter((f) => f.id !== options.priority),
  ];
  let slots = options.budget ?? BACKSTAGE.heavyBudget;
  const looks = new Map<CharacterId, string>();
  for (const { id, models } of ordered) {
    const kept = previous.get(id);
    const heavy = kept !== undefined && isHeavy(id, kept);
    const look = kept && models.includes(kept) && (!heavy || slots > 0) ? kept : CHIBI;
    if (look === kept && heavy) slots--;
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
 * The tag's switch button: the figure takes the next of its models after
 * the one it shows, in the card's order, going round. A light model always
 * can; a heavy one only in place of a heavy one or into a free slot
 * (`figures`: those shown, for the count). Returns the change, or nothing.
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
  // Showing a model that is not among them (the chibi stand-in): from the first.
  const start = current === undefined ? -1 : models.indexOf(current);
  for (let step = 1; step <= models.length; step++) {
    const model = models[(start + step) % models.length]!;
    if (model !== current && (!isHeavy(figure.id, model) || holdsHeavy || heavyNow < budget))
      return new Map([[figure.id, model]]);
  }
  return new Map();
}
