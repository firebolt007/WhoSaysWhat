import {
  createCharacter,
  deletionImpact,
  type LineChoice,
} from "../characters";
import { selectCollection } from "../cast";
import { newCollection } from "../store";
import { button, element } from "../ui/dom";
import { closeOverlay, openModal } from "../ui/overlay";
import { composing, inlineField } from "../ui/text-field";
import type { Character, CharacterId } from "../types";
import { type HomeContext, view } from "./context";

// Character management (CHARACTER_PAGE_V2.md §4–5): 「＋ 新角色」 and deleting
// a user character. Built-ins are hidden on their card instead.

/** Colours offered on the card and for a new character's scarf. */
export const PALETTE = [
  "#2f556b",
  "#775584",
  "#b55335",
  "#467264",
  "#c08a2b",
  "#3f7a8c",
  "#e06a8c",
  "#5d9b4a",
  "#7a5cc8",
  "#d94932",
  "#2f8f83",
  "#9a6b4f",
  "#4a5bc8",
  "#202322",
];

/** Colour swatches; the pressed one is `selected`. */
export function swatches(
  selected: string,
  pick: (hex: string) => void,
): HTMLElement {
  const row = element("div", "card-swatches");
  const list = PALETTE.includes(selected) ? PALETTE : [selected, ...PALETTE];
  for (const hex of list) {
    const swatch = button("", () => pick(hex), "card-swatch", `颜色 ${hex}`);
    swatch.style.setProperty("--swatch", hex);
    swatch.setAttribute("aria-pressed", String(hex === selected));
    row.append(swatch);
  }
  return row;
}

/**
 * 「＋ 新角色」: a required name and a scarf colour, the first one nobody
 * wears preselected. 「放进后台」 creates the character outside the cast and
 * opens its card.
 */
export function openCreate(app: HomeContext) {
  const worn = new Set(app.characters().map((c) => c.color));
  let color = PALETTE.find((hex) => !worn.has(hex)) ?? PALETTE[0];
  const panel = element("div", "confirm-panel create-character");
  const label = element("label", "create-name", "名字（必填）");
  const name = element("input");
  name.placeholder = "例如：小樱";
  label.append(name);
  const colours = element("div", "create-colours");
  const pick = (hex: string) => {
    color = hex;
    colours.replaceChildren(
      element("span", "", "围巾的颜色"),
      swatches(color, pick),
    );
  };
  pick(color);
  const create = button(
    "放进后台",
    () => {
      const character = createCharacter(app.data, name.value, color);
      if (!character) return;
      closeOverlay();
      view.card = character.id;
      view.dropping = character.id;
      view.pinned = false;
      app.changed();
    },
    "primary",
  );
  create.disabled = true;
  name.addEventListener("input", () => {
    create.disabled = !name.value.trim();
  });
  name.addEventListener("keydown", (event) => {
    if (composing(event)) return;
    if (event.key === "Enter") create.click();
  });
  const actions = element("div", "confirm-actions");
  actions.append(button("取消", () => closeOverlay(true), "outlined"), create);
  panel.append(
    label,
    colours,
    element(
      "p",
      "muted",
      "先是一个火柴人。之后在角色卡里可以加图片、PNGTuber 或 Live2D 模型。",
    ),
    actions,
  );
  openModal("创造角色", panel);
  name.focus();
}

/**
 * 「删除角色」: shows what goes with the character (models, off-stage lines,
 * groups) and the collections where it speaks; the user chooses what happens
 * to those lines. Nothing can be undone.
 */
export function confirmDeleteCharacter(app: HomeContext, character: Character) {
  const impact = deletionImpact(app.data, character.id);
  const models = (app.avatarLibrary?.list(character.id) ?? []).filter(
    (m) => m.source === "local",
  ).length;
  const panel = element("div", "confirm-panel delete-character");
  panel.append(
    element(
      "p",
      "",
      `删除「${character.name}」？TA 的模型和台下台词会一起删除，不能撤销。`,
    ),
    element(
      "p",
      "muted",
      `${models} 个模型 · ${impact.poolLines} 句台下台词`,
    ),
  );
  if (impact.groups.length) {
    panel.append(element("p", "", "一起删除的小组："));
    const list = element("ul", "delete-list");
    for (const group of impact.groups)
      list.append(
        element(
          "li",
          "",
          group.memberIds
            .map((id) => app.character(id)?.name ?? "未知角色")
            .join("・"),
        ),
      );
    panel.append(list);
  }
  let choice: LineChoice = { kind: "unassign" };
  if (impact.collections.length) {
    panel.append(element("p", "", "TA 在这些台词集里说话："));
    const list = element("ul", "delete-list");
    for (const { collection, lines } of impact.collections)
      list.append(
        element("li", "", `${collection.name} · ${lines.length} 句`),
      );
    const others = app.characters().filter((c) => c.id !== character.id);
    const target = element("select");
    target.setAttribute("aria-label", "改给谁");
    for (const other of others) {
      const option = element("option", "", other.name);
      option.value = other.id;
      target.append(option);
    }
    const options = element("fieldset", "delete-choice");
    options.append(element("legend", "", "这些台词："));
    const option = (label: string, make: () => LineChoice, extra?: HTMLElement) => {
      const row = element("label", "delete-option");
      const radio = element("input");
      radio.type = "radio";
      radio.name = "delete-lines";
      radio.checked = make().kind === choice.kind;
      radio.onchange = () => (choice = make());
      row.append(radio, label);
      if (extra) {
        row.append(extra);
        extra.addEventListener("change", () => {
          radio.checked = true;
          choice = make();
        });
      }
      options.append(row);
    };
    option("不指定说话人", () => ({ kind: "unassign" }));
    if (others.length)
      option(
        "改给",
        () => ({ kind: "reassign", to: target.value as CharacterId }),
        target,
      );
    option("删除这些台词（和别人一起说的只去掉 TA）", () => ({ kind: "delete" }));
    panel.append(list, options);
  }
  panel.append(
    button(
      "删除角色",
      () => {
        closeOverlay();
        view.card = null;
        void app.removeCharacter(character.id, choice);
      },
      "primary danger",
    ),
  );
  openModal("删除角色", panel);
}

/**
 * 「＋ 新建台词集」: the picker turns into a name field in place. Leaving it
 * (a click elsewhere, or Enter) creates and selects the collection; Escape
 * cancels. Nothing is created before that.
 */
export function openNewCollection(app: HomeContext, picker: HTMLElement) {
  closeOverlay();
  const name = inlineField(
    "collection-picker collection-name-input",
    "新台词集名称",
    {
      placeholder: "未命名台词集",
      once: true,
      commit: (text) => {
        const collection = newCollection(text || "未命名台词集");
        app.data.collections.push(collection);
        selectCollection(app.data.settings, collection.id);
        app.changed(); // save and redraw: the picker shows the new name
      },
      cancel: () => app.redraw(), // the picker button comes back
    },
  );
  picker.replaceWith(name);
  name.focus();
}