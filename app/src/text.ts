import type { Languages } from "./types";

// Text helpers with no DOM or data dependency.

/** A missing language falls back to the available one. A new, empty card
 * row still needs the selected fields so the user can start writing. */
export function lineLanguages(
  line: { ja: string; zh: string },
  display: Languages,
): Languages {
  const ja = !!line.ja.trim();
  const zh = !!line.zh.trim();
  if ((!ja && !zh) || (ja && display.ja) || (zh && display.zh)) return display;
  return { ja, zh };
}

/** A time code as mm:ss. */
export function time(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}
/** Japanese with furigana in brackets removed: 銀時（ぎんとき） → 銀時. */
export function plainJapanese(text: string) {
  return text.replace(/([一-龯々〆ヵヶ]+)[(（]([ぁ-ゖァ-ヺー\s]+)[)）]/g, "$1");
}

/** The longest a displayed line may grow when caption lines are joined. */
export const LINE_LENGTH = 24;
// A part ending a sentence (or a pause) keeps a space before the next one.
const SENTENCE_END = /[！？!?。…―」』）)♪]$/;

/**
 * Caption lines joined for display: neighbouring lines are put on one line
 * while the result stays within `max` characters (furigana not counted),
 * otherwise the break stays. Japanese joins with a space only after a
 * sentence end; Chinese breaks separate whole subtitles, so always a space.
 * The data keeps its breaks; only the display joins them.
 */
export function joinBreaks(
  text: string,
  lang: "ja" | "zh",
  max: number = LINE_LENGTH,
): string {
  const length = (s: string) => (lang === "ja" ? plainJapanese(s) : s).length;
  const lines: string[] = [];
  for (const part of text.split("\n").map((p) => p.trim()).filter(Boolean)) {
    const last = lines.at(-1);
    if (last !== undefined) {
      const glue = lang === "zh" || SENTENCE_END.test(last) ? " " : "";
      if (length(last + glue + part) <= max) {
        lines[lines.length - 1] = last + glue + part;
        continue;
      }
    }
    lines.push(part);
  }
  return lines.join("\n");
}

/** Text to search in: breaks ignored, so a phrase split across them is found. */
export function searchable(text: string): string {
  return text.replace(/\s*\n\s*/g, "");
}
