import type { FocusActivity } from "./machine";
import { pickWeighted } from "./weighted";

export const DURATIONS = [25, 50, 75, 100] as const;
export type FocusMinutes = typeof DURATIONS[number];

// Relative weights only. Enable each drawing when its artwork is ready.
const weights: Record<FocusMinutes, Record<FocusActivity, number>> = {
  25:  { bookreading: 80, letterwriting: 10, musicplaying: 5, swordtraining: 5 },
  50:  { bookreading: 50, letterwriting: 25, musicplaying: 15, swordtraining: 10 },
  75:  { bookreading: 35, letterwriting: 25, musicplaying: 25, swordtraining: 15 },
  100: { bookreading: 25, letterwriting: 25, musicplaying: 25, swordtraining: 25 },
};
export const FOCUS_DRAWINGS: readonly FocusActivity[] = ["bookreading"];

// A character can replace a whole duration row independently.
const byCharacter: Record<string, Partial<typeof weights>> = {
  "gintama:takasugi": {
    25: { bookreading: 30, letterwriting: 10, musicplaying: 50, swordtraining: 10 },
  },
  "gintama:katsura": {
    25: { bookreading: 60, letterwriting: 30, musicplaying: 5, swordtraining: 5 },
  },
};

export function chooseFocus(
  minutes: FocusMinutes,
  available: readonly FocusActivity[],
  random: () => number,
  characterId?: string,
) {
  const row = characterId ? byCharacter[characterId]?.[minutes] : undefined;
  return pickWeighted(row ?? weights[minutes], random, activity => available.includes(activity));
}
