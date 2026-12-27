import { element } from "../ui/dom";
import noren from "./scenery/noren.svg?raw";

// The curtain over the home board (scenery/noren.svg, from
// prototype/noren/seasons.html): the rod and two snowy panels, inline so
// that each panel can move on its own when the curtain lifts. The titles
// and controls are HTML laid over it (home/index.ts). Like the veranda, it
// is drawn once and moved between redraws, so its IDs stay unique.

let drawing: HTMLElement | undefined;

export function curtain(): HTMLElement {
  if (drawing) return drawing;
  drawing = element("div", "home-curtain");
  drawing.setAttribute("aria-hidden", "true");
  drawing.innerHTML = noren;
  return drawing;
}
