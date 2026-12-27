import { thumbnail } from "../avatar-ui/thumbnails";
import { addToCast, removeFromCast } from "../cast";
import { showBuiltin } from "../characters";
import { groupName } from "../groups";
import { button, element, icon, iconButton, tool } from "../ui/dom";
import { dragScroll } from "../ui/drag-scroll";
import type { CharacterId } from "../types";
import { type HomeContext, view } from "./context";
import { openCreate } from "./manage";

// The roster inside the sliding door (CHARACTER_PAGE_V2.md §3–§4, door.ts):
// a heading with ×, the rows scrolling between it and the fixed footer
// (「新角色」). A row's portrait and name open the
// character's card; its separate ＋ or − changes the cast. Groups follow
// the characters in 「小组 N」 (guide step 10c), each opening its card, and
// hidden built-ins collect in 「已隐藏 N」 at the end of the list.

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
  const library = app.avatarLibrary;
  for (const character of app.characters()) {
    const id: CharacterId = character.id;
    const on = app.isCast(id);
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
    if (app.isFloating(id))
      open.append(element("small", "roster-mark roster-floating", "浮窗中"));
    if (app.cast().main === id) {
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
  // Groups, made with the heart after a bump: after the characters, in
  // 「小组 N」. A group with a member not listed (hidden) is not listed.
  const listed = new Set<string>(app.characters().map((c) => c.id));
  const groups = app.data.groups.filter((group) =>
    group.memberIds.every((id) => listed.has(id)),
  );
  if (groups.length) {
    const entry = button(
      `小组 ${groups.length}`,
      () => {
        view.groupsOpen = !view.groupsOpen;
        view.pinned = true;
        app.redraw();
      },
      "text-button roster-hidden roster-groups",
    );
    entry.setAttribute("aria-expanded", String(view.groupsOpen));
    names.append(entry);
    // Each group opens its card, as a character's row does.
    if (view.groupsOpen)
      for (const group of groups) {
        const name = groupName(group, (id) => app.character(id)?.name);
        const open = button(
          name,
          () => {
            view.card = group.id;
            view.pinned = false;
            view.highlight = null;
            app.redraw();
          },
          "roster-group",
          `打开${name}的小组卡`,
        );
        open.setAttribute("aria-current", String(view.card === group.id));
        names.append(open);
      }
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
  const create = iconButton("plus", "新角色", () => openCreate(app));
  create.setAttribute("aria-haspopup", "dialog");
  footer.append(create);
  content.append(top, names, footer);
  return content;
}
