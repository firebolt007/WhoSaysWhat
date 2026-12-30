import { openAvatarImport } from "../avatar-ui/import";
import { thumbnail } from "../avatar-ui/thumbnails";
import type { AvatarModel } from "../avatar/library";
import { addToCast, removeFromCast } from "../cast";
import {
  appearsIn,
  hideBuiltin,
  renameCharacter,
  setColor,
  setDefaultModel,
  toggleImageBase,
} from "../characters";
import { insertCustom, isEmptyCustom, removeLines, setField, setSpeakers } from "../lines";
import { backstageLanguages, offStagePool } from "../store";
import { lineLanguages } from "../text";
import { button, element, icon, iconButton, svgPath, tool } from "../ui/dom";
import { dragScroll } from "../ui/drag-scroll";
import { closeOverlay, openModal } from "../ui/overlay";
import { composing, inlineField } from "../ui/text-field";
import type { Character, CharacterId, CustomLine, GroupId } from "../types";
import { type HomeContext, view } from "./context";
import { confirmDeleteCharacter, swatches } from "./manage";

// The character card (CHARACTER_PAGE_V2.md §4): the right-hand panel with the
// name, origin, local storage notice, colour palette, models, the off-stage
// lines (台下台词) and 「出现在」. A model tile clicked once becomes the
// character's default for the reader's stage (CHARACTER_PAGE_V2 §4); on the
// backstage a figure changes its model only with the switch button on its
// tag. 上场 / 下场 changes the cast. A built-in
// can be hidden; a user character can be deleted (manage.ts).

const KINDS: Record<string, string> = {
  chibi: "Q版",
  image: "图片",
  pngtuber: "PNGTuber",
  live2d: "Live2D",
};

export function renderCard(
  app: HomeContext,
  close: () => void,
): HTMLElement | null {
  // Only a character the lists offer: a built-in's card closes while
  // 「属性关闭」.
  const character = app.characters().find((c) => c.id === view.card);
  if (!character) return null;
  const card = element("aside", "character-card");
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", `${character.name} 的角色卡`);
  card.style.setProperty("--character", character.color);
  const top = element("header", "door-top");
  top.append(
    tool(
      "back",
      () => {
        view.card = null;
        view.pinned = true;
        view.highlight = character.id;
        app.redraw();
      },
      "door-back",
      "返回人物栏",
    ),
    element("h2", "", "人物卡"),
    tool("x", close, "door-close", "关上拉门"),
  );
  const body = element("div", "card-body");
  body.append(
    identity(app, character),
    colours(app, character),
    models(app, character),
    offStage(app, character.id),
    appearances(app, character),
  );
  card.append(top, body, footer(app, character));
  return card;
}

/** Portrait, name, origin and the local storage notice. */
function identity(app: HomeContext, character: Character): HTMLElement {
  const builtin = character.origin === "builtin";
  const section = element("div", "card-identity");
  section.append(
    thumbnail(
      app.avatarLibrary?.defaultFor(character.id),
      character.name[0] ?? "",
    ),
  );
  // A built-in's name is read-only; a user character's is edited in place.
  if (builtin) section.append(element("h3", "card-name", character.name));
  else {
    section.append(
      inlineField("card-name", "名字", {
        value: character.name,
        placeholder: "名字（必填）",
        commit: (text) => {
          if (renameCharacter(app.data, character.id, text)) app.changed();
          else return character.name; // a name is required: keep the old one
        },
      }),
    );
  }
  section.append(
    element(
      "small",
      "card-origin",
      builtin
        ? "内置角色"
        : "",
    ),
  );
  return section;
}

/** Hide or delete on the left, 上场 / 下场 on the right; the card stays open. */
function footer(app: HomeContext, character: Character): HTMLElement {
  const foot = element("footer", "card-footer");
  if (character.origin === "builtin") {
    const hide = iconButton(
      "hide",
      "隐藏角色",
      () => {
        hideBuiltin(app.data, character.id);
        view.card = null;
        app.changed();
      },
      "text-button card-hide",
      `隐藏${character.name}`,
    );
    foot.append(hide);
  } else {
    const remove = iconButton(
      "trash",
      "删除角色",
      () => confirmDeleteCharacter(app, character),
      "text-button danger card-hide",
      `删除${character.name}`,
    );
    foot.append(remove);
  }
  // The cast action: a cast member is on stage, off the veranda.
  const settings = app.data.settings;
  const on = app.isCast(character.id);
  const cast = iconButton(
    on ? "minus" : "plus",
    on ? "下场" : "上场",
    () => {
      if (on) removeFromCast(settings, character.id);
      else addToCast(settings, character.id);
      app.changed();
    },
    "text-button card-cast",
    `${on ? "让" : "请"}${character.name}${on ? "下场" : "上场"}`,
  );
  cast.setAttribute("aria-pressed", String(on));
  foot.append(cast);
  return foot;
}

