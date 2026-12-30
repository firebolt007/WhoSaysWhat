import { selectLineModel, selectLineState, type ResolvedAppearance } from "../avatar/appearance";
import { appearanceChoices, type AvatarChoice } from "../avatar-ui/picker";
import { thumbnail } from "../avatar-ui/thumbnails";
import { deleteScript, scriptLooks } from "../groups";
import { insertCustom, isEmptyCustom, moveLine, removeLines, setField } from "../lines";
import { backstageLanguages } from "../store";
import { lineLanguages } from "../text";
import { button, element, iconButton, tool } from "../ui/dom";
import { closeOverlay, notify, openModal } from "../ui/overlay";
import { composing } from "../ui/text-field";
import type { Character, Collection, CustomLine } from "../types";
import { speakersOf } from "./card";
import type { HomeContext } from "./context";
import "./script-editor.css";

// The editor of a group's script (小组台词集, doc/FEAT_SCRIPT.md), a dialog
// opened from the group card. The lines read as a dialogue, the second member
// on the right, in the languages the backstage shows (Aa). Everything saves
// while typing; Enter starts the other member's line. The line being edited
// has its tools below it, and a face opens that line's models and expressions.

/**
 * `onClose` runs once the script is final: its empty lines are gone, or it is
 * deleted. `fresh`: just made, so start in its first line.
 */
