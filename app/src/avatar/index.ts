export type {
  AvatarContext,
  AvatarLine,
  AvatarService,
  AvatarSnapshot,
  AvatarState,
  ModelInfo,
  ModelPackage,
  ModelKind,
  ImportOptions,
  EmotionOption,
} from './types'
import { ModelImporter } from 'untitled-pixi-live2d-engine/import'
export function createModelImporter(): ModelImporter {
  return new ModelImporter({
    runtimeBase: new URL('./avatar-runtime/', document.baseURI),
  })
}
export { AvatarScene } from './scene'
import { AvatarController } from './controller'
import type { AvatarService } from './types'
export function createAvatars(options: {
  host: HTMLElement
}): Promise<AvatarService> {
  return AvatarController.create(options.host)
}

// Reader integration: model library, pure collection rules and scene are separate.
export { AvatarLibrary, stateEmoji } from './library'
export type { AvatarModel, ModelState, SiteAvatar } from './library'
export {
  resolveAppearance,
  resolveAppearances,
  selectLineModel,
  selectLineState,
  selectLineMotion,
  avatarPreferences,
  collectionDefault,
  removeModelReferences,
} from './appearance'
export type {
  CollectionAvatars,
  LineAppearance,
  ResolvedAppearance,
} from './appearance'

export { avatarFormats } from './formats'
export type {
  AvatarAdapter,
  AvatarInstance,
  AvatarChoices,
} from 'untitled-pixi-live2d-engine/avatar'
