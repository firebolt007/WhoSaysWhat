// Text helpers with no DOM or data dependency.

/** A time code as mm:ss. */
export function time(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}
/** Japanese with furigana in brackets removed: 銀時（ぎんとき） → 銀時. */
export function plainJapanese(text: string) {
  return text.replace(/([一-龯々〆ヵヶ]+)[(（]([ぁ-ゖァ-ヺー\s]+)[)）]/g, "$1");
}
