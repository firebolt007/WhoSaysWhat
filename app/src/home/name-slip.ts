import { button, element, icon } from "../ui/dom";
import "./name-slip.css";

// A character's name slip (prototype/noren/seasons.html): a paper slip
// hung from a pin, tinted from the character's colour (style.css
// .name-slip), with the name set vertically. The home curtain's cast uses
// it with an × in the corner (a click sends the character off stage), the
// answer book with a check (a click picks the character, pressed).

/** The paper, pin and flecks of snow, in the slip's own 44 × 144 box. */
export const SLIP_PAPER = `<svg class="name-slip-paper" viewBox="0 0 44 144" preserveAspectRatio="none" aria-hidden="true">
 <path class="name-slip-tint" d="M7 11L38 8Q34 61 36 95Q37 123 28 137L-1 134Q10 116 7 78Z"/>
 <path fill="#fff9e9" opacity=".6" d="M7 11L38 8 37.6 15 7 19Z"/>
 <path fill="currentColor" opacity=".24" d="M-1 134Q17 134 34 114L28 137Z"/>
 <path d="M22 3V16" stroke="#997a55" stroke-width="1.2"/>
 <circle cx="22" cy="15" r="2.1" fill="#b57e43"/>
 <g class="name-slip-snow" fill="#fff">
  <circle cx="15" cy="121" r="1.7"/><circle cx="27" cy="111" r="2.2"/><circle cx="27" cy="120" r="1"/>
 </g>
</svg>`;

export interface SlipOptions {
  /** The button's accessible name; the name alone when left out. */
  label?: string;
  /** "remove": an × in the corner; "check": a check while pressed. */
  mark: "remove" | "check";
  /** Classes for where it hangs, after `name-slip`. */
  className?: string;
}

export function nameSlip(
  character: { name: string; color: string },
  action: (event: MouseEvent) => void,
  { label, mark, className = "" }: SlipOptions,
): HTMLButtonElement {
  const { name, color } = character;
  const slip = button("", action, `name-slip ${className}`.trim(), label ?? name);
  // Three characters or more take a smaller size to fit the slip.
  if ([...name].length > 2) slip.classList.add("long");
  slip.style.setProperty("--character", color);
  slip.insertAdjacentHTML("afterbegin", SLIP_PAPER);
  slip.append(
    element("span", "name-slip-name", name),
    icon(mark === "remove" ? "x" : "check", "name-slip-mark"),
  );
  return slip;
}
