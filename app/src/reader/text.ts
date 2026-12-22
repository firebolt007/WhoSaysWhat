import { button, element, ruby } from "../dom";
import { closeOverlay, hasOverlay, openPopover } from "../overlay";
import { foldContext, memberIds } from "../reading";
import { noteFor } from "../store";
import { joinBreaks, plainJapanese, time } from "../text";
import type { Display, Line, ReadingUnit, Source } from "../types";
import type { ReaderContext } from "./context";
import {
  editingBubble,
  insertBelow,
  draggableGrip,
  dropTarget,
  insertButton,
  lineToolbar,
  marginInsert,
  startEditing,
  stopEditing,
} from "./edit";
import { renderSelection } from "./selection";

// Text mode (文字): lines, folds of other dialogue and annotations. Clicking a
// line edits it (edit.ts); ⋮⋮, Cmd/Ctrl-click and Esc select.

export const sources: Record<Source, string> = {
  custom: "原创",
  anime: "动画原作",
  manga: "漫画",
  fan: "同人",
  other: "其他",
};

export function body(app: ReaderContext, line: Line, translation = true) {
  const collection = app.collection();
  const note = [
    ...new Set(
      memberIds(line)
        .map((id) => noteFor(app.data, collection, id))
        .filter(Boolean),
    ),
  ].join("\n");
  const display = collection.display;
  const parts: { key: keyof Display; text: string }[] = [
    { key: "ja", text: line.ja },
    { key: "zh", text: translation ? line.zh : "" },
    { key: "note", text: note },
  ];
  let visible = parts.filter((p) => p.text && display[p.key]);
  if (!visible.length) {
    const fallback = parts.find((p) => p.text);
    if (fallback) visible = [fallback];
  }
  const content = element("div", "line-body");
  for (const part of visible) {
    const paragraph = element(
      "p",
      `${part.key} ${part.key === "zh" && !visible.some((p) => p.key === "ja") ? "primary-text" : ""}`,
    );
    paragraph.lang = part.key === "ja" ? "ja" : "zh-Hans";
    // Caption lines that fit together are shown on one line (text.ts).
    if (part.key === "ja") paragraph.append(ruby(joinBreaks(part.text, "ja")));
    else if (part.key === "zh") paragraph.textContent = joinBreaks(part.text, "zh");
    else paragraph.textContent = part.text;
    if (part.key === "zh" && (line.confidence ?? 1) < 0.5) {
      paragraph.classList.add("doubtful");
      paragraph.append(element("small", "alignment-warning", "翻译对齐可疑"));
    }
    if (
      part.key === "note" &&
      collection.type !== "orig" &&
      memberIds(line).every((id) => !(id in collection.notes))
    )
      paragraph.classList.add("inherited");
    content.append(paragraph);
  }
  return content;
}
export function translationVisible(app: ReaderContext, line: Line) {
  return (
    !line.group ||
    app.shown.filter((item) => item.group === line.group).at(-1)?.id === line.id
  );
}
/** Text mode's content; the caller adds it to the page. */
export function renderText(app: ReaderContext): HTMLElement {
  const section = element(
    "main",
    `reading-content ${app.castIds().length <= 1 ? "single-speaker" : ""}`,
  );
  if (app.collection().type === "orig") {
    const info = app.archive.episodes.find((e) => e.episode === app.episode)!;
    // The chapter heading: centred between two short rules.
    const chapter = element("div", "episode-divider", `第 ${app.episode} 集`);
    chapter.append(element("small", "", info.netflix_episode));
    section.append(chapter);
  }
  if (!app.units.length) {
    const empty = element("div", "empty");
    empty.append(
      element("h2", "", "这里还没有相关台词"),
      element(
        "p",
        "muted",
        app.collection().type === "orig"
          ? "此集没有所选角色的已标注台词。可以切换集数或角色。"
          : "在阅读页选择台词加入，或者自己写一句。",
      ),
    );
    if (app.collection().type === "user")
      empty.append(
        button("＋", () => insertBelow(app), "insert-below", "添加第一句台词"),
      );
    if (app.collection().type === "orig") {
      const next = app.archive.episodes.find(
        (e) =>
          e.episode > app.episode &&
          app
            .characters()
            .some((c) => app.isCast(c.id) && c.episodes.includes(e.episode)),
      );
      if (next)
        empty.append(
          button(
            `下一集相关对话 · 第 ${next.episode} 集`,
            () => {
              void app.setEpisode(next.episode);
            },
            "primary",
          ),
        );
    }
    section.append(empty);
  }
  app.contextReveals.clear();
  const blocks = foldContext(
    app.units,
    (line) => app.focused(line),
    (line) => app.hasSelectedSpeaker(line),
    (line) => line.id === app.editingLine,
  );
  let scene = "";
  for (const block of blocks) {
    const line = block.kind === "context" ? block.units[0].line : block.line;
    if (app.collection().type === "orig" && scene !== line.scene) {
      scene = line.scene;
      const related = app.units
        .map((item) => item.line)
        .filter((item) => item.scene === scene);
      section.append(
        element(
          "div",
          "scene-divider",
          `${scene}　${time(related[0].start)} – ${time(related[related.length - 1].end)}`,
        ),
      );
    }
    if (block.kind === "annotation")
      section.append(...annotationRows(app, block.members));
    else if (block.kind === "context")
      section.append(contextBlock(app, block.units));
    else section.append(renderLine(app, block.line));
  }
  return section;
}
export function renderLine(app: ReaderContext, line: Line) {
  const index = app.shown.findIndex((item) => item.id === line.id);
  const editing = memberIds(line).includes(app.editingLine ?? "");
  const row = element(
    "article",
    `reading-line ${app.isMain(line) ? "main-side" : "other-side"}${editing ? " editing" : ""}`,
  );
  row.dataset.id = line.id;
  row.dataset.members = JSON.stringify(memberIds(line));
  row.dataset.index = String(index);
  row.style.setProperty("--character", app.color(line));
  // The avatar opens the model picker for this line (FRONTEND_DESIGN_V2 §3.5).
  const avatar = app.avatar(line, () =>
    app.openAppearance(avatar, memberIds(line)),
  );
  avatar.dataset.uiKey = `line-avatar:${line.id}`;
  // ⋮⋮ in the outer margin selects the line.
  const margin = element("div", "line-margin");
  const grip = button(
    "⋮⋮",
    (event) => toggleSelection(app, line.id, event.shiftKey),
    "grip",
    "选择台词",
  );
  grip.addEventListener("mousedown", (event) => {
    if (event.shiftKey) event.preventDefault();
  });
  margin.append(...marginInsert(app, line), grip);
  draggableGrip(app, grip, row, line.id);
  dropTarget(app, row, line.id);
  const area = element("div", "line-area");
  const nameRow = element("div", "line-name");
  nameRow.append(element("strong", "", app.name(line)));
  if (line.custom || line.speakerSource === "guess")
    nameRow.append(element("small", "tag", line.custom ? "自写" : "推测"));
  const meta = element(
    "span",
    "hover-meta",
    line.custom
      ? sources[line.source ?? "custom"]
      : `第 ${line.episode} 集 · ${line.scene} · ${time(line.start)}`,
  );
  nameRow.append(meta);
  if (editing) {
    area.append(
      nameRow,
      editingBubble(app, line),
      ...lineToolbar(app, line),
      ...insertButton(app, line),
    );
    row.append(margin, avatar, area);
    return row;
  }
  const bubble = element("div", "bubble");
  bubble.tabIndex = 0;
  bubble.setAttribute("role", "button");
  bubble.setAttribute("aria-label", `编辑台词：${plainJapanese(line.ja)}`);
  const showTranslation = translationVisible(app, line);
  bubble.append(body(app, line, showTranslation));
  if (
    line.group &&
    showTranslation &&
    (memberIds(line).length > 1 ||
      app.shown.filter((l) => l.group === line.group).length > 1)
  )
    bubble.append(element("small", "shared-label", "以上台词共享本组翻译"));
  bubble.addEventListener("mousedown", (event) => {
    if (event.shiftKey) event.preventDefault();
  });
  // A click edits the line; in selection mode, or with Cmd/Ctrl, it selects.
  bubble.addEventListener("click", (event) => {
    if (window.getSelection()?.toString()) return;
    if (app.selected.size || event.metaKey || event.ctrlKey)
      return toggleSelection(app, line.id, event.shiftKey);
    const paragraph = (event.target as Element).closest("p");
    startEditing(
      app,
      line.id,
      paragraph?.classList.contains("zh")
        ? "zh"
        : paragraph?.classList.contains("note")
          ? "note"
          : undefined,
    );
  });
  bubble.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      startEditing(app, line.id);
    } else if (event.key === " ") {
      event.preventDefault();
      toggleSelection(app, line.id, event.shiftKey);
    }
  });
  longPress(area);
  area.append(nameRow, bubble);
  row.append(margin, avatar, area);
  return row;
}
/**
 * Annotations in a block: read-only boxes, except the user's own (自写) ones
 * in their own collection, which edit in place one by one.
 */
