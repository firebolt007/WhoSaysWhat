import { button, element } from "../ui/dom";
import { dragScroll } from "../ui/drag-scroll";
import { closeOverlay, hasOverlay, notify, openPopover } from "../ui/overlay";
import { composing } from "../ui/text-field";
import {
  defaultSpeakers,
  type Field,
  insertCustom,
  isEmptyCustom,
  nextSpeaker,
  removeEmptyCustom,
  removeLines,
  setField,
  setKind,
  setSpeakers,
  speakerChoices,
} from "../lines";
import { memberIds } from "../reading";
import { noteFor } from "../store";
import type {
  Character,
  CharacterId,
  CustomLine,
  Line,
  Source,
} from "../types";
import type { ReaderContext } from "./context";
import { body, sources, translationVisible } from "./text";

// Editing a line in place in text mode (FRONTEND_DESIGN_V2 §3.5, "Editing"):
// in the user's own collections the text of self-written lines; in every
// collection a line's note. Typing saves without a redraw; adding or removing
// a line redraws and puts the caret back in the line being edited.

const placeholders: Record<Field, string> = {
  ja: "台词（台词、翻译、备注写一项就行）",
  zh: "添加翻译…",
  note: "添加备注…",
};
const labels: Record<Field, string> = { ja: "台词", zh: "翻译", note: "备注" };

/** The self-written line behind `id`, when this collection may change its text. */
function ownLine(app: ReaderContext, id: string): CustomLine | undefined {
  return app.collection().type === "user"
    ? app.data.userLines.find((line) => line.id === id)
    : undefined;
}
/**
 * The fields a line edits: what Aa shows of its text, and the note. An
 * annotation (注记) has no note.
 */
function editableFields(app: ReaderContext, id: string): Field[] {
  const own = ownLine(app, id);
  if (!own) return ["note"];
  const display = app.collection().display;
  const text: Field[] = [];
  if (display.ja || !display.zh) text.push("ja");
  if (display.zh) text.push("zh");
  return own.kind === "annotation" ? text : [...text, "note"];
}
/** Speaker defaults and Tab cycling start with the reader viewpoint. */
function readerCast(app: ReaderContext): CharacterId[] {
  const { main, cast } = app.cast();
  return main ? [main, ...cast.filter((id) => id !== main)] : [];
}

/** A dialogue line's default speaker at its place in the collection. */
function speakersAt(app: ReaderContext, id: string): CharacterId[] {
  const ids = app.collection().lines ?? [];
  return defaultSpeakers(
    ids.slice(0, Math.max(0, ids.indexOf(id))).map(app.lineOf),
    readerCast(app),
  );
}
/** Change the line being edited, then redraw with the caret kept. */
function change(app: ReaderContext, edit: () => void) {
  edit();
  app.persist();
  app.render();
}

/** Start editing a line. An empty line left behind is removed. */
export function startEditing(app: ReaderContext, id: string, field?: Field) {
  if (app.editingLine === id) return;
  stopEditing(app, false);
  app.selected.clear();
  app.editingLine = id;
  app.editField = field ?? null;
  app.render();
}
/** Stop editing; an empty self-written line is removed, as before. */
export function stopEditing(app: ReaderContext, redraw = true) {
  const id = app.editingLine;
  if (!id) return;
  app.editingLine = null;
  app.editField = null;
  if (removeEmptyCustom(app.data, app.collection(), id)) app.persist();
  if (redraw) app.render();
}
/**
 * Insert an empty dialogue line below `after` (or at the end) and edit it.
 * Its speaker is the other party to the previous dialogue line.
 */
export function insertBelow(app: ReaderContext, after?: string) {
  const collection = app.collection();
  if (collection.type !== "user") return;
  const current = app.editingLine;
  if (
    current &&
    current === after &&
    isEmptyCustom(app.data, collection, current)
  )
    return focusEditing(app);
  if (current !== after) stopEditing(app, false);
  const ids = collection.lines ?? [];
  const index = after ? ids.indexOf(after) + 1 : ids.length;
  const speakers = defaultSpeakers(
    ids.slice(0, index).map(app.lineOf),
    readerCast(app),
  );
  const line = insertCustom(app.data, collection, after, speakers);
  app.selected.clear();
  app.editingLine = line.id;
  app.editField = editableFields(app, line.id)[0];
  app.persist();
  app.render();
}