export function openScriptEditor(
  app: HomeContext,
  script: Collection,
  members: readonly Character[],
  onClose: () => void,
  fresh = false,
): void {
  const library = app.avatarLibrary;
  const languages = backstageLanguages(app.data.settings);
  /** The line being edited, and the one whose models are open. */
  let active = script.lines?.[0];
  let picking: string | undefined;
  /** Models whose files were asked for: a picture's expressions are in them. */
  const asked = new Set<string>();

  const root = element("div", "script-editor");
  const list = element("div", "script-lines");
  const foot = element("footer", "script-foot");
  root.append(list, foot);

  const rows = () => [...list.querySelectorAll<HTMLElement>(".script-line")];
  const rowOf = (id?: string) => rows().find((row) => row.dataset.id === id);
  const speakerOf = (line: CustomLine) =>
    members.find((member) => member.id === line.speakerIds[0]) ?? members[0]!;

  function add(after?: string) {
    const line = insertCustom(app.data, script, after);
    app.persist();
    active = line.id;
    picking = undefined;
    draw("textarea");
  }
  function remove(id: string) {
    const at = script.lines!.indexOf(id);
    removeLines(app.data, script, [id]);
    app.persist();
    active = script.lines![at] ?? script.lines!.at(-1);
    picking = undefined;
    draw(".script-remove");
  }
  function move(id: string, by: 1 | -1) {
    const target = script.lines![script.lines!.indexOf(id) + by];
    if (!target || !moveLine(script, id, target, by > 0)) return;
    app.persist();
    draw(by > 0 ? ".script-down" : ".script-up");
  }
  /** Another line is being edited: its tools show, in place. */
  function activate(id: string) {
    if (active === id) return;
    active = id;
    const row = rowOf(id)!;
    const top = row.getBoundingClientRect().top;
    if (picking && picking !== id) {
      picking = undefined;
      showLooks();
    }
    for (const other of rows()) other.classList.toggle("active", other === row);
    fitAll();
    // The tools of the line above are gone: keep this one under the pointer.
    list.scrollTop += row.getBoundingClientRect().top - top;
  }

  /** A field as tall as its text. */
  const fit = (field: HTMLTextAreaElement) => {
    field.style.height = "auto";
    field.style.height = `${field.scrollHeight}px`;
  };
  const fitAll = () => list.querySelectorAll("textarea").forEach(fit);

  function field(line: CustomLine, name: "ja" | "zh"): HTMLTextAreaElement {
    const input = element("textarea", `script-${name}`);
    input.rows = 1;
    input.value = line[name];
    input.placeholder = name === "ja" ? "台词…" : "中文…";
    input.lang = name === "ja" ? "ja" : "zh-Hans";
    input.setAttribute("aria-label", name === "ja" ? "日文台词" : "中文翻译");
    input.addEventListener("input", () => {
      setField(app.data, script, line.id, name, input.value);
      app.persist();
      fit(input);
    });
    input.addEventListener("focus", () => activate(line.id));
    input.addEventListener("keydown", (event) => {
      // Escape there leaves the input method, not the editor.
      if (composing(event)) event.stopPropagation();
      else if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        if (!isEmptyCustom(app.data, script, line.id)) add(line.id);
      }
    });
    return input;
  }

  function row(line: CustomLine): HTMLElement {
    const speaker = speakerOf(line);
    const node = element("article", "script-line");
    node.classList.toggle("second", members.indexOf(speaker) > 0);
    node.classList.toggle("active", active === line.id);
    node.dataset.id = line.id;
    node.style.setProperty("--character", speaker.color);
    const text = element("div", "script-text");
    text.append(element("small", "script-speaker", speaker.name));
    const visible = lineLanguages(line, languages);
    if (visible.ja) text.append(field(line, "ja"));
    if (visible.zh) text.append(field(line, "zh"));
    // Beside the words, the line is still the thing clicked.
    text.addEventListener("click", (event) => {
      if (event.target === text || (event.target as Element).matches(".script-speaker"))
        text.querySelector("textarea")!.focus();
    });
    const at = script.lines!.indexOf(line.id);
    const up = tool("down", () => move(line.id, -1), "script-up", "上移");
    const down = tool("down", () => move(line.id, 1), "script-down", "下移");
    up.disabled = at === 0;
    down.disabled = at === script.lines!.length - 1;
    const bar = element("div", "script-tools");
    bar.append(
      speakersOf(app, line, members, () => {
        picking = undefined;
        draw('.speaker-chip[aria-pressed="true"]');
      }),
      up,
      down,
      tool("x", () => remove(line.id), "script-remove", "删除这句"),
    );
    text.append(bar);
    node.append(element("span", "script-face"), text);
    return node;
  }

  /** The line's face, marked with its expression; it opens the choices. */
  function face(line: CustomLine, look: ResolvedAppearance | undefined): HTMLElement {
    const speaker = speakerOf(line);
    const state = look?.model?.states.find((item) => item.id === look.stateId);
    const node = button(
      "",
      () => {
        if (!library) return notify("头像库不可用，请检查浏览器存储后重试。");
        const open = picking !== line.id;
        activate(line.id);
        picking = open ? line.id : undefined;
        showLooks();
        list.querySelector(".script-picker")?.scrollIntoView({ block: "nearest" });
      },
      "script-face",
      `${speaker.name}的模型：${look?.model?.name ?? "姓名首字"}${state ? `，${state.label}` : ""}`,
    );
    node.setAttribute("aria-expanded", String(picking === line.id));
    node.append(thumbnail(look?.model, speaker.name[0] ?? ""));
    if (state) node.append(element("span", "script-mood", state.emoji));
    return node;
  }

  /** The reader's choices (avatar-ui/picker.ts), under the line. */
  function picker(line: CustomLine, look: ResolvedAppearance): HTMLElement {
    const { id: speaker, name } = speakerOf(line);
    const box = element("div", "script-picker avatar-picker");
    box.append(
      ...appearanceChoices(
        library!,
        {
          name,
          characterId: speaker,
          read: () => look,
          select: (modelId: string | null, { stateId }: AvatarChoice = {}) => {
            // An expression of the model carried on keeps the line inheriting it.
            if (stateId === undefined) selectLineModel(script, line.id, speaker, modelId);
            else selectLineState(script, line.id, speaker, modelId!, stateId);
            app.persist();
            showLooks();
          },
        },
        // Playback has no motions (doc/FEAT_SCRIPT.md).
        { kinds: ["state"] },
      ),
    );
    return box;
  }

  /**
   * Draw the faces and the open choices again, leaving the text fields alone:
   * a choice also changes the lines that carry it on, and a model's
   * expressions arrive with its file, maybe while typing.
   */
  function showLooks() {
    const looks = library && scriptLooks(app.data, script, library);
    for (const node of rows()) {
      const line = app.data.userLines.find((item) => item.id === node.dataset.id)!;
      const look = looks?.get(line.id);
      if (library && look?.model && !asked.has(look.model.id)) {
        asked.add(look.model.id);
        library.package(look.model.id).catch((error) => {
          if (root.isConnected) notify(String(error));
        });
      }
      replace(node.querySelector<HTMLElement>(".script-face")!, face(line, look));
      const old = node.querySelector<HTMLElement>(".script-picker");
      if (picking !== line.id || !look) old?.remove();
      else if (old) replace(old, picker(line, look));
      else node.querySelector(".script-text")!.append(picker(line, look));
    }
  }

  /** All the lines again; `focus` names what to focus in the active one. */
  function draw(focus?: string) {
    const scroll = list.scrollTop;
    list.replaceChildren(
      ...(script.lines ?? []).flatMap((id) => {
        const line = app.data.userLines.find((item) => item.id === id);
        return line ? [row(line)] : [];
      }),
      iconButton("plus", "加一句", () => add(script.lines?.at(-1)), "script-add"),
    );
    showLooks();
    fitAll();
    list.scrollTop = scroll;
    if (!focus) return;
    const node = rowOf(active);
    const target =
      node?.querySelector<HTMLElement>(`${focus}:not(:disabled)`) ??
      node?.querySelector<HTMLElement>(".tool:not(:disabled)") ??
      list.querySelector<HTMLElement>(".script-add")!;
    target.focus({ preventScroll: true });
    (node ?? target).scrollIntoView({ block: "nearest" });
  }

  foot.append(
    iconButton(
      "trash",
      "删除台词集",
      () => {
        closeOverlay(true); // Focus on the entry, for the confirmation to return to.
        confirmDeleteScript(app, script, onClose, () => {
          closeOverlay(true);
          openScriptEditor(app, script, members, onClose);
        });
      },
      "text-button danger",
    ),
    button("完成", () => closeOverlay(true), "primary"),
  );
  openModal("小组台词集", root, {
    staysOnResize: true,
    onClose: () => {
      unsubscribe?.();
      removeEventListener("resize", fitAll);
      removeLines(
        app.data,
        script,
        (script.lines ?? []).filter((id) => isEmptyCustom(app.data, script, id)),
      );
      app.persist();
      onClose();
    },
  });
  const unsubscribe = library?.subscribe(() => showLooks());
  addEventListener("resize", fitAll);
  const card = root.closest<HTMLElement>(".modal")!;
  card.classList.add("script-modal");
  card.querySelector("h2")!.replaceWith(title(app, script, members));
  draw(fresh ? "textarea" : undefined);
  if (!fresh) card.querySelector<HTMLElement>(".modal-heading .tool")!.focus();
}

