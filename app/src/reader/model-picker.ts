import {
  selectLineModel,
  selectLineMotion,
  selectLineState,
} from "../avatar/appearance";
import { openAvatarPicker } from "../avatar-ui/picker";
import { speaks } from "../characters";
import type { CharacterId } from "../types";
import { button, element } from "../ui/dom";
import { closeOverlay, notify, openPopover } from "../ui/overlay";
import type { ReaderContext } from "./context";

// The model picker for a line's speaker (FRONTEND_DESIGN_V2 §3.5, the arcs in
// stage mode): what a choice saves and where it previews.

/**
 * A line's avatar (or the speaker's portrait on stage) clicked: the model,
 * state and motion picker for its character, as a list or the arcs
 * (avatar-ui/picker.ts, radial.ts). Choices are saved per line; the stage
 * previews them on the portrait. With several speakers, pick one first.
 */
export function openAppearance(
  app: ReaderContext,
  anchor: HTMLElement,
  ids: string[],
  options: {
    characterId?: CharacterId;
    side?: "left" | "right";
    rings?: boolean;
  } = {},
) {
  const library = app.avatarLibrary;
  if (!library) {
    notify("头像库不可用，请检查浏览器存储后重试。");
    return;
  }
  const characters = options.characterId
    ? [options.characterId]
    : [...new Set(ids.flatMap((id) => app.line(id).speakers))];
  if (!characters.length) {
    notify("未标注角色的台词不能设置人物模型。");
    return;
  }
  if (characters.length > 1) {
    const choices = element("div", "avatar-picker");
    choices.append(element("p", "muted", "选择要设置的角色"));
    for (const id of characters)
      choices.append(
        button(
          app.character(id)?.name ?? id,
          () => {
            closeOverlay();
            openAppearance(app, anchor, ids, { ...options, characterId: id });
          },
          "menu-item",
        ),
      );
    openPopover(anchor, choices);
    return;
  }
  const characterId = characters[0],
    collection = app.collection();
  const relevant = ids.filter((id) => speaks(app.line(id), characterId));
  const uuid = relevant[0] ?? ids[0] ?? "";
  const read = () => app.resolveAvatar(uuid, characterId);
  const commit = (operation: () => void) => {
    operation();
    app.persist();
    app.render();
  };
  openAvatarPicker(
    anchor,
    library,
    {
      name: app.character(characterId)?.name ?? characterId,
      characterId,
      side: options.side,
      original: collection.type === "orig",
      read,
      select: (modelId, choice = {}) => {
        const model = library.get(modelId);
        if (modelId && model?.characterId !== characterId)
          throw new Error("模型属于其他角色");
        if (
          model &&
          ((choice.stateId != null &&
            !model.states.some((item) => item.id === choice.stateId)) ||
            (choice.motionId != null &&
              !model.motions.some((item) => item.id === choice.motionId)))
        )
          return;
        commit(() => {
          for (const id of relevant) {
            if (
              !Object.keys(choice).length ||
              app.resolveAvatar(id, characterId).model?.id !== modelId
            )
              selectLineModel(collection, id, characterId, modelId);
            if (model && choice.stateId !== undefined)
              selectLineState(
                collection,
                id,
                characterId,
                model.id,
                choice.stateId,
              );
            if (model && choice.motionId !== undefined)
              selectLineMotion(
                collection,
                id,
                characterId,
                model.id,
                choice.motionId,
              );
          }
        });
      },
      preview: (modelId, choice) => {
        if (app.mode === "stage")
          void app.avatarStage
            ?.previewAppearance(characterId, modelId, choice)
            .catch((error) => notify(String(error)));
      },
      clearPreview: () => {
        void app.avatarStage?.clearPreview(characterId).catch(() => {});
      },
      bulk: async (scope, modelId) => {
        const model = library.get(modelId);
        if (!model || model.characterId !== characterId) return;
        const episode = app.line(uuid).episode;
        if (scope === "episode" && !episode) {
          notify("自写台词没有所属集数。");
          return;
        }
        const targets =
          collection.type === "orig"
            ? (app.archive.characterLines.get(characterId) ?? [])
                .filter(
                  (line) => scope !== "episode" || line.episode === episode,
                )
                .map((line) => line.uuid)
            : (collection.lines ?? []).filter(
                (id) =>
                  speaks(app.line(id), characterId) &&
                  (scope !== "episode" || app.line(id).episode === episode),
              );
        const before = app.snapshot();
        for (const id of targets)
          selectLineModel(collection, id, characterId, modelId);
        closeOverlay();
        app.persist();
        app.render();
        notify(`已为 ${targets.length} 句设置「${model.name}」`, () =>
          app.undo(before),
        );
      },
      remove: (modelId) => app.deleteModel(modelId),
    },
    options.rings,
  );
}
