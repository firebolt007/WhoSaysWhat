import type { Texture, Ticker } from 'pixi.js'
import {
  imageAdapter as engineImage,
  type AvatarAdapter,
  type AvatarInstance,
} from 'untitled-pixi-live2d-engine/avatar'
import { faceLook, type Look } from '../avatar/faces'
import { FACE_NAMES, type FaceName, type Pose, type Poseable } from '../avatar/pose'
import type { ModelPackage } from '../avatar/types'
import {
  PLACES,
  setOf,
  stateIn,
  statesIn,
  type BackgroundName,
  type SetName,
  type SymbolName,
} from './states'
import { ShockLines, SymbolView } from './symbols'

// The site's image format, registered in avatar/formats.ts in place of the
// engine's: the engine's image model, whose expressions are its owner's
// states (states.ts) instead of the engine's motion presets, so an image has
// 表情 and no 动作. The engine plays a state as its base motion plus its
// effect; the app draws the state's symbol inside the picture (symbols.ts)
// and tells the stage its background (`StateLayers`, drawn behind the slot by
// avatar/scene.ts). On the backstage a picture also shows face words
// (avatar/faces.ts): the movement of the state a face borrows; the scene
// draws a face's symbol and background beside the model.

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
      context.ticker,
    )
  },
}

/** What a picture tells the stage about its expression's layers. */
export interface StateLayers {
  /** The expression's background, drawn behind the picture's slot. */
  readonly background: BackgroundName | undefined
  /** The picture itself, for a background's aura of its silhouette. */
  readonly picture: Texture | undefined
}
/** Does this instance tell the stage its expression's layers? */
export function hasStateLayers(instance: object): instance is StateLayers {
  return 'background' in instance && 'picture' in instance
}

/** Where a symbol sits in a picture, as shares: beside the head (a guess), the heart on the chest. */
const SYMBOL_AT = { x: 0.78, y: 0.16 }
const HEART_AT = { x: 0.4, y: 0.66 }

/**
 * An engine image whose expressions are a set's states; it offers no 动作.
 * It also takes a pose's face (the backstage): the face's movement plays
 * instead of the expression while the pose has a face, and the expression
 * shows again when it has none (a passing expression, figures/motion.ts
 * `poseOf`). It never moves its parts. It draws an expression's symbol
 * inside the picture and tells the stage its background; a face's symbol
 * and background are the backstage scene's to draw.
 */
export function withStates(
  avatar: AvatarInstance,
  set: SetName,
  ticker?: Pick<Ticker, 'add' | 'remove'>,
): AvatarInstance & Poseable & StateLayers {
  /** The expression chosen (a line's state, a click); none: 默认. */
  let expression: Look | undefined
  /** The pose's face; none: the expression shows. */
  let face: FaceName | undefined
  /** What plays now, so the engine is asked again only when it changes. */
  let playing: string | undefined
  let background: BackgroundName | undefined
  let reduced = false
  // The expression's symbol, inside the picture (made when first needed).
  let symbol: SymbolView | undefined
  let lines: ShockLines | undefined
  const picture = () =>
    (avatar.view as unknown as { plane?: { texture?: Texture } }).plane?.texture
  const showSymbol = (name: SymbolName | null) => {
    if (name === 'shockLines' && !lines) {
      lines = new ShockLines(avatar.width, avatar.height, picture())
      lines.still = reduced
      avatar.view.addChild(lines)
    } else if (name !== 'shockLines' && lines) {
      lines.destroy({ children: true })
      lines = undefined
    }
    const other = name === 'shockLines' ? null : name
    if (!other && !symbol) return
    if (!symbol) {
      symbol = new SymbolView()
      symbol.still = reduced
      symbol.scale.set((Math.min(avatar.width, avatar.height) / 100) * 0.21)
      avatar.view.addChild(symbol)
    }
    symbol.set(other)
    const at = other === 'heart' ? (PLACES[set]?.heart ?? HEART_AT) : SYMBOL_AT
    symbol.position.set(avatar.width * at.x, avatar.height * at.y)
  }
  const frame = (t: Ticker) => {
    symbol?.update(t.deltaMS)
    lines?.update(t.deltaMS)
  }
  ticker?.add(frame)
  const play = () => {
    const look = face === undefined ? expression : faceLook(face, set)
    const motion = look?.motion ?? null
    const effect = look?.effect ?? null
    if (playing !== `${motion}|${effect}`) {
      playing = `${motion}|${effect}`
      // Nothing (默认, neutral): the picture's own motion again, and no effect.
      avatar.setMotion?.(motion)
      avatar.setEffect?.(effect, PLACES[set])
    }
    // An expression's symbol and background; a face's are the scene's to
    // draw beside the model.
    const layers = face === undefined ? expression : undefined
    showSymbol(layers?.symbol ?? null)
    background = layers?.background
  }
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
      expression = state
      play()
    },
    // As without an inner layer: it stands and walks only as a whole.
    poses: ['stand', 'walk'],
    views: ['front'],
    faces: FACE_NAMES,
    setPose(pose: Pose) {
      if (pose.face === face) return
      face = pose.face
      play()
    },
    get background() {
      return background
    },
    get picture() {
      return picture()
    },
    setReducedMotion(value) {
      reduced = value
      if (symbol) symbol.still = value
      if (lines) lines.still = value
      avatar.setReducedMotion?.(value)
    },
    destroy() {
      ticker?.remove(frame)
      avatar.destroy()
    },
  }
}