/** Swap a node drawn again, keeping focus on the same button in it. */
function replace(old: HTMLElement, next: HTMLElement) {
  const buttons = (node: HTMLElement) =>
    node.matches("button") ? [node] : [...node.querySelectorAll<HTMLElement>("button")];
  const at = buttons(old).indexOf(document.activeElement as HTMLElement);
  old.replaceWith(next);
  if (at >= 0) buttons(next)[at]?.focus({ preventScroll: true });
}

/** The script's name, in the heading's place; left blank, the old one stays. */
function title(
  app: HomeContext,
  script: Collection,
  members: readonly Character[],
): HTMLElement {
  const before = script.name;
  const input = element("input", "script-title");
  input.value = before;
  input.setAttribute("aria-label", "台词集名称");
  input.addEventListener("input", () => {
    script.name = input.value.trim() || before;
    app.persist();
  });
  input.addEventListener("blur", () => (input.value = script.name));
  input.addEventListener("keydown", (event) => {
    if (composing(event)) event.stopPropagation();
    else if (event.key === "Enter") input.blur();
  });
  const heading = element("div", "script-heading");
  heading.append(input, element("small", "", members.map((m) => m.name).join(" x ")));
  return heading;
}

function confirmDeleteScript(
  app: HomeContext,
  script: Collection,
  onDeleted: () => void,
  back: () => void,
) {
  const panel = element("div", "confirm-panel delete-group");
  const actions = element("div", "confirm-actions");
  actions.append(
    button("返回编辑", back, "text-button"),
    button(
      "删除台词集",
      () => {
        closeOverlay();
        deleteScript(app.data, script.id);
        app.persist();
        onDeleted();
        document.querySelector<HTMLElement>(".card-scripts .card-line-add")?.focus();
      },
      "primary danger",
    ),
  );
  panel.append(
    element("p", "", `删除「${script.name}」？里面的台词会一起删除，不能撤销。`),
    element("p", "muted", `${script.lines?.length ?? 0} 句`),
    actions,
  );
  openModal("删除台词集", panel);
}
