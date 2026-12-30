import type { FocusActivity } from "./machine";
import { pickWeighted } from "./weighted";

export const DURATIONS = [25, 50, 75, 100] as const;
export type FocusMinutes = typeof DURATIONS[number];

// Relative weights only. focusDrawings below enables each activity.
const weights: Record<FocusMinutes, Record<FocusActivity, number>> = {
  25:  { bookreading: 80, letterwriting: 10, musicplaying: 5, swordtraining: 5 },
  50:  { bookreading: 50, letterwriting: 25, musicplaying: 15, swordtraining: 10 },
  75:  { bookreading: 35, letterwriting: 25, musicplaying: 25, swordtraining: 15 },
  100: { bookreading: 25, letterwriting: 25, musicplaying: 25, swordtraining: 25 },
};

// Enable an activity when its artwork is ready, for everyone or for one character.
const drawn: readonly FocusActivity[] = ["bookreading"];
const drawnFor: Record<string, readonly FocusActivity[]> = {
  "gintama:katsura": ["letterwriting", "swordtraining"],
  "gintama:takasugi": ["letterwriting", "musicplaying", "swordtraining"],
};
export function focusDrawings(characterId: string): readonly FocusActivity[] {
  return [...drawn, ...(drawnFor[characterId] ?? [])];
}

// A character can replace a whole duration row independently.
export const byCharacter: Record<string, Partial<typeof weights>> = {
  "gintama:katsura": {
    25: { bookreading: 90, letterwriting: 10, musicplaying: 0, swordtraining: 0 },
    50: { bookreading: 30, letterwriting: 30, musicplaying: 0, swordtraining: 40 },
    75: { bookreading: 20, letterwriting: 50, musicplaying: 0, swordtraining: 30 },
    100: { bookreading: 50, letterwriting: 40, musicplaying: 0, swordtraining: 10 },
  },
  "gintama:takasugi": {
    25: { bookreading: 90, letterwriting: 10, musicplaying: 0, swordtraining: 0 },
    50: { bookreading: 10, letterwriting: 10, musicplaying: 40, swordtraining: 30 },
    75: { bookreading: 5, letterwriting: 40, musicplaying: 25, swordtraining: 30 },
    100: { bookreading: 50, letterwriting: 40, musicplaying: 5, swordtraining: 5 },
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
