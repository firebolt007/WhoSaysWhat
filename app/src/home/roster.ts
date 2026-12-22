import { thumbnail } from "../avatar-ui/thumbnails";
import { addToCast, inCast, removeFromCast } from "../cast";
import { showBuiltin } from "../characters";
import { button, element, icon } from "../dom";
import { dragScroll } from "../drag-scroll";
import type { CharacterId } from "../types";
import { type HomeContext, view } from "./context";
import { openCreate } from "./manage";

// The roster inside the sliding door (CHARACTER_PAGE_V2.md §3–§4, door.ts):
// a heading with ×, the rows scrolling between it and the fixed footer
// (「新角色」 and 「显示银魂人物」). A row's portrait and name open the
// character's card; its separate ＋ or − changes the cast. Hidden built-ins
// collect in 「已隐藏 N」 at the end of the list.

export function renderRoster(app: HomeContext, close: () => void): HTMLElement {
  const content = element("aside", "roster");
  content.setAttribute("aria-label", "人物栏");
  const top = element("header", "door-top");
  top.append(
    element("h2", "", "人物"),
    tool("x", close, "door-close", "关上拉门"),
  );
  const names = element("div", "roster-names");
  dragScroll(names, "y");
  names.setAttribute("role", "region");
  names.setAttribute("aria-label", "角色");
  const settings = app.data.settings;
  const added = app.added();
  const library = app.avatarLibrary;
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
      thumbnail(library?.get("chibi", id), character.name[0] ?? ""),
      element("span", "roster-name", character.name),
    );
    if (settings.main === id) {
      const mark = element("small", "roster-mark", "主视角");
      mark.prepend(icon("star"));
      open.append(mark);
    }
    // Each row has its own cast action (ART_DIRECTION_V2 "Roster").
    const cast = tool(
      on ? "minus" : "plus",
      () => {
        view.pinned = true;
        if (on) removeFromCast(settings, id);
        else addToCast(settings, id);
        app.changed();
      },
      "roster-cast",
      `${on ? "让" : "请"}${character.name}${on ? "下场" : "上场"}`,
    );
    cast.setAttribute("aria-pressed", String(on));
    row.append(open, cast);
    names.append(row);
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
    names.append(entry);
    if (view.hiddenOpen)
      for (const character of hidden)
        names.append(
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
  const footer = element("footer", "roster-actions");
  const create = button("新角色", () => openCreate(app), "text-button");
  create.prepend(icon("plus"));
  create.setAttribute("aria-haspopup", "dialog");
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
  toggle.setAttribute("role", "switch");
  toggle.setAttribute("aria-checked", String(gintama));
  toggle.append(element("i"));
  footer.append(create, toggle);
  content.append(top, names, footer);
  return content;
}

/** An icon button with an accessible name. */
export function tool(
  name: Parameters<typeof icon>[0],
  action: () => void,
  className: string,
  label: string,
): HTMLButtonElement {
  const node = button("", action, `tool ${className}`, label);
  node.append(icon(name));
  return node;
}
