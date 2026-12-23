import { gintamaShown, setMain, toggleOther } from "../cast";
import { exportCollection } from "../transfer";
import { button, element, iconButton, switchButton, tool } from "../ui/dom";
import { dragScroll } from "../ui/drag-scroll";
import { closeOverlay, notify, openPopover } from "../ui/overlay";
import { inlineField } from "../ui/text-field";
import { confirmDelete, download, shareCollection } from "./collections";
import type { ReaderContext } from "./context";
import { openSearch } from "./search";

// The collection header in text mode (FRONTEND_DESIGN_V2 §3.2): the title,
// editable in place for the user's own collections, the tools (cast
// initials and 「选择人物」, search, Aa and its display switches, the mode
// switch), and the row 「N 句 · description」 with 按原作排序, 分享 and ⋯.

/** 「文字 | 逐句」: in the text header and in stage mode's compact row. */
export function modeSwitch(app: ReaderContext): HTMLElement {
  const switcher = element("div", "mode-switch");
  const text = iconButton("lines", "文字", () => app.setMode("text"), "tool", "文字模式");
  const stage = iconButton("bubble", "逐句", () => app.setMode("stage"), "tool", "逐句模式");
  text.setAttribute("aria-pressed", String(app.mode === "text"));
  stage.setAttribute("aria-pressed", String(app.mode === "stage"));
  switcher.append(text, stage);
  return switcher;
}
/** The title: a text field for the user's own collections. */
export function collectionTitle(app: ReaderContext): HTMLElement {
  const collection = app.collection();
  if (collection.type !== "user")
    return element("h1", "collection-title", collection.name);
  return inlineField("collection-title editable-title", "台词集名称", {
    value: collection.name,
    commit: (text) => {
      collection.name = text || "未命名台词集";
      app.persist();
      return collection.name;
    },
  });
}

/** 「N 句 · description」 and the collection's actions. */
export function collectionSubtitle(app: ReaderContext): HTMLElement {
  const collection = app.collection();
  const row = element("div", "reader-subtitle");
  row.append(
    element(
      "span",
      "subtitle-text",
      `${app.shown.length} 句 · ${
        collection.type === "orig"
          ? `原作台词：可修改备注、模型与状态 · 当前第 ${app.episode} 集`
          : "拖动排序，点文字直接编辑"
      }`,
    ),
  );
  // The collection's actions; on phones they move up into the nav row.
  const actions = element("span", "subtitle-actions");
  if (collection.type !== "orig")
    actions.append(button("按原作排序", () => app.sortCollection(), "text-button"));
  const share = iconButton("share", "分享", () => shareCollection(app));
  actions.append(share);
  const more = button(
    "⋯",
    () => {
      const menu = element("div", "collection-actions");
      menu.append(
        button(
          "导出这个台词集",
          () => {
            closeOverlay();
            download(
              exportCollection(app.data, collection),
              `collection-${collection.id}.json`,
            );
          },
          "menu-item",
        ),
      );
      if (collection.type === "user")
        menu.append(
          button(
            "删除台词集",
            () => {
              closeOverlay();
              confirmDelete(app, collection);
            },
            "menu-item danger",
          ),
        );
      openPopover(more, menu);
    },
    "text-button",
    "更多",
  );
  actions.append(more);
  row.append(actions);
  return row;
}

/**
 * Text mode's fixed header (UI_IMPLEMENTATION_V2 "Fixed header"): the title
 * row with the cast initials, search, Aa and 「文字 / 逐句」, the metadata
 * row, and an empty progress area (progress.ts fills it).
 */
