import type { FocusActivity } from "./machine";
import { pickWeightedItem } from "./weighted";

export interface FocusNote {
  id: string;
  weight: number;
  text: string;
}

type Notes = Partial<Record<FocusActivity, readonly FocusNote[]>>;

// Each newline begins another vertical column, from right to left.
const defaults: Record<FocusActivity, readonly FocusNote[]> = {
  bookreading: [
    { id: "bookmark", weight: 70, text: "书签就留在这页。\n下次，接着读。" },
    { id: "sunlight", weight: 30, text: "翻了几页，\n阳光就挪到了脚边。" },
  ],
  letterwriting: [{ id: "letter", weight: 1, text: "墨迹干了，\n信也该寄出了。" }],
  musicplaying: [{ id: "strings", weight: 1, text: "琴声停了，\n窗外还有风声。" }],
  swordtraining: [{ id: "sword", weight: 1, text: "收刀了。\n一起歇会儿吧。" }],
};

const byCharacter: Record<string, Notes> = {
  "gintama:takasugi": {
    bookreading: [
      { id: "takasugi-bookmark", weight: 80, text: "书签就留在这页。\n下次，接着读。" },
      { id: "takasugi-quiet", weight: 20, text: "难得这么安静。\n倒也不坏。" },
    ],
  },
  "gintama:katsura": {
    bookreading: [
      { id: "katsura-study", weight: 60, text: "今日的功课，\n就到这里吧。" },
      { id: "katsura-tea", weight: 40, text: "休息一下吧。\n茶已经泡好了。" },
    ],
  },
};

export function chooseFocusNote(id: string, activity: FocusActivity, random: () => number) {
  const notes = byCharacter[id]?.[activity] ?? defaults[activity];
  return pickWeightedItem(notes, note => note.weight, random) ?? defaults[activity][0];
}
