import {
  castIds,
  removeFromCast,
  selectCollection,
  setMain,
} from "../cast";
import { button, element, icon, svgPath } from "../dom";
import { dragScroll } from "../drag-scroll";
import { closeOverlay, openPopover } from "../overlay";
import { newCollection } from "../store";
import { type HomeContext, view } from "./context";
import { openCreate } from "./manage";
import { renderDoor } from "./door";
import { scenery } from "./scenery";

// The character page (角色后台), the home page: doc/CHARACTER_PAGE_V2.md,
// drawn as doc/UI_IMPLEMENTATION_V2.md "Character page". One 100dvh scene:
// the veranda drawing, the backstage figures (main.ts), the curtain with the
// title, the utilities and the choices (this file), the sliding door with
// the roster or a card (door.ts) and the 「＋ 新角色」 sign. The home page
// has no nav.

export type { HomeContext } from "./context";

export function renderHome(app: HomeContext): HTMLElement {
  const page = element("section", "home");
  const scene = element("div", "home-scene");
  const curtain = element("div", "home-curtain");
  curtain.setAttribute("aria-hidden", "true");
  scene.append(
    scenery(),
    curtain,
    board(app),
    renderDoor(app),
    newSign(app),
  );
  app.showBackstage(scene);
  page.append(scene);
  return page;
}

/** What hangs on the curtain and beside it: utilities, title, choices. */
function board(app: HomeContext): HTMLElement {
  const board = element("div", "home-board");
  const utility = element("div", "home-utility");
  const importButton = button("导入", () => app.importAll(), "text-button");
  importButton.prepend(icon("inbox"));
  const exportButton = button("导出全部", () => app.exportAll(), "text-button");
  exportButton.prepend(icon("export"));
  utility.append(
    importButton,
    exportButton,
    element("small", "home-storage", "我的台词集 · 保存在这个浏览器里"),
  );
  const title = element("h1", "home-title");
  title.lang = "ja";
  // The seal is decoration: the heading reads 「銀魂台詞」.
  const seal = element("b", "seal", "万");
  seal.setAttribute("aria-hidden", "true");
  title.append(seal, "銀魂台詞");
  const choices = element("div", "home-choices");
  choices.append(castStrip(app), action(app));
  board.append(utility, title, choices);
  return board;
}

function castStrip(app: HomeContext): HTMLElement {
  const settings = app.data.settings;
  const strip = element("section", "cast-strip");
  strip.setAttribute("aria-label", "今天上场");
  strip.append(element("h2", "cast-label", "今天上场"));
  const added = app.added();
  const ids = castIds(settings, added).filter((id) => app.character(id));
  const add = button("", () => openRoster(app), "tool cast-add", "选择人物");
  add.append(icon("plus"));
  if (!ids.length) {
    strip.append(button("还没有人上场", () => openRoster(app), "cast-empty"), add);
    return strip;
  }
  const members = element("div", "cast-members");
  dragScroll(members, "x");
  for (const id of ids) {
    const character = app.character(id)!;
    const main = id === settings.main;
    // A name opens the cast menu: viewpoint and removal (castMenu).
    const chip = button(
      "",
      (event) => openCastMenu(app, event.currentTarget as HTMLElement),
      `cast-chip${main ? " main" : ""}${added.includes(id) ? " added" : ""}`,
    );
    chip.setAttribute("aria-haspopup", "dialog");
    chip.setAttribute("aria-expanded", "false");
    if (added.includes(id)) chip.title = "由台词集加入";
    chip.style.setProperty("--character", character.color);
    if (main) chip.append(icon("star", "cast-star"));
    chip.append(element("span", "cast-name", character.name));
    if (main) chip.append(element("span", "visually-hidden", "主视角"));
    members.append(chip);
  }
  strip.append(members, add);
  return strip;
}

/** The menu opened from a name: ☆ makes a member the main, × removes it. */
function openCastMenu(app: HomeContext, anchor: HTMLElement) {
  const settings = app.data.settings;
  const added = app.added();
  const menu = element("div", "cast-menu");
  dragScroll(menu, "y");
  // A change redraws the page: reopen the menu on the redrawn strip.
  const change = (edit: () => void) => {
    edit();
    app.changed();
    const first = document.querySelector<HTMLElement>(".cast-chip");
    if (first) openCastMenu(app, first);
    else closeOverlay();
  };
  for (const id of castIds(settings, added)) {
    const character = app.character(id);
    if (!character) continue;
    const main = id === settings.main;
    const row = element("div", `cast-menu-row${added.includes(id) ? " added" : ""}`);
    row.style.setProperty("--character", character.color);
    const promote = button(
      "",
      () => change(() => setMain(settings, id)),
      "cast-promote",
      `让${character.name}当主视角`,
    );
    promote.setAttribute("aria-pressed", String(main));
    promote.append(icon("star"), element("span", "", character.name));
    if (main) promote.append(element("small", "cast-role", "主视角"));
    if (added.includes(id))
      promote.append(element("small", "cast-role", "由台词集加入"));
    const remove = button(
      "",
      () => change(() => removeFromCast(settings, id)),
      "tool cast-remove",
      `让${character.name}下场`,
    );
    remove.append(icon("x"));
    row.append(promote, remove);
    menu.append(row);
  }
  openPopover(anchor, menu);
}

/** ＋ and the empty cast open the roster, pinned. */
function openRoster(app: HomeContext) {
  view.card = null;
  view.pinned = true;
  view.highlight = null;
  app.redraw();
}

/** The collection picker and 「开始！」. */
function action(app: HomeContext): HTMLElement {
  const settings = app.data.settings;
  const action = element("div", "home-action");
  const picker = button(
    "",
    () => openPicker(app, picker),
    "collection-picker",
    "选择台词集",
  );
  picker.title = app.collection().name;
  picker.append(
    element("span", "collection-name", app.collection().name),
    icon("down"),
  );
  const start = button("开始！", () => app.start(), "start");
  start.append(svgPath("M2 12h33m-8-8 8 8-8 8", "start-arrow", "0 0 38 24"));
  start.disabled = !settings.main;
  action.append(picker, start);
  return action;
}

function openPicker(app: HomeContext, anchor: HTMLElement) {
  const settings = app.data.settings;
  const menu = element("div", "collection-menu");
  dragScroll(menu, "y");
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
      const chosen = c.id === settings.collectionId;
      pick.setAttribute("aria-current", String(chosen));
      if (chosen) pick.append(icon("check", "menu-check"));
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
      "menu-item menu-create",
    ),
  );
  openPopover(anchor, menu);
}

/** 「＋ 新角色」: a paper sign on a short wooden post, lower right. */
function newSign(app: HomeContext): HTMLElement {
  const sign = button("", () => openCreate(app), "new-character");
  sign.setAttribute("aria-haspopup", "dialog");
  const face = element("span", "sign-face");
  face.append(element("span", "sign-plus", "＋"), " 新角色");
  sign.append(face);
  return sign;
}
