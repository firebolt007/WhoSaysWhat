import { button, element, icon } from "../dom";
import { closeOverlay, openPopover } from "../overlay";
import type { ReaderContext } from "./context";

// The collection header in text mode (FRONTEND_DESIGN_V2 §3.2): the title,
// editable in place for the user's own collections, and the row
// 「N 句 · description」 with 按原作排序, 分享 and ⋯.

/** 「文字 | 逐句」: in the text header and in stage mode's compact row. */
export function modeSwitch(app: ReaderContext): HTMLElement {
  const switcher = element("div", "mode-switch");
  const text = button("文字", () => app.setMode("text"), "tool", "文字模式");
  const stage = button("逐句", () => app.setMode("stage"), "tool", "逐句模式");
  text.prepend(icon("lines"));
  stage.prepend(icon("bubble"));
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
  const input = element("input", "collection-title editable-title");
  input.value = collection.name;
  input.setAttribute("aria-label", "台词集名称");
  input.onchange = () => {
    collection.name = input.value.trim() || "未命名台词集";
    input.value = collection.name;
    app.persist();
  };
  input.onkeydown = (event) => {
    if (event.key === "Enter") input.blur();
  };
  return input;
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
  const share = button("分享", () => app.shareCollection(), "text-button");
  share.prepend(icon("share"));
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
            app.download(
              app.exportCollection(collection),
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
              app.confirmDelete(collection);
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
