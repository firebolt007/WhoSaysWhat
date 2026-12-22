import { openAvatarImport } from "../avatar-ui/import";
import { thumbnail } from "../avatar-ui/thumbnails";
import type { AvatarModel } from "../avatar/library";
import { backstageModels, HEAVY_KINDS } from "../backstage";
import { addToCast, inCast, removeFromCast } from "../cast";
import {
  appearsIn,
  hideBuiltin,
  renameCharacter,
  setColor,
  setDefaultModel,
  toggleBackstage,
} from "../characters";
import { storedModelId } from "../chibi/id";
import { insertCustom, isEmptyCustom, removeLines, setField } from "../lines";
import { button, element } from "../dom";
import { closeOverlay, notify, openModal } from "../overlay";
import type { Character } from "../types";
import { type HomeContext, view } from "./context";
import { confirmDeleteCharacter, swatches } from "./manage";

// The character card (CHARACTER_PAGE_V2.md §4): the right-hand panel with the
// name, origin, local storage notice, colour palette, models, the off-stage
// lines (台下台词) and 「出现在」. A model tile clicked once becomes the
// character's default for the reader's stage; its check mark puts it on the
// backstage (CHARACTER_PAGE_V2 §4). 上场 / 下场 changes the cast. A built-in
// can be hidden; a user character can be deleted (manage.ts).

const KINDS: Record<string, string> = {
  chibi: "Q版",
  image: "图片",
  pngtuber: "PNGTuber",
  live2d: "Live2D",
};

export function renderCard(app: HomeContext): HTMLElement | null {
  const character = view.card ? app.character(view.card) : undefined;
  if (!character) return null;
  const builtin = character.origin === "builtin";
  const close = () => {
    view.card = null;
    app.redraw();
  };
  const card = element("aside", "character-card");
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", `${character.name} 的角色卡`);
  card.style.setProperty("--character", character.color);
  card.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !event.defaultPrevented) close();
  });
  const head = element("header", "card-head");
  const title = element("div", "card-title");
  title.append(element("span", "card-dot"));
  // A built-in's name is read-only; a user character's is edited in place.
  if (builtin) title.append(element("h2", "card-name", character.name));
  else {
    const name = element("input", "card-name");
    name.value = character.name;
    name.setAttribute("aria-label", "名字");
    name.placeholder = "名字（必填）";
    name.onchange = () => {
      if (renameCharacter(app.data, character.id, name.value)) app.changed();
      else name.value = character.name;
    };
    title.append(name);
  }
  // The cast toggle: a cast member is on stage, off the veranda.
  const settings = app.data.settings;
  const on = inCast(settings, character.id, app.added());
  const cast = button(
    on ? "下场" : "上场",
    () => {
      if (on) removeFromCast(settings, character.id);
      else addToCast(settings, character.id);
      app.changed();
    },
    "outlined card-cast",
    `${on ? "让" : "请"}${character.name}${on ? "下场" : "上场"}`,
  );
  cast.setAttribute("aria-pressed", String(on));
  title.append(cast);
  head.append(
    button("▶", close, "card-close", "收起角色卡"),
    title,
    element(
      "span",
      "card-origin muted",
      builtin
        ? "内置角色 · 改动只保存在这个浏览器"
        : "你创造的角色 · 保存在这个浏览器",
    ),
  );
  card.append(
    head,
    colours(app, character),
    models(app, character),
    offStage(app, character),
    appearances(app, character),
  );
  if (builtin)
    card.append(
      button(
        "隐藏角色",
        () => {
          hideBuiltin(app.data, character.id);
          view.card = null;
          app.changed();
        },
        "outlined card-hide",
        `隐藏${character.name}`,
      ),
    );
  else
    card.append(
      button(
        "删除角色",
        () => confirmDeleteCharacter(app, character),
        "outlined danger card-hide",
        `删除${character.name}`,
      ),
    );
  return card;
}