/** The bubble of the line being edited: text fields, or the text and a note. */
export function editingBubble(app: ReaderContext, line: Line): HTMLElement {
  const collection = app.collection();
  const own = ownLine(app, line.id);
  const box = element("div", "bubble editing-bubble");
  // Original text stays read-only; its note shows in the field below instead.
  if (!own) box.append(body(app, line, translationVisible(app, line)));
  const fields: HTMLTextAreaElement[] = [];
  for (const field of editableFields(app, line.id)) {
    const value =
      field === "note"
        ? noteFor(app.data, collection, line.id)
        : (own?.[field] ?? "");
    const input = element("textarea", `edit-field ${field}`);
    input.rows = 1;
    input.value = value;
    input.placeholder = placeholders[field];
    input.dataset.field = field;
    input.lang = field === "ja" ? "ja" : "zh-Hans";
    input.setAttribute("aria-label", labels[field]);
    const fit = () => {
      input.style.height = "auto";
      input.style.height = `${input.scrollHeight}px`;
    };
    input.addEventListener("input", () => {
      setField(app.data, collection, line.id, field, input.value);
      app.persist();
      fit();
    });
    input.addEventListener("focus", () => (app.editField = field));
    input.addEventListener("keydown", (event) => keys(app, line, event));
    requestAnimationFrame(fit);
    fields.push(input);
    box.append(input);
  }
  if (!own)
    box.append(
      element("small", "read-only-hint", "原作台词 · 可修改备注、模型与状态"),
    );
  // Put the caret back once the redraw is on the page.
  requestAnimationFrame(() => {
    if (hasOverlay() || app.editingLine !== line.id) return;
    const target =
      fields.find((input) => input.dataset.field === app.editField) ??
      fields[0];
    if (!target?.isConnected || document.activeElement === target) return;
    target.focus({ preventScroll: true });
    target.setSelectionRange(target.value.length, target.value.length);
  });
  return box;
}
/**
 * The toolbar under the line being edited (§3.5, "Line toolbar"):
 * [台词 | 注记] │ speaker chips … (?) │ 来源 ▾ │ 移除
 * An annotation has only 台词 | 注记 and 移除; the original only its hint.
 */
