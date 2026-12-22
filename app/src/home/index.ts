import {
  castIds,
  removeFromCast,
  selectCollection,
  setMain,
} from "../cast";
import { button, element } from "../dom";
import { closeOverlay, openPopover } from "../overlay";
import { newCollection } from "../store";
import { renderCard } from "./card";
import type { HomeContext } from "./context";
import { openCreate } from "./manage";
import { renderRoster } from "./roster";

// The character page (角色后台), the home page: doc/CHARACTER_PAGE_V2.md.
// The cast strip, the collection picker and 「开始！」 (this file), the roster
// (roster.ts) and the character card (card.ts). The backstage scene follows
// in step 8.

export type { HomeContext } from "./context";

export function renderHome(app: HomeContext): HTMLElement {
  const page = element("section", "home");
  // The backstage scene (step 8) will fill this area; the roster or an open
  // character card sits at its right edge.
  const scene = element("div", "home-scene");
  scene.append(
    renderCard(app) ?? renderRoster(app),
    button("＋ 新角色", () => openCreate(app), "new-character"),
  );
  app.showBackstage(scene);
  page.append(castStrip(app), scene);
  return page;
}

function castStrip(app: HomeContext): HTMLElement {
  const settings = app.data.settings;
  const strip = element("div", "cast-strip");
  strip.setAttribute("aria-label", "今天上场");
  strip.append(element("h2", "cast-label", "今天上场"));
  const members = element("div", "cast-members");
  const added = app.added();
  const ids = castIds(settings, added);
  for (const id of ids) {
    const character = app.character(id);
    if (!character) continue;
    const main = id === settings.main;
    const chip = element(
      "span",
      `cast-chip${main ? " main" : ""}${added.includes(id) ? " added" : ""}`,
    );
    if (added.includes(id)) chip.title = "由台词集加入";
    chip.style.setProperty("--character", character.color);
    if (main) chip.append(element("span", "cast-star", "★"));
    else
      chip.append(
        button(
          "☆",
          () => change(app, () => setMain(settings, id)),
          "cast-star",
          `让${character.name}当主视角`,
        ),
      );
    chip.append(element("span", "cast-name", character.name));
    if (main) chip.append(element("small", "cast-role", "主视角"));
    chip.append(
      button(
        "×",
        () => change(app, () => removeFromCast(settings, id)),
        "cast-remove",
        `让${character.name}下场`,
      ),
    );
    members.append(chip);
  }
  if (!ids.length) members.append(element("span", "muted", "还没有人上场"));
  const start = button("开始！", () => app.start(), "primary start");
  start.disabled = !settings.main;
  const picker = button(
    `${app.collection().name} ▾`,
    () => openPicker(app, picker),
    "collection-picker",
    "选择台词集",
  );
  strip.append(members, picker, start);
  return strip;
}

function openPicker(app: HomeContext, anchor: HTMLElement) {
  const settings = app.data.settings;
  const menu = element("div", "collection-menu");
  const choose = (id: string) => {
    selectCollection(settings, id);
    closeOverlay();
    app.changed();
  };
  const collections = app.pickable();
  for (const [type, title] of [
    ["orig", "原作"],
    ["user", "我的台词集"],
  ] as const) {
    const group = collections.filter((c) => c.type === type);
    if (!group.length) continue;
    menu.append(element("p", "menu-heading", title));
    for (const c of group) {
      const pick = button(
        `${c.name}　${app.lineCount(c)}`,
        () => choose(c.id),
        "menu-item",
      );
      pick.setAttribute("aria-current", String(c.id === settings.collectionId));
      menu.append(pick);
    }
  }
  menu.append(
    button(
      "＋ 新建台词集",
      () => {
        const collection = newCollection("未命名台词集");
        app.data.collections.push(collection);
        choose(collection.id);
      },
      "menu-item",
    ),
  );
  openPopover(anchor, menu);
}

function change(app: HomeContext, edit: () => void) {
  edit();
  app.changed();
}
