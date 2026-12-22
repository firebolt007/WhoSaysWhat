import { button, element } from "../ui/dom";
import {
  copyLines,
  inPools,
  poolTargets,
  removeLines,
  togglePools,
} from "../lines";
import { closeOverlay, notify, openPopover } from "../ui/overlay";
import { newCollection } from "../store";
import { plainJapanese } from "../text";
import type { Collection } from "../types";
import { selectCollection } from "../cast";
import type { ReaderContext } from "./context";
import { stopEditing } from "./edit";

// Selecting lines and the selection bar (FRONTEND_DESIGN_V2 §3.5):
// ✕ 已选 N 句 全选 │ 台下 ＋台词集 移除 │ 复制 │ 完成

const bar = document.querySelector<HTMLElement>("#action-bar")!;

export function renderSelection(app: ReaderContext) {
  document.querySelectorAll<HTMLElement>(".reading-line").forEach((row) => {
    const ids: string[] = JSON.parse(row.dataset.members ?? "[]");
    const selected = ids.length > 0 && ids.every((id) => app.selected.has(id));
    row.classList.toggle("selected", selected);
    row
      .querySelector(".bubble")
      ?.setAttribute("aria-pressed", String(selected));
  });
  // Selection mode: nothing can be edited or inserted (style.css).
  document
    .querySelector(".reading-content")
    ?.classList.toggle("selecting", app.selected.size > 0);
  bar.replaceChildren();
  if (!app.selected.size || app.page !== "read" || app.mode !== "text") return;
  const actions = element("div", "selection-actions");
  const ids = app.selectionIds();
  const collections = button(
    "＋台词集",
    () => addMenu(app, collections, ids),
    "bar-button",
  );
  const done = () => {
    app.selected.clear();
    renderSelection(app);
  };
  actions.append(
    button("✕", done, "bar-button", "取消选择"),
    element("span", "selection-count", `已选 ${ids.length} 句`),
    button(
      "全选",
      () => {
        const visibleRows = [
          ...document.querySelectorAll<HTMLElement>(".reading-line"),
        ].filter((row) => row.getClientRects().length);
        app.selected = new Set(
          visibleRows.flatMap(
            (row) => JSON.parse(row.dataset.members ?? "[]") as string[],
          ),
        );
        renderSelection(app);
      },
      "bar-button",
    ),
    element("span", "bar-divider"),
    button(
      offStageAll(app, ids) ? "从台下移除" : "台下",
      () => toggleOffStage(app, ids),
      "bar-button",
    ),
    collections,
  );
  if (app.collection().type === "user")
    actions.append(
      button("移除", () => removeSelected(app, ids), "bar-button"),
    );
  actions.append(
    element("span", "bar-divider"),
    button(
      "复制",
      () => {
        void copyText(app, ids);
      },
      "bar-button",
    ),
    element("span", "bar-divider"),
    button("完成", done, "bar-button primary"),
  );
  bar.append(actions);
}
/** 「移除」: delete the lines from this collection, with 「撤销」. */
export function removeSelected(app: ReaderContext, ids: string[]) {
  const collection = app.collection();
  if (collection.type !== "user") return;
  const before = app.snapshot();
  removeLines(app.data, collection, ids);
  app.selected.clear();
  app.persist();
  app.render();
  notify(`已移除 ${ids.length} 句`, () => app.undo(before, ids));
}
/**
 * A click on empty space (not a line, a control or an open popover) leaves
 * selection mode. An open popover swallows the click first (overlay.ts).
 */
export function clearOnEmptyClick(app: ReaderContext, event: MouseEvent) {
  if (
    (!app.selected.size && !app.editingLine) ||
    app.page !== "read" ||
    app.mode !== "text"
  )
    return;
  const target = event.target;
  if (!(target instanceof Element) || getSelection()?.toString()) return;
  if (
    target.closest(
      ".reading-line, .annotation-line, .annotation-box, .context-block, button, a, input, textarea, select, label, summary, [role='button'], [contenteditable='true'], #action-bar, #toast, .popover, .modal-backdrop",
    )
  )
    return;
  // It also ends editing.
  if (app.editingLine) {
    app.selected.clear();
    stopEditing(app);
    return;
  }
  app.selected.clear();
  renderSelection(app);
}
export function addMenu(
  app: ReaderContext,
  anchor: HTMLElement,
  ids: string[],
) {
  const content = element("div", "add-menu");
  content.append(element("h3", "", `把 ${ids.length} 句加入到`));
  for (const collection of app.data.collections.filter(
    (c) => c.type === "user",
  )) {
    const pick = button(
      collection.name,
      () => addToCollection(app, collection, ids),
      "menu-item",
    );
    content.append(pick);
  }
  const form = element("form", "inline-form");
  const input = element("input");
  input.placeholder = "新建台词集…";
  input.setAttribute("aria-label", "新台词集名称");
  const create = element("button", "primary", "新建");
  create.type = "submit";
  form.append(input, create);
  form.onsubmit = (event) => {
    event.preventDefault();
    const c = newCollection(input.value.trim() || "未命名台词集");
    app.data.collections.push(c);
    addToCollection(app, c, ids);
  };
  content.append(form);
  openPopover(anchor, content);
}
/** 「＋台词集」: copies of the lines (doc/READER_DATA_V2.md). */
export function addToCollection(
  app: ReaderContext,
  collection: Collection,
  ids: string[],
) {
  const before = app.snapshot();
  const copies = copyLines(
    app.data,
    app.collection(),
    collection,
    ids,
    app.lineOf,
  );
  app.selected.clear();
  closeOverlay();
  app.persist();
  app.render();
  notify(
    `已把 ${copies.length} 句加入「${collection.name}」`,
    () => app.undo(before, ids),
    // 「去编辑」: the reader switches to that collection.
    () => {
      selectCollection(app.data.settings, collection.id);
      app.persist();
      app.current = 0;
      app.navigate("read");
    },
  );
}
/** 「从台下移除」 applies to these lines. */
export function offStageAll(app: ReaderContext, ids: string[]) {
  return inPools(app.data, ids, app.lineOf);
}
/** 「台下」 / 「从台下移除」. */
export function toggleOffStage(app: ReaderContext, ids: string[]) {
  if (!poolTargets(app.data, ids, app.lineOf).length) {
    notify("这些台词没有已确认的目录角色，暂不能加入台下台词。");
    return;
  }
  const before = app.snapshot();
  const { removed: remove, placed } = togglePools(app.data, ids, app.lineOf);
  app.selected.clear();
  app.persist();
  closeOverlay();
  app.render();
  notify(
    remove
      ? "已移出台下台词"
      : `已加入台下台词${placed < ids.length ? "（跳过未标注角色）" : ""}`,
    () => app.undo(before, ids),
  );
}
/** 「复制」: the lines as text on the clipboard. */
export async function copyText(app: ReaderContext, ids: string[]) {
  try {
    await navigator.clipboard.writeText(
      ids
        .map((id) => {
          const l = app.line(id);
          return `${app.name(l)}：${plainJapanese(l.ja)}${l.zh ? `\n${l.zh}` : ""}`;
        })
        .join("\n\n"),
    );
    app.selected.clear();
    renderSelection(app);
    notify(`已复制 ${ids.length} 句`);
  } catch {
    notify("复制失败，请允许浏览器访问剪贴板。");
  }
}