export function lineToolbar(app: ReaderContext, line: Line): HTMLElement[] {
  const own = ownLine(app, line.id);
  if (!own) return [];
  const bar = element("div", "line-toolbar");
  const kinds = element("div", "kind-switch");
  kinds.setAttribute("role", "group");
  kinds.setAttribute("aria-label", "台词类型");
  for (const [kind, label] of [
    ["dialogue", "台词"],
    ["annotation", "注记"],
  ] as const) {
    const pick = button(label, () => {
      if (own.kind !== kind)
        change(app, () =>
          setKind(app.data, own.id, kind, speakersAt(app, own.id)),
        );
    });
    pick.setAttribute("aria-pressed", String(own.kind === kind));
    kinds.append(pick);
  }
  bar.append(kinds);
  if (own.kind === "dialogue")
    bar.append(speakerChips(app, own), sourceMenu(app, own));
  bar.append(
    button("移除", () => removeEditing(app, own.id), "text-button remove-line"),
  );
  return [bar];
}
// More chips than this: the cast and the line's speakers, then 「…」.
const CHIPS = 8;
function speakerChips(app: ReaderContext, own: CustomLine): HTMLElement {
  const chips = element("div", "speaker-chips");
  dragScroll(chips, "x");
  chips.setAttribute("role", "group");
  chips.setAttribute("aria-label", "说话角色");
  const cast = readerCast(app);
  const all = speakerChoices(app.characters(), cast);
  const shown =
    all.length <= CHIPS
      ? all
      : all.filter((c) => cast.includes(c.id) || own.speakerIds.includes(c.id));
  const chip = (character: Character) => {
    const pick = button(
      character.name.slice(0, 1),
      () => change(app, () => setSpeakers(app.data, own.id, [character.id])),
      "speaker-chip",
      character.name,
    );
    pick.style.setProperty("--character", character.color);
    pick.setAttribute(
      "aria-pressed",
      String(own.speakerIds.includes(character.id)),
    );
    return pick;
  };
  chips.append(...shown.map(chip));
  if (shown.length < all.length) {
    const more = button(
      "…",
      () => {
        const list = element("div", "speaker-chips all-speakers");
        list.append(...all.map(chip));
        openPopover(more, list);
      },
      "speaker-chip more",
      "所有角色",
    );
    chips.append(more);
  }
  const unknown = button(
    "?",
    () => change(app, () => setSpeakers(app.data, own.id, [])),
    "speaker-chip unknown",
    "未标注",
  );
  unknown.setAttribute("aria-pressed", String(!own.speakerIds.length));
  chips.append(unknown);
  return chips;
}
function sourceMenu(app: ReaderContext, own: CustomLine): HTMLElement {
  const trigger = button(
    `${sources[own.source]} ▾`,
    () => {
      const menu = element("div", "source-menu");
      // 「动画原作」 is only for copies of original lines, never picked by hand.
      for (const [value, label] of Object.entries(sources).filter(
        ([value]) => value !== "anime" || own.source === "anime",
      )) {
        const pick = button(
          label,
          () => {
            closeOverlay();
            change(app, () => (own.source = value as Source));
          },
          "menu-item",
        );
        pick.setAttribute("aria-current", String(value === own.source));
        menu.append(pick);
      }
      openPopover(trigger, menu);
    },
    "text-button source-button",
    `来源：${sources[own.source]}`,
  );
  return trigger;
}
/** 「移除」 in the toolbar: delete the line, with 「撤销」. */
function removeEditing(app: ReaderContext, id: string) {
  const before = app.snapshot();
  app.editingLine = null;
  removeLines(app.data, app.collection(), [id]);
  app.persist();
  app.render();
  notify("已移除台词", () => app.undo(before));
}
/** The round dashed ＋ under the line being edited. */
export function insertButton(app: ReaderContext, line: Line): HTMLElement[] {
  if (!ownLine(app, line.id)) return [];
  return [
    button(
      "＋",
      () => insertBelow(app, line.id),
      "insert-below",
      "在下面加一句",
    ),
  ];
}
/** The margin's ＋, next to ⋮⋮, in the user's own collections (hidden while selecting). */
export function marginInsert(app: ReaderContext, line: Line): HTMLElement[] {
  if (app.collection().type !== "user") return [];
  return [
    button(
      "＋",
      () => insertBelow(app, line.id),
      "margin-insert",
      "在下方插入台词",
    ),
  ];
}

// Keys while editing (§3.5). An input method's composition keeps its keys.
function keys(app: ReaderContext, line: Line, event: KeyboardEvent) {
  if (composing(event)) return;
  const collection = app.collection();
  if (event.key === "Escape") {
    // Stop editing and select this line.
    event.preventDefault();
    event.stopPropagation();
    stopEditing(app, false);
    if (app.data.userLines.some((l) => l.id === line.id) || !line.custom) {
      app.selected = new Set(memberIds(line));
      app.lastSelected = line.id;
    }
    app.render();
    return;
  }
  if (event.key === "Enter" && !event.shiftKey) {
    // End this line; in an own collection, start a new one below.
    event.preventDefault();
    if (!ownLine(app, line.id)) return stopEditing(app);
    if (isEmptyCustom(app.data, collection, line.id)) return;
    insertBelow(app, line.id);
    return;
  }
  if (event.key === "Tab" && !event.shiftKey) {
    // In an empty line, cycle: main, the other cast members, 注记.
    const own = ownLine(app, line.id);
    if (!own || !isEmptyCustom(app.data, collection, line.id)) return;
    event.preventDefault();
    const next = nextSpeaker(own, readerCast(app));
    change(app, () => setKind(app.data, own.id, next.kind, next.speakerIds));
    return;
  }
  if (
    event.key === "Backspace" &&
    ownLine(app, line.id) &&
    isEmptyCustom(app.data, collection, line.id)
  ) {
    // Delete the empty line; the caret goes to the previous self-written one.
    event.preventDefault();
    const ids = collection.lines ?? [];
    const previous = ids
      .slice(0, ids.indexOf(line.id))
      .reverse()
      .find((id) => app.data.userLines.some((l) => l.id === id));
    stopEditing(app, false);
    if (previous) {
      app.editingLine = previous;
      app.editField = null;
    }
    app.render();
  }
}
function focusEditing(app: ReaderContext) {
  document
    .querySelector<HTMLTextAreaElement>(".reading-line.editing textarea")
    ?.focus();
}