function colours(app: HomeContext, character: Character): HTMLElement {
  const section = element("section", "card-section card-colours");
  section.append(
    element("h3", "", "颜色"),
    swatches(character.color, (hex) => {
      setColor(app.data, character.id, hex);
      app.changed();
    }),
  );
  return section;
}

function models(app: HomeContext, character: Character): HTMLElement {
  const section = element("section", "card-section");
  // A tile sets the stage default and shows the model beside the card.
  const heading = element("h3", "", "模型");
  heading.title = "点一下设为默认（舞台用它），旁边的角色也换上看看";
  const row = element("div", "card-heading card-model-heading");
  row.append(heading);
  section.append(row);
  const library = app.avatarLibrary;
  // The chibi's tile comes first; it is the default when the saved one is
  // gone. Without a library, only the chibi's tile shows.
  const current = library?.defaultFor(character.id);
  const hasBase = (model: AvatarModel) => !character.noBaseModelIds?.includes(model.id);
  if (current?.kind === "image") {
    const action = hasBase(current) ? "关闭底座" : "开启底座";
    const toggle = button(
      action,
      () => {
        toggleImageBase(app.data, character.id, current.id);
        app.changed();
        document.querySelector<HTMLButtonElement>(".card-base-toggle")?.focus({ preventScroll: true });
      },
      "card-base-toggle",
    );
    toggle.title = `为「${current.name}」${action}，仅在后台显示`;
    row.append(toggle);
  }
  const choose = (modelId: string) => {
    setDefaultModel(app.data, character.id, modelId);
    app.previewModel(character.id, modelId);
    app.changed();
  };
  const tiles = element("div", "card-models");
  dragScroll(tiles, "x");
  const tile = (model: AvatarModel | undefined) => {
    const id = model?.id ?? "chibi";
    // Share the backstage framing shot even when this character is in the cast.
    if (model?.source === "site" && !model.thumbnail)
      void library?.framingOf(id);
    const label = model?.name ?? "Q版";
    const wrap = element("div", "card-model");
    const pick = button(
      "",
      () => choose(id),
      "card-model-tile",
      `${label}（${KINDS[model?.kind ?? "chibi"] ?? model?.kind}）`,
    );
    const isDefault = model ? id === current?.id : true;
    pick.setAttribute("aria-pressed", String(isDefault));
    const portrait = element("span", "card-model-portrait");
    portrait.append(thumbnail(model, character.name[0]));
    if (model?.kind === "image") {
      const enabled = hasBase(model);
      pick.setAttribute("aria-description", enabled ? "后台底座已开启" : "后台底座已关闭");
      if (enabled)
        portrait.append(
          svgPath(
            "M5 10C-1 10 0 3 6 4Q9 0 14 3C17 -1 24 -1 27 3Q32 0 35 4C41 3 41 10 35 10Q31 12 27 10Q20 12 13 10Q9 12 5 10Z",
            "card-model-cloud",
            "0 0 40 12",
          ),
        );
    }
    pick.append(portrait, element("small", "", label));
    wrap.append(pick);
    if (isDefault) {
      wrap.append(element("span", "card-default", "默认"));
      // Keep the selected picture in view when changing its base redraws the card.
      requestAnimationFrame(() => {
        if (wrap.isConnected && wrap.offsetLeft + wrap.offsetWidth > tiles.clientWidth)
          tiles.scrollLeft = wrap.offsetLeft + wrap.offsetWidth - tiles.clientWidth;
      });
    }
    // Models the user added can be deleted; site models and the chibi stay.
    if (model?.source === "local")
      wrap.append(
        tool("x", () => confirmDelete(app, model), "card-model-delete", `删除模型 ${label}`),
      );
    tiles.append(wrap);
  };
  const models = library?.list(character.id) ?? [];
  if (models.length)
    [
      ...models.filter((m) => m.source === "chibi"),
      ...models.filter((m) => m.source !== "chibi"),
    ].forEach(tile);
  else tile(undefined);
  if (library)
    tiles.append(
      tool(
        "plus",
        () =>
          // An added model becomes the default (READER_DATA_V2.md).
          openAvatarImport(library, character.id, character.name, (model) =>
            choose(model.id),
          ),
        "card-model-add",
        "添加模型",
      ),
    );
  section.append(tiles);
  return section;
}

function confirmDelete(app: HomeContext, model: AvatarModel) {
  const panel = element("div", "confirm-panel");
  panel.append(
    element("p", "", `删除模型「${model.name}」？用到它的台词会改用默认模型。`),
    button(
      "删除模型",
      () => {
        closeOverlay();
        void app.deleteModel(model.id);
      },
      "primary danger",
    ),
  );
  openModal("删除模型", panel);
}

