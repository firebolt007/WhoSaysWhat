import { element } from "./dom";

// The site's mark, shared by the home curtain's title and the reader's nav.
// index.html writes the name in its <title> and description by hand: those
// are read before any script runs.

/** The site's name, as screen readers and the tab title give it. */
export const SITE_NAME = "WhoSaysWhat";

/**
 * The red 「万」 seal and the name (ART_DIRECTION_V2 "Text mode"). The seal is
 * decoration: the mark reads 「銀魂台詞」, in Japanese. The wrapper has
 * `display: contents`, so the parent's flex gap spaces seal and name.
 */
export function brandMark(): HTMLElement {
  const mark = element("span", "brand-mark");
  mark.lang = "ja";
  const seal = element("b", "seal", "万");
  seal.setAttribute("aria-hidden", "true");
  mark.append(seal, SITE_NAME);
  return mark;
}
