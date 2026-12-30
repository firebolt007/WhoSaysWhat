// Styles (doc/BACKSTAGE_BEHAVIOUR.md §2.8, §2.8a): overrides of motion rows,
// stacked motion row ← body style ← character style; the later one wins,
// field by field (`styled` in ./motion.ts). Pure data.

import type { Style } from "./motion";

const DEGREE = Math.PI / 180;

/** A chibi's body design or the base carrying a picture. */
export type Body = "stick" | "elizabeth" | "marshmallow";

/** Keep the short shoes tucked under the robe. Elizabeth rocks more on each step. */
export const BODY_STYLES: Record<Body, Style> = {
  stick: {
    activities: { walk: { outer: { rise: 0.015 } } },
  },
  elizabeth: {
    activities: {
      walk: { outer: { rock: 5 * DEGREE, rise: 0.02 } },
      letterwriting: { drawing: "letterwriting" },
    },
  },
  marshmallow: {
    activities: { walk: { outer: { rise: 0.02, rock: 0, squash: 0.015, start: 0, settle: 0.02 } } },
  },
};

/** Per-character overrides applied after body styles. */
export const CHARACTER_STYLES: Record<string, Style> = {
  "gintama:takasugi": {
    poses: { sit: { drawing: "takasugiSit" } },
    activities: { musicplaying: { drawing: "musicplaying" } },
  },
};

/** A figure's styles, body first, then character. */
export function styleOf(figure: { body?: Body; characterId?: string }): (Style | undefined)[] {
  return [
    figure.body && BODY_STYLES[figure.body],
    figure.characterId ? CHARACTER_STYLES[figure.characterId] : undefined,
  ];
}