/**
 * 台下台词: the lines of a character's (or a group's) own list, edited
 * inline. Enter inserts the next line, ＋ adds one at the end, ✕ deletes
 * one; a line left empty is removed when focus leaves it. Lines written
 * here are 「原创」, said by the character; a group's by one of its
 * `members` each, picked with speaker chips (a new line goes to the other
 * member than the line above).
 */
export function offStage(
  app: HomeContext,
  owner: CharacterId | GroupId,
  members?: readonly Character[],
): HTMLElement {
  const section = element("section", "card-section card-lines");
  const heading = element("div", "card-heading");
  heading.append(element("h3", "", "台下台词"));
  section.append(heading);
  const pool = offStagePool(app.data, owner);
  if (!pool) return section;
  const focusLine = (id: string) =>
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLInputElement>(`.card-line[data-id="${id}"] input`)
        ?.focus(),
    );
  const add = (after?: string) => {
    const line = insertCustom(app.data, pool, after);
    app.changed();
    focusLine(line.id);
  };
  const list = element("div", "card-line-list");
  dragScroll(list, "y");
  const languages = backstageLanguages(app.data.settings);
  for (const id of pool.lines ?? []) {
    const line = app.data.userLines.find((l) => l.id === id);
    if (!line) continue;
    const row = element("div", "card-line");
    row.dataset.id = id;
    if (members) row.append(speakersOf(app, line, members));
    const field = (name: "ja" | "zh", label: string, placeholder: string) => {
      const input = element("input", `card-line-${name}`);
      input.value = line[name];
      input.placeholder = placeholder;
      input.lang = name === "ja" ? "ja" : "zh-Hans";
      input.setAttribute("aria-label", label);
      input.addEventListener("input", () => {
        setField(app.data, pool, id, name, input.value);
        app.persist();
      });
      input.addEventListener("keydown", (event) => {
        if (composing(event)) return;
        if (event.key === "Enter" && !event.shiftKey) {
          event.preventDefault();
          if (!isEmptyCustom(app.data, pool, id)) add(id);
        }
      });
      return input;
    };
    const texts = element("div", "card-line-texts");
    const visible = lineLanguages(line, languages);
    if (visible.ja) texts.append(field("ja", "日文台词", "台词…"));
    if (visible.zh) texts.append(field("zh", "中文翻译", "中文…"));
    row.append(
      texts,
      tool(
        "x",
        () => {
          removeLines(app.data, pool, [id]);
          app.changed();
        },
        "card-line-remove",
        "删除这句",
      ),
    );
    row.addEventListener("focusout", (event) => {
      if (row.contains(event.relatedTarget as Node)) return;
      if (isEmptyCustom(app.data, pool, id)) {
        removeLines(app.data, pool, [id]);
        app.changed();
      }
    });
    list.append(row);
  }
  if (!list.childElementCount)
    list.append(element("p", "muted card-lines-empty", "还没有台下台词"));
  // Enter inserts the next line; ＋ stays beside the heading.
  list.title = "回车接着写下一句";
  heading.append(
    tool("plus", () => add(pool.lines?.at(-1)), "card-line-add", "加一句台下台词"),
  );
  section.append(list);
  return section;
}

/**
 * A group's line: which member says it, one chip each (as in the reader).
 * Also used by a script's editor (script-editor.ts), where the line then
 * changes sides (`onChange`).
 */
export function speakersOf(
  app: HomeContext,
  line: CustomLine,
  members: readonly Character[],
  onChange?: () => void,
): HTMLElement {
  const chips = element("div", "speaker-chips card-line-speakers");
  chips.setAttribute("role", "group");
  chips.setAttribute("aria-label", "说话角色");
  const press = (speaker: CharacterId) =>
    chips
      .querySelectorAll<HTMLElement>(".speaker-chip")
      .forEach((chip, i) => chip.setAttribute("aria-pressed", String(members[i]!.id === speaker)));
  for (const member of members) {
    const chip = button(
      member.name.slice(0, 1),
      () => {
        setSpeakers(app.data, line.id, [member.id]);
        app.persist();
        press(member.id);
        onChange?.();
      },
      "speaker-chip",
      member.name,
    );
    chip.style.setProperty("--character", member.color);
    chips.append(chip);
  }
  press(line.speakerIds[0] ?? members[0]!.id);
  return chips;
}

/** 「出现在」: read-only labels; only the top picker selects a collection. */
function appearances(app: HomeContext, character: Character): HTMLElement {
  const section = element("section", "card-section card-appears");
  section.append(element("h3", "", "台词集"));
  const collections = appearsIn(
    character,
    app.data.collections,
    app.speakersOf,
  );
  const labels = element("div", "card-appears-list");
  dragScroll(labels, "x");
  for (const collection of collections)
    labels.append(element("span", "card-appears-label", collection.name));
  if (!collections.length)
    labels.append(element("span", "muted", "还没有出现在任何台词集里"));
  section.append(labels);
  return section;
}
