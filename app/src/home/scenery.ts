import { element } from "../ui/dom";
import veranda from "./scenery/veranda.svg?raw";

// The veranda behind the home page (doc/ART_DIRECTION_V2.md, "Character
// page"): sky, landscape, screens, floor and lantern in one SVG copied from
// prototype/palette/veranda.svg. It is drawn once and moved between redraws.
// The portrait composition swaps the view box; style.css moves its layers.

/** Portrait screens up to 660px wide, or 9:10 and narrower. */
export const PORTRAIT = matchMedia(
  "(max-width: 660px) and (orientation: portrait), (max-aspect-ratio: 9/10)",
);

let drawing: HTMLElement | undefined;

export function scenery(): HTMLElement {
  if (drawing) return drawing;
  drawing = element("div", "home-scenery");
  drawing.setAttribute("aria-hidden", "true");
  drawing.innerHTML = veranda;
  const svg = drawing.querySelector("svg")!;
  svg.removeAttribute("id");
  const fit = () =>
    svg.setAttribute(
      "viewBox",
      PORTRAIT.matches ? "0 0 650 1040" : "0 0 1440 840",
    );
  PORTRAIT.addEventListener("change", fit);
  fit();
  return drawing;
}

/** Where the hanging lantern is on screen: the target for floating a figure. */
export function lanternRect(): DOMRect | undefined {
  return drawing?.querySelector("#paper-lantern")?.getBoundingClientRect();
}
