import type { Collection } from "../types";
import {
  gintamaShown,
  removeFromCast,
  shownCollectionId,
} from "../cast";
import { SITE_NAME } from "../ui/brand";
import { backstageLanguages } from "../store";
import { displayButton } from "../ui/display";
import {
  button,
  element,
  icon,
  iconButton,
  svgPath,
  switchButton,
  tool,
} from "../ui/dom";
import { dragScroll } from "../ui/drag-scroll";
import { closeOverlay, openPopover } from "../ui/overlay";
import { answerBook } from "./answer-book";
import { type HomeContext, view } from "./context";
import { openCreate, openNewCollection } from "./manage";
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
    answerBook(app),
  );
  app.showBackstage(scene);
  page.append(scene);
  return page;
}

/** What hangs on the curtain and beside it: utilities, title, choices. */
function board(app: HomeContext): HTMLElement {
  const board = element("div", "home-board");
  const utility = element("div", "home-utility");
  const importButton = iconButton("inbox", "导入", () => app.importAll());
  const exportButton = iconButton("export", "导出全部", () => app.exportAll());
  // 「属性开启 / 属性关闭」: off hides the Gintama characters and the original
  // across the site (CHARACTER_PAGE_V2.md §1). The label names the state.
  const shown = gintamaShown(app.data.settings);
  const gintama = switchButton(
    shown ? "属性开启" : "属性关闭",
    shown,
    () => {
      app.data.settings.showGintama = !shown;
      app.changed();
    },
    "text-button home-gintama",
  );
  const languages = backstageLanguages(app.data.settings);
  const display = displayButton(languages, () => {
    app.data.settings.backstageLanguages = languages;
    app.changed();
  }, "台下台词语言");
  // Two rows: the data pair, then the switch and the display control.
  const files = element("div", "home-utility-row");
  files.append(importButton, exportButton);
  const settings = element("div", "home-utility-row");
  settings.append(gintama, display);
  utility.append(files, settings);
  const title = element("h1", "visually-hidden", SITE_NAME);
  const choices = element("div", "home-choices");
  choices.append(castStrip(app), action(app));
  board.append(utility, title, choices);
  return board;
}

function castStrip(app: HomeContext): HTMLElement {
  const strip = element("section", "cast-strip");
  strip.setAttribute("aria-label", "上场人物");
  strip.append(element("h2", "cast-label", "他们的故事："));
  const ids = app.castIds().filter((id) => app.character(id));
  const add = tool("plus", () => openRoster(app), "cast-add", "选择人物");
  if (!ids.length) {
    strip.append(button("还没有人上场", () => openRoster(app), "cast-empty"), add);
    return strip;
  }
  const members = element("div", "cast-members");
  dragScroll(members, "y");
  for (const id of ids) {
    const character = app.character(id)!;
    const chip = button("", () => {
      removeFromCast(app.data.settings, id);
      app.changed();
    }, "cast-chip", `让${character.name}下场`);
    chip.style.setProperty("--character", character.color);
    chip.append(element("span", "cast-name", character.name), icon("x"));
    members.append(chip);
  }
  strip.append(members, add);
  return strip;
}

/** ＋ and the empty cast open the roster, pinned. */
function openRoster(app: HomeContext) {
  view.card = null;
  view.pinned = true;
  view.highlight = null;
  app.redraw();
}

/** The collection picker and reading action. */
function action(app: HomeContext): HTMLElement {
  const action = element("div", "home-action");
  const picker = button(
    "",
    () => openPicker(app, picker),
    "collection-picker",
    "选择台词集",
  );
  // 「属性关闭」 with the original selected: nothing is, until one is picked.
  const chosen = shownCollectionId(app.data.settings) !== null;
  const name = chosen ? app.collection().name : "选择台词集";
  picker.title = name;
  picker.append(element("span", "collection-name", name), icon("down"));
  const start = button("go", () => app.start(), "start");
  start.title = "开始阅读";
  start.append(svgPath("M2 12h33m-8-8 8 8-8 8", "start-arrow", "0 0 38 24"));
  start.disabled = !app.castIds().length || !chosen;
  action.append(picker, start);
  return action;
}

function openPicker(app: HomeContext, anchor: HTMLElement) {
  const settings = app.data.settings;
  const menu = element("div", "collection-menu");
  dragScroll(menu, "y");
  const choose = (collection: Collection) => {
    app.chooseCollection(collection);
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
        () => choose(c),
        "menu-item",
      );
      const chosen = c.id === settings.collectionId;
      pick.setAttribute("aria-current", String(chosen));
      if (chosen) pick.append(icon("check", "menu-check"));
      if (c.type === "user") {
        const row = element("div", "collection-row");
        const remove = tool("x", () => app.confirmDeleteCollection(c), "collection-delete", `删除台词集「${c.name}」`);
        row.append(pick, remove);
        menu.append(row);
      } else menu.append(pick);
    }
  }
  menu.append(
    button(
      "＋ 新建台词集",
      () => openNewCollection(app, anchor),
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