function colours(app: HomeContext, character: Character): HTMLElement {
  const section = element("section", "card-section");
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
  const heading = element("div", "card-heading");
  heading.append(
    element("h3", "", "模型"),
    element("small", "muted", "点一下设为默认（舞台用它）· ✓ 的在后台出现"),
  );
  section.append(heading);
  const library = app.avatarLibrary;
  // The chibi's tile comes first; it is the default when the saved one is
  // gone. Without a library, only the chibi's tile shows.
  const current = library?.defaultFor(character.id)?.id;
  const choose = (modelId: string) => {
    setDefaultModel(app.data, character.id, modelId);
    app.changed();
  };
  // Heavy models share the backstage pool (backstage.ts).
  const isHeavy = (owner: string, modelId: string) =>
    HEAVY_KINDS.has(library?.get(modelId, owner)?.kind ?? "");
  const tiles = element("div", "card-models");
  const tile = (model: AvatarModel | undefined) => {
    const id = model?.id ?? "chibi";
    const label = model?.name ?? "Q版";
    const wrap = element("div", "card-model");
    const pick = button(
      "",
      () => choose(id),
      "card-model-tile",
      `${label}（${KINDS[model?.kind ?? "chibi"] ?? model?.kind}）`,
    );
    const isDefault = model ? id === current : true;
    pick.setAttribute("aria-pressed", String(isDefault));
    pick.append(thumbnail(model, character.name[0]), element("small", "", label));
    wrap.append(pick);
    if (isDefault) wrap.append(element("span", "card-default", "默认"));
    // The backstage check mark, independent of the default.
    const saved = storedModelId(id);
    const checked = backstageModels(character).includes(saved);
    const check = button(
      "✓",
      () => {
        const result = toggleBackstage(app.data, character.id, id, isHeavy);
        if (result === "full")
          notify("太多人啦：后台最多选 8 个 Live2D 或 PNGTuber 模型，先取消几个吧");
        else app.changed();
      },
      "card-model-check",
      `${label}在后台出现`,
    );
    check.setAttribute("aria-pressed", String(checked));
    wrap.append(check);
    // Models the user added can be deleted; site models and the chibi stay.
    if (model?.source === "local")
      wrap.append(
        button(
          "✕",
          () => confirmDelete(app, model),
          "card-model-delete",
          `删除模型 ${label}`,
        ),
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
      button(
        "＋",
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
 * 台下台词: the character's own lines, edited inline. Enter inserts the next
 * line, ＋ adds one at the end, ✕ deletes one; a line left empty is removed
 * when focus leaves it. Lines written here are 「原创」, said by the character.
 */
function offStage(app: HomeContext, character: Character): HTMLElement {
  const section = element("section", "card-section card-lines");
  const heading = element("div", "card-heading");
  heading.append(
    element("h3", "", "台下台词"),
    element("small", "muted", "回车接着写下一句"),
  );
  section.append(heading);
  const pool = app.data.collections.find(
    (c) => c.type === "pool" && c.owner === character.id,
  );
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
  for (const id of pool.lines ?? []) {
    const line = app.data.userLines.find((l) => l.id === id);
    if (!line) continue;
    const row = element("div", "card-line");
    row.dataset.id = id;
    const field = (name: "ja" | "zh", label: string, placeholder: string) => {
      const input = element("input", `card-line-${name}`);
      input.value = line[name];
      input.placeholder = placeholder;
      input.lang = name === "ja" ? "ja" : "zh-CN";
      input.setAttribute("aria-label", label);
      input.addEventListener("input", () => {
        setField(app.data, pool, id, name, input.value);
        app.persist();
      });
      input.addEventListener("keydown", (event) => {
        if (event.isComposing || event.keyCode === 229) return;
        if (event.key === "Enter" && !event.shiftKey) {
          event.preventDefault();
          if (!isEmptyCustom(app.data, pool, id)) add(id);
        }
      });
      return input;
    };
    const texts = element("div", "card-line-texts");
    texts.append(
      field("ja", "日文台词", "台词…"),
      field("zh", "中文翻译", "中文…"),
    );
    row.append(
      texts,
      button(
        "✕",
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
  section.append(
    list,
    button(
      "＋",
      () => add(pool.lines?.at(-1)),
      "card-line-add",
      "加一句台下台词",
    ),
  );
  return section;
}

/** 「出现在」: read-only labels; only the top picker selects a collection. */
function appearances(app: HomeContext, character: Character): HTMLElement {
  const section = element("section", "card-section card-appears");
  section.append(element("h3", "", "出现在"));
  const collections = appearsIn(
    character,
    app.data.collections,
    app.speakersOf,
  );
  const labels = element("div", "card-appears-list");
  for (const collection of collections)
    labels.append(element("span", "card-appears-label", collection.name));
  if (!collections.length)
    labels.append(element("span", "muted", "还没有出现在任何台词集里"));
  section.append(labels);
  return section;
}
