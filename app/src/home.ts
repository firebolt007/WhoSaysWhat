import {
  addToCast,
  castIds,
  inCast,
  removeFromCast,
  selectCollection,
  setMain,
} from "./cast";
import { button, element } from "./dom";
import { closeOverlay, openPopover } from "./overlay";
import { newCollection } from "./store";
import type { Character, CharacterId, Collection, ReaderData } from "./types";

// The character page (角色后台), the home page: doc/CHARACTER_PAGE_V2.md.
// So far: the cast strip, the collection picker, a plain character list
// standing in for the roster (step 6) and 「开始！」. Import and export follow
// (local/implement_progress.md, step 3).

export interface HomeContext {
  data: ReaderData;
  /** Characters offered in lists: hidden built-ins left out. */
  characters(): Character[];
  character(id: string): Character | undefined;
  collection(): Collection;
  /** Members the selected collection adds to the cast (never stored). */
  added(): CharacterId[];
  /** The collections the picker lists, the original first. */
  pickable(): Collection[];
  lineCount(collection: Collection): number;
  /** Save and redraw after a change to the saved data. */
  changed(): void;
  start(): void;
}

export function renderHome(app: HomeContext): HTMLElement {
  const page = element("section", "home");
  page.append(castStrip(app), roster(app));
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

// Stands in for the roster until the character card (step 6).
function roster(app: HomeContext): HTMLElement {
  const settings = app.data.settings;
  const list = element("ul", "home-roster");
  list.setAttribute("aria-label", "角色");
  for (const character of app.characters()) {
    const id: CharacterId = character.id;
    const on = inCast(settings, id, app.added());
    const row = element("li", "home-roster-row");
    row.style.setProperty("--character", character.color);
    row.append(
      element("span", "home-roster-dot"),
      element("span", "home-roster-name", character.name),
      button(
        on ? "下场" : "上场",
        () =>
          change(app, () =>
            on ? removeFromCast(settings, id) : addToCast(settings, id),
          ),
        "outlined",
        `${on ? "让" : "请"}${character.name}${on ? "下场" : "上场"}`,
      ),
    );
    list.append(row);
  }
  return list;
}

function change(app: HomeContext, edit: () => void) {
  edit();
  app.changed();
}
