/** Draw once from positive, eligible weights. Empty sets consume no random value. */
export function pickWeighted<K extends string>(
  weights: Partial<Record<K, number>>,
  random: () => number,
  eligible: (key: K) => boolean = () => true,
): K | undefined {
  const options = (Object.entries(weights) as [K, number][]).filter(
    ([key]) => eligible(key),
  );
  return pickWeightedItem(options, ([, weight]) => weight, random)?.[0];
}

export function pickWeightedItem<T>(
  items: readonly T[],
  weightOf: (item: T) => number,
  random: () => number,
): T | undefined {
  const options = items.filter(item => weightOf(item) > 0);
  if (!options.length) return undefined;
  let roll = random() * options.reduce((sum, item) => sum + weightOf(item), 0);
  for (const item of options) if ((roll -= weightOf(item)) < 0) return item;
  return options.at(-1);
}