function annotationRows(app: ReaderContext, lines: Line[]): HTMLElement[] {
  if (app.collection().type !== "user" || !lines.every((line) => line.custom))
    return [annotationBox(lines)];
  return lines.map((line) => annotationLine(app, line));
}
function annotationLine(app: ReaderContext, line: Line): HTMLElement {
  const row = element("article", "annotation-line");
  row.dataset.id = line.id;
  const margin = element("div", "line-margin");
  // Annotations are never selected: their ⋮⋮ only drags, or edits on a click.
  const grip = button(
    "⋮⋮",
    () => startEditing(app, line.id),
    "grip",
    "拖动排序",
  );
  margin.append(...marginInsert(app, line), grip);
  draggableGrip(app, grip, row, line.id);
  dropTarget(app, row, line.id);
  if (line.id === app.editingLine) {
    row.classList.add("editing");
    row.append(
      margin,
      editingBubble(app, line),
      ...lineToolbar(app, line),
      ...insertButton(app, line),
    );
    return row;
  }
  const box = annotationBox([line]);
  box.tabIndex = 0;
  box.setAttribute("role", "button");
  box.setAttribute("aria-label", `编辑注记：${plainJapanese(line.ja)}`);
  // Annotations are never selected; outside selection mode a click edits.
  box.addEventListener("click", () => {
    if (!app.selected.size && !getSelection()?.toString())
      startEditing(app, line.id);
  });
  box.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      startEditing(app, line.id);
    }
  });
  row.append(margin, box);
  return row;
}
export function annotationBox(lines: Line[], className = "") {
  const box = element("aside", `annotation-box ${className}`);
  box.dataset.members = JSON.stringify(lines.map((line) => line.id));
  box.setAttribute("aria-label", "字幕注记（只读）");
  for (const line of lines) {
    const text = element("p", "");
    text.lang = "ja";
    text.append(ruby(joinBreaks(line.ja, "ja")));
    box.append(text);
  }
  return box;
}
export function contextBlock(app: ReaderContext, units: ReadingUnit[]) {
  const details = element("details", "context-block");
  const key = units[0].line.id;
  const count = units.reduce(
    (sum, item) => sum + (item.kind === "dialogue" ? item.members.length : 0),
    0,
  );
  const annotations = units.reduce(
    (sum, item) => sum + (item.kind === "annotation" ? item.members.length : 0),
    0,
  );
  const label = count
    ? `其他对话 · ${count} 句${annotations ? ` · ${annotations} 条注记` : ""}`
    : `字幕注记 · ${annotations} 条`;
  const summary = element(
    "summary",
    "context-summary",
    `${label} · ${time(units[0].line.start)}–${time(units.at(-1)!.line.end)}`,
  );
  const hint = element(
    "small",
    "context-hint",
    matchMedia("(hover: none)").matches ? "轻触展开" : "悬停预览 · 点击展开",
  );
  summary.append(hint);
  const content = element("div", "context-content");
  let built = false;
  const populate = () => {
    if (!built) {
      content.append(
        ...units.flatMap((item) =>
          item.kind === "annotation"
            ? annotationRows(app, item.members)
            : [renderLine(app, item.line)],
        ),
      );
      built = true;
      renderSelection(app);
    }
  };
  const reveal = () => {
    details.open = true;
    app.contextOpen.add(key);
    populate();
  };
  for (const item of units)
    for (const id of memberIds(item.line)) app.contextReveals.set(id, reveal);
  details.append(summary, content);
  details.addEventListener("toggle", () => {
    hint.textContent = details.open
      ? "点击收起"
      : matchMedia("(hover: none)").matches
        ? "轻触展开"
        : "悬停预览 · 点击展开";
    if (details.open) {
      app.contextOpen.add(key);
      populate();
    } else app.contextOpen.delete(key);
    app.updateVisible();
  });
  if (app.contextOpen.has(key)) reveal();
  let openTimer: ReturnType<typeof setTimeout>,
    closeTimer: ReturnType<typeof setTimeout>;
  const cancel = () => {
    clearTimeout(openTimer);
    clearTimeout(closeTimer);
  };
  const closeSoon = () => {
    clearTimeout(openTimer);
    closeTimer = setTimeout(() => {
      if (
        preview?.isConnected &&
        !preview.contains(document.activeElement) &&
        !getSelection()?.toString()
      )
        closeOverlay();
    }, 250);
  };
  let preview: HTMLElement | null = null;
  summary.addEventListener("pointerenter", (event) => {
    if (event.pointerType !== "mouse" || details.open || hasOverlay()) return;
    clearTimeout(closeTimer);
    openTimer = setTimeout(() => {
      if (!summary.isConnected || hasOverlay() || details.open) return;
      preview = element("div", "context-preview");
      preview.append(
        button(
          "展开阅读",
          () => {
            reveal();
            closeOverlay();
          },
          "outlined",
        ),
      );
      for (const item of units) {
        if (item.kind === "annotation") {
          preview.append(annotationBox(item.members));
          continue;
        }
        const row = element("div", "context-preview-line");
        row.append(
          element(
            "small",
            "muted",
            `${app.name(item.line)} · ${time(item.line.start)}`,
          ),
          body(app, item.line, translationVisible(app, item.line)),
        );
        preview.append(row);
      }
      preview.addEventListener("pointerenter", cancel);
      preview.addEventListener("pointerleave", closeSoon);
      openPopover(summary, preview, cancel);
      preview.parentElement?.classList.add("context-popover");
    }, 180);
  });
  summary.addEventListener("pointerleave", closeSoon);
  summary.addEventListener("click", () => {
    cancel();
    if (preview?.isConnected) closeOverlay();
  });
  return details;
}
/** Touch: a long press reveals hover controls for 3.5 s. */
export function longPress(node: HTMLElement) {
  let timer: ReturnType<typeof setTimeout>;
  let consumed = false;
  let x = 0,
    y = 0;
  node.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "touch") return;
    x = event.clientX;
    y = event.clientY;
    consumed = false;
    timer = setTimeout(() => {
      consumed = true;
      node.classList.add("peek");
      setTimeout(() => node.classList.remove("peek"), 3500);
    }, 450);
  });
  node.addEventListener("pointermove", (event) => {
    if (Math.hypot(event.clientX - x, event.clientY - y) > 10)
      clearTimeout(timer);
  });
  node.addEventListener("pointerup", () => clearTimeout(timer));
  node.addEventListener("pointercancel", () => clearTimeout(timer));
  node.addEventListener(
    "click",
    (event) => {
      if (consumed) {
        consumed = false;
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },
    true,
  );
  node.addEventListener("contextmenu", (event) => {
    if (consumed) event.preventDefault();
  });
}
export function toggleSelection(app: ReaderContext, id: string, range = false) {
  // Nothing is edited while lines are selected.
  const wasEditing = app.editingLine !== null;
  stopEditing(app, false);
  if (range && app.lastSelected) {
    const visibleIds = new Set(
      [...document.querySelectorAll<HTMLElement>(".reading-line")]
        .filter((row) => row.getClientRects().length)
        .map((row) => row.dataset.id),
    );
    const a = app.shown.findIndex((l) => l.id === app.lastSelected),
      b = app.shown.findIndex((l) => l.id === id);
    for (const line of app.shown.slice(Math.min(a, b), Math.max(a, b) + 1))
      if (visibleIds.has(line.id))
        memberIds(line).forEach((member) => app.selected.add(member));
    window.getSelection()?.removeAllRanges();
  } else {
    const ids = memberIds(
      app.shown.find((line) => line.id === id) ?? app.line(id),
    );
    const remove = ids.every((member) => app.selected.has(member));
    for (const member of ids) {
      if (remove) app.selected.delete(member);
      else app.selected.add(member);
    }
  }
  app.lastSelected = id;
  if (wasEditing) app.render();
  else renderSelection(app);
}