// Reordering (§3.5): in the user's own collections, drag a line by ⋮⋮. The
// line under the pointer shows where it will drop. Mouse uses native
// drag-and-drop; touch drags the handle directly (a tap still selects).
const ROWS = ".reading-line[data-id], .annotation-line[data-id]";
function clearDrop() {
  document
    .querySelectorAll(".drop-before, .drop-after, .dragging")
    .forEach((node) =>
      node.classList.remove("drop-before", "drop-after", "dragging"),
    );
}
function markDrop(row: Element, after: boolean) {
  document
    .querySelectorAll(".drop-before, .drop-after")
    .forEach((node) => node.classList.remove("drop-before", "drop-after"));
  row.classList.add(after ? "drop-after" : "drop-before");
}
const lowerHalf = (row: Element, y: number) => {
  const rect = row.getBoundingClientRect();
  return y > rect.top + rect.height / 2;
};
/** Make ⋮⋮ drag its line, in the user's own collections. */
export function draggableGrip(
  app: ReaderContext,
  grip: HTMLElement,
  row: HTMLElement,
  id: string,
) {
  if (app.collection().type !== "user") return;
  grip.draggable = true;
  grip.addEventListener("dragstart", (event) => {
    event.dataTransfer?.setData("text/plain", id);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
    row.classList.add("dragging");
  });
  grip.addEventListener("dragend", clearDrop);
  let touching = false,
    target: string | null = null,
    after = false,
    moved = false;
  grip.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "touch") return;
    touching = true;
    moved = false;
    target = null;
    grip.setPointerCapture(event.pointerId);
  });
  grip.addEventListener(
    "pointermove",
    (event) => {
      if (!touching) return;
      event.preventDefault();
      const over = document
        .elementFromPoint(event.clientX, event.clientY)
        ?.closest<HTMLElement>(ROWS);
      if (over && over !== row) {
        moved = true;
        row.classList.add("dragging");
        target = over.dataset.id ?? null;
        after = lowerHalf(over, event.clientY);
        markDrop(over, after);
      }
      if (event.clientY < 120) window.scrollBy(0, -12);
      else if (event.clientY > innerHeight - 80) window.scrollBy(0, 12);
    },
    { passive: false },
  );
  const end = () => {
    touching = false;
    clearDrop();
  };
  grip.addEventListener("pointerup", () => {
    if (!touching) return;
    end();
    if (moved && target) app.moveLine(id, target, after);
  });
  grip.addEventListener("pointercancel", end);
  // A drag is not a tap: it must not also select the line.
  grip.addEventListener(
    "click",
    (event) => {
      if (moved) {
        moved = false;
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },
    true,
  );
}
/** Let a line take a dragged line before or after it. */
export function dropTarget(app: ReaderContext, row: HTMLElement, id: string) {
  if (app.collection().type !== "user") return;
  row.addEventListener("dragover", (event) => {
    if (!event.dataTransfer?.types.includes("text/plain")) return;
    event.preventDefault();
    markDrop(row, lowerHalf(row, event.clientY));
  });
  row.addEventListener("dragleave", (event) => {
    if (!row.contains(event.relatedTarget as Node))
      row.classList.remove("drop-before", "drop-after");
  });
  row.addEventListener("drop", (event) => {
    event.preventDefault();
    const from = event.dataTransfer?.getData("text/plain");
    const after = lowerHalf(row, event.clientY);
    clearDrop();
    if (from && from !== id) app.moveLine(from, id, after);
  });
}