export function renderHeader(app: ReaderContext): HTMLElement {
  const header = element("header", "reader-header");
  const row = element("div", "reader-title-row");
  const titleGroup = element("div", "title-group");
  // Collections are chosen on the home page (doc/CHARACTER_PAGE_V2.md);
  // the title of the user's own collection edits in place (reader/header.ts).
  titleGroup.append(collectionTitle(app));
  const tools = element("div", "reader-tools");
  // Every cast initial in one scrolling row beside a fixed ▾; either
  // opens 「选择人物」 (UI_IMPLEMENTATION_V2 "Toolbar and progress").
  const people = tool("down", () => peoplePanel(app, people), "people-trigger", "角色选择");
  people.dataset.uiKey = "people";
  const active = app.characters().filter((c) =>
    app.isCast(c.id),
  );
  active.sort(
    (a, b) =>
      Number(b.id === app.cast().main) - Number(a.id === app.cast().main),
  );
  const faces = element("div", "people-faces");
  dragScroll(faces, "x");
  faces.addEventListener("click", () => peoplePanel(app, people));
  for (const c of active) {
    const face = element("span", "mini-avatar", c.name[0]);
    face.title = c.name;
    face.style.background = c.color;
    faces.append(face);
  }
  const strip = element("div", "people-strip");
  strip.append(faces, people);
  const search = tool("search", () => openSearch(app), "search-trigger", "搜索台词");
  const display = button(
    "Aa",
    () => displayPanel(app, display),
    "tool display-trigger",
    "显示设置",
  );
  display.dataset.uiKey = "display";
  // Search looks through the original only: not while 「属性关闭」.
  if (gintamaShown(app.data.settings)) tools.append(strip, search);
  else tools.append(strip);
  tools.append(display, element("span", "tool-divider"), modeSwitch(app));
  row.append(titleGroup, tools);
  header.append(row, collectionSubtitle(app));
  app.progress = element("div", "progress");
  header.append(app.progress);
  return header;
}

/** 「选择人物」: the main character and the others in the cast. */
export function peoplePanel(app: ReaderContext, anchor: HTMLElement) {
  const update = (group: "main" | "others", characterId: string) => {
    app.revealed.clear();
    app.contextOpen.clear();
    app.persist();
    app.render();
    closeOverlay();
    peoplePanel(app, document.querySelector<HTMLElement>(".people-trigger")!);
    Array.from(
      document.querySelectorAll<HTMLElement>(
        `.people-panel [data-people-group="${group}"] button`,
      ),
    )
      .find((node) => node.dataset.characterId === characterId)
      ?.focus({ preventScroll: true });
  };
  const content = element("div", "people-panel");
  dragScroll(content, "y");
  content.append(
    element("h3", "", "主视角"),
    element("p", "muted", "显示在左边"),
  );
  const main = element("div", "people-options");
  main.dataset.peopleGroup = "main";
  for (const c of app.characters()) {
    const pick = button(
      c.name,
      () => {
        setMain(app.data.settings, c.id);
        update("main", c.id);
      },
      "person",
    );
    pick.dataset.characterId = c.id;
    pick.style.setProperty("--character", c.color);
    pick.setAttribute(
      "aria-pressed",
      String(c.id === app.cast().main),
    );
    main.append(pick);
  }
  content.append(
    main,
    element("hr"),
    element("h3", "", "对话角色"),
    element("p", "muted", "展开显示，可多选；其他对话折叠保留"),
  );
  const others = element("div", "people-options");
  others.dataset.peopleGroup = "others";
  for (const c of app.characters().filter(
    (c) => c.id !== app.cast().main,
  )) {
    const pick = button(
      c.name,
      () => {
        toggleOther(app.data.settings, c.id, app.added());
        update("others", c.id);
      },
      "person",
    );
    pick.dataset.characterId = c.id;
    pick.style.setProperty("--character", c.color);
    pick.setAttribute(
      "aria-pressed",
      String(app.isCast(c.id)),
    );
    others.append(pick);
  }
  content.append(others);
  openPopover(anchor, content);
}

/** Aa: which of 原文, 翻译 and 备注 the collection shows. */
export function displayPanel(app: ReaderContext, anchor: HTMLElement) {
  const content = element("div", "display-panel");
  const collection = app.collection();
  for (const [key, name] of [
    ["ja", "原文"],
    ["zh", "翻译"],
    ["note", "备注"],
  ] as const) {
    const toggle = switchButton(
      name,
      collection.display[key],
      () => {
        // At least one of 原文 and 翻译 stays on (§3.3).
        const other = key === "ja" ? "zh" : key === "zh" ? "ja" : null;
        if (other && collection.display[key] && !collection.display[other]) {
          notify("至少显示一种语言");
          return;
        }
        collection.display[key] = !collection.display[key];
        toggle.setAttribute("aria-checked", String(collection.display[key]));
        app.persist();
        app.render();
      },
      "toggle-row",
    );
    content.append(toggle);
  }
  openPopover(anchor, content);
}
