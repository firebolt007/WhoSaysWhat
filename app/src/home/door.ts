import { button, element, svgPath } from "../ui/dom";
import { hoverIntent } from "../ui/gestures";
import { renderCard } from "./card";
import { type HomeContext, view } from "./context";
import { renderGroupCard } from "./group-card";
import { renderRoster } from "./roster";

// The sliding door on the right (doc/UI_IMPLEMENTATION_V2.md "Sliding roster
// and character card"): a paper screen on the veranda's rails with the
// vertical 「人物」 handle always showing. Hovering the handle for 160ms
// previews the roster, leaving the door dismisses the preview; a click pins
// it (any click inside pins it too). Opening a character (or a group)
// replaces the roster with its card, from the top of the window to the
// bottom. × or Escape closes the door, ← goes back to the roster.

const PREVIEW_DELAY = 160;
/** The door's slide (style.css .sliding-door). */
const SLIDE = 350;

export function renderDoor(app: HomeContext): HTMLElement {
  const card = renderGroupCard(app, () => close()) ?? renderCard(app, () => close());
  const content = card ?? renderRoster(app, () => close());
  content.id = "character-list";
  content.classList.add("door-content");
  const open = view.pinned || card !== null;
  const door = element(
    "div",
    `sliding-door${open ? " open" : ""}${card ? " carded" : ""}`,
  );
  const paper = svgPath("", "door-paper", "0 18 130 522");
  paper.setAttribute("preserveAspectRatio", "none");
  // The same paper panel as the left screen (scenery/veranda.svg #paperPanel).
  paper.replaceChildren(
    document.createElementNS("http://www.w3.org/2000/svg", "use"),
  );
  paper.firstElementChild!.setAttribute("href", "#paperPanel");
  const pull = button(
    "",
    () => {
      if (peeking) pin();
      else if (door.classList.contains("open")) close();
      else pin();
    },
    "door-pull",
    "人物栏",
  );
  pull.setAttribute("aria-controls", "character-list");
  const face = element("span");
  face.append(svgPath("M9 0L1 6L9 12Z", "door-triangle", "0 0 10 12"), "人物");
  pull.append(face);
  door.append(paper, pull, content);

  let peeking = false;
  // A shut door's list or card can't be reached, even while it slides.
  const expanded = () => {
    const open = door.classList.contains("open");
    pull.setAttribute("aria-expanded", String(open));
    content.inert = !open;
  };
  expanded();
  const pin = () => {
    peeking = false;
    view.pinned = true;
    door.classList.add("open");
    expanded();
  };
  function close() {
    peeking = false;
    const hadCard = view.card !== null;
    view.pinned = false;
    view.card = null;
    view.highlight = null;
    door.classList.remove("open");
    door
      .querySelectorAll(".highlight")
      .forEach((row) => row.classList.remove("highlight"));
    expanded();
    // The roster replaces the card once the door has slid shut.
    if (hadCard) setTimeout(() => app.redraw(), SLIDE);
  }
  // Only the handle's face previews: the strip spans the door's height, and a
  // door redrawn under a resting pointer must not open by itself. Leaving
  // the door (not just the face) dismisses a preview.
  hoverIntent(
    face,
    PREVIEW_DELAY,
    () => {
      peeking = true;
      door.classList.add("open");
      expanded();
    },
    {
      leave: door,
      when: () => !door.classList.contains("open"),
      onLeave: () => {
        if (!peeking) return;
        peeking = false;
        door.classList.remove("open");
        expanded();
      },
    },
  );
  // Using the previewed list keeps it open.
  content.addEventListener("click", () => peeking && pin(), true);
  content.addEventListener("focusin", () => peeking && pin());
  door.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    if (!door.classList.contains("open")) return;
    event.preventDefault();
    close();
    pull.focus();
  });
  return door;
}
