/** Draw once from positive, eligible weights. Empty sets consume no random value. */
export function pickWeighted<K extends string>(
  weights: Partial<Record<K, number>>,
  random: () => number,
  eligible: (key: K) => boolean = () => true,
): K | undefined {
  const options = (Object.entries(weights) as [K, number][]).filter(
    ([key, weight]) => weight > 0 && eligible(key),
  );
  if (!options.length) return undefined;
  let roll = random() * options.reduce((sum, [, weight]) => sum + weight, 0);
  for (const [key, weight] of options) if ((roll -= weight) < 0) return key;
  return options.at(-1)?.[0];
}
