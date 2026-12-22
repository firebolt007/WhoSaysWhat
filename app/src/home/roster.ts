import { addToCast, inCast, removeFromCast } from "../cast";
import { showBuiltin } from "../characters";
import { button, element } from "../dom";
import type { CharacterId } from "../types";
import { type HomeContext, view } from "./context";

// The right-hand roster (CHARACTER_PAGE_V2.md §3): closed by default behind a
// triangle at the right edge. Hovering it, or focusing it, previews the list;
// a click keeps it open until dismissed. A row opens the character's card.
// Hidden built-ins collect in 「已隐藏 N」 at the bottom.

export function renderRoster(app: HomeContext): HTMLElement {
  const roster = element("div", `roster${view.pinned ? " open" : ""}`);
  const handle = button(
    view.pinned ? "▶" : "◀",
    () => {
      view.pinned = !view.pinned;
      view.highlight = null;
      app.redraw();
    },
    "roster-handle",
    "选择角色",
  );
  handle.setAttribute("aria-expanded", String(view.pinned));
  // Previewing on hover or focus; any click inside keeps it open.
  const preview = (open: boolean) =>
    roster.classList.toggle("open", open || view.pinned);
  roster.addEventListener("mouseenter", () => preview(true));
  roster.addEventListener("mouseleave", () => preview(false));
  roster.addEventListener("focusin", () => preview(true));
  roster.addEventListener("focusout", (event) => {
    if (!roster.contains(event.relatedTarget as Node)) preview(false);
  });
  const panel = element("div", "roster-panel");
  panel.setAttribute("role", "region");
  panel.setAttribute("aria-label", "角色");
  panel.append(element("span", "roster-hint", "打开角色卡"));
  const settings = app.data.settings;
  const added = app.added();
  for (const character of app.characters()) {
    const id: CharacterId = character.id;
    const on = inCast(settings, id, added);
    const row = element(
      "div",
      `roster-row${view.highlight === id ? " highlight" : ""}`,
    );
    row.style.setProperty("--character", character.color);
    const open = button(
      "",
      () => {
        view.card = id;
        view.pinned = false;
        view.highlight = null;
        app.redraw();
      },
      "roster-open",
      `打开${character.name}的角色卡`,
    );
    open.setAttribute("aria-current", String(view.card === id));
    open.append(
      element("span", "roster-dot"),
      element("span", "roster-name", character.name),
      element(
        "small",
        "roster-mark",
        settings.main === id ? "★ 主视角" : on ? "上场" : "",
      ),
    );
    // Each row has its own cast toggle (ART_DIRECTION_V2 "Roster").
    const cast = button(
      on ? "下场" : "上场",
      () => {
        view.pinned = true;
        if (on) removeFromCast(settings, id);
        else addToCast(settings, id);
        app.changed();
      },
      "outlined roster-cast",
      `${on ? "让" : "请"}${character.name}${on ? "下场" : "上场"}`,
    );
    row.append(open, cast);
    panel.append(row);
    if (view.highlight === id)
      requestAnimationFrame(() => row.scrollIntoView({ block: "nearest" }));
  }
  const hidden = app.hiddenCharacters();
  if (hidden.length) {
    const entry = button(
      `已隐藏 ${hidden.length}`,
      () => {
        view.hiddenOpen = !view.hiddenOpen;
        view.pinned = true;
        app.redraw();
      },
      "text-button roster-hidden",
    );
    entry.setAttribute("aria-expanded", String(view.hiddenOpen));
    panel.append(entry);
    if (view.hiddenOpen)
      for (const character of hidden)
        panel.append(
          button(
            character.name,
            () => {
              // Shown again: backstage, outside the cast.
              showBuiltin(app.data, character.id);
              view.pinned = true;
              app.changed();
            },
            "roster-unhide",
            `显示${character.name}`,
          ),
        );
  }
  // 「显示银魂人物」: Gintama characters on the veranda (backstage only).
  const gintama = settings.showGintamaGuests !== false;
  const toggle = button(
    "显示银魂人物",
    () => {
      settings.showGintamaGuests = !gintama;
      view.pinned = true;
      app.changed();
    },
    "text-button roster-gintama",
  );
  toggle.setAttribute("aria-pressed", String(gintama));
  panel.append(toggle);
  roster.append(handle, panel);
  return roster;
}
