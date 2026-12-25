// Styles (doc/BACKSTAGE_BEHAVIOUR.md §2.8, §2.8a): overrides of motion rows,
// stacked motion row ← body style ← character style; the later one wins,
// field by field (`styled` in ./motion.ts). Pure data.

import type { Style } from "./motion";

const DEGREE = Math.PI / 180;

/** The chibi's body designs (`Chibi.base`). */
export type Body = "stick" | "elizabeth";

/** Per body: the stick chibi as the table; Elizabeth waddles. */
export const BODY_STYLES: Record<Body, Style> = {
  stick: {},
  elizabeth: {
    walk: { outer: { rock: 5 * DEGREE, rise: 0.02 } },
  },
};

/**
 * Per character ID (BACKSTAGE_BEHAVIOUR §2.8a, character styles): 高杉 and
 * 桂 show their own faces when carried and on a spring; a face given by
 * weight is picked once per activity.
 */
export const CHARACTER_STYLES: Record<string, Style> = {
  "gintama:takasugi": {
    carried: { face: { speechless: 4, angry: 1 } },
    spring: { face: "speechless" },
  },
  "gintama:katsura": {
    carried: { face: { surprised: 1, smug: 1 } },
    spring: { face: { surprised: 1, smug: 1 } },
  },
};

/** A figure's styles, body first, then character; models other than the chibi have no body style. */
export function styleOf(figure: { body?: Body; characterId?: string }): (Style | undefined)[] {
  return [
    figure.body && BODY_STYLES[figure.body],
    figure.characterId ? CHARACTER_STYLES[figure.characterId] : undefined,
  ];
}
