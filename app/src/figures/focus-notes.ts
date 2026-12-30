import type { FocusActivity } from "./machine";
import { pickWeightedItem } from "./weighted";

// One line per activity, spoken before departure by every companion.
export const focusOpenings: Record<FocusActivity, string> = {
  bookreading: "我去看书了。",
  letterwriting: "我去写信了。",
  musicplaying: "我去弹琴了。",
  swordtraining: "我去练剑了。",
};

export interface FocusNote {
  id: string;
  weight: number;
  text: string;
}

type Notes = Partial<Record<FocusActivity, readonly FocusNote[]>>;

// Each newline begins another vertical column, from right to left.
const defaults: Record<FocusActivity, readonly FocusNote[]> = {
  bookreading: [
    { id: "bookmark", weight: 70, text: "书签就留在这页。\n" },
  ],
  letterwriting: [{ id: "letter", weight: 1, text: "墨迹干了，\n信也该寄出了。" }],
  musicplaying: [{ id: "strings", weight: 1, text: "琴声停了，\n窗外还有风声。" }],
  swordtraining: [{ id: "sword", weight: 1, text: "收刀了。\n一起歇会儿吧。" }],
};

const byCharacter: Record<string, Notes> = {
  "gintama:takasugi": {
    bookreading: [
      { id: "takasugi-interesting", weight: 40, text: "挺有趣的。\n下回拿给假发看看。" },
      { id: "takasugi-quiet", weight: 20, 
        text: "这样的诗歌...\n倒让人怀念起下雨了。呵。\n" },
    ],
    swordtraining: [
      { id: "takasugi-notenough", weight: 40, text: "还是不够啊。\n" },
      { id: "takasugi-fertig", weight: 20, 
        text: "收刀了。\n" },
    ],
    musicplaying: [
      { id: "takasugi-notenough", weight: 40, text: "这风声莫不是来合奏。\n" },
      { id: "takasugi-fertig", weight: 20, 
        text: "很久没听说阿通发新歌了。\n" },
    ],
    letterwriting: [
      { id: "takasugi-signed", weight: 40, text: "落款的笔锋似乎差了些。\n" },
      { id: "takasugi-first", weight: 20, 
        text: "说起来，第一封尺牍还是在村塾的习作。\n小时候也不知道写信是如此私密的事了。\n老师说，如果不知道写给谁，就写给父母双亲吧。\n这种东西，虚情假意是写不出来的。" },
    ],
  },
  "gintama:katsura": {
    bookreading: [
      { id: "katsura-study", weight: 60, text: "今日事，今日毕！\n身为武士，可不能偷懒。" },
      { id: "katsura-interesting", weight: 40, text: "挺有趣的。\n下回拿给高杉看看。" },
      { id: "katsura-threesun", weight: 40, 
        text: "这是一本关于天人入侵地球的小说。\n听说这样的事曾经也发生过呢。\n书里说天人的世界有三个太阳，看来没有黑夜的黎明也很糟糕。" },
    ],
    swordtraining: [
      { id: "katsura-notenough", weight: 40, text: "还是不够啊。\n" },
      { id: "katsura-fertig", weight: 20, 
        text: "收刀了。伊丽莎白，一会我们去吃点什么呢？\n" },
    ],
    letterwriting: [
      { id: "katsura-signed", weight: 40, text: "我真是文采斐然。\n按照这样的誊写十份！\n" },
      { id: "katsura-fertig2", weight: 20, 
        text: "写完了。伊丽莎白，一会去吃荞麦面吧？\n" },
      { id: "katsura-first", weight: 20, 
        text: "高杉的第一封信？\n当然是写给老师的。\n银时也是吧。然后？\n他们打了一架，老师正在看信，听到动静过来，\n一边抹眼泪一边罚他俩做值日。" },
    ],
  },
};

export function chooseFocusNote(id: string, activity: FocusActivity, random: () => number) {
  const notes = byCharacter[id]?.[activity] ?? defaults[activity];
  return pickWeightedItem(notes, note => note.weight, random) ?? defaults[activity][0];
}
