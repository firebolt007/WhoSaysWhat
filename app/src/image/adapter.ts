import {
  imageAdapter as engineImage,
  type AvatarAdapter,
  type AvatarInstance,
} from 'untitled-pixi-live2d-engine/avatar'
import type { ModelPackage } from '../avatar/types'
import { PLACES, setOf, stateIn, statesIn, type SetName } from './states'

// The site's image format, registered in avatar/formats.ts in place of the
// engine's: the engine's image model, whose expressions are its owner's
// states (states.ts) instead of the engine's motion presets, so an image has
// 表情 and no 动作. The engine plays a state as its base motion plus its
// effect; the state's symbol and background are the app's to draw (later).

/** The owner the library writes into a package it hands on (avatar/types.ts). */
const ownerOf = (data: ModelPackage) => data.characterId

/** A set's states as expression options, with their icons for the pickers. */
function expressionsOf(set: SetName): { id: string; label: string; emoji: string }[] {
  return statesIn(set).map(([id, state]) => ({
    id,
    label: state.label,
    emoji: state.icon,
  }))
}

export const imageAdapter: AvatarAdapter = {
  format: engineImage.format,
  extensions: engineImage.extensions,
  choices: (data) => ({
    expressions: expressionsOf(setOf(ownerOf(data))),
    motions: [],
  }),
  async create(data, context) {
    return withStates(
      await engineImage.create(data, context),
      setOf(ownerOf(data)),
    )
  },
}

/** An engine image whose expressions are a set's states; it offers no 动作. */
export function withStates(
  avatar: AvatarInstance,
  set: SetName,
): AvatarInstance {
  return {
    view: avatar.view,
    width: avatar.width,
    height: avatar.height,
    presentation: avatar.presentation,
    get supportsMouseTracking() {
      return avatar.supportsMouseTracking
    },
    setExpression(id) {
      const state = id === null ? undefined : stateIn(set, id)
      if (id !== null && !state) throw new Error('Unknown image expression')
      // 默认 (null): the picture's own motion again, and no effect.
      avatar.setMotion?.(state?.motion ?? null)
      avatar.setEffect?.(state?.effect ?? null, PLACES[set])
    },
    setReducedMotion: (value) => avatar.setReducedMotion?.(value),
    destroy: () => avatar.destroy(),
  }
}
