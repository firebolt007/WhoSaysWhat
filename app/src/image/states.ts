import type {
  ImageAnimationPreset,
  ImageEffect,
  ImageEffectOptions,
} from 'untitled-pixi-live2d-engine/image'

// Psychological states: the expressions a picture offers (the engine's
// WhoSaysWhatDoc, "Psychological states for image avatars"). A state is a
// base motion and an optional effect, both played by the engine, plus a
// symbol and a background that the app draws (symbols.ts, backgrounds.ts). Every set is
// complete: it lists every state it has, in picker order, and nothing is
// looked up elsewhere. An id means the same state in every set. 默认 (no
// state) is the plain picture, so there is no "neutral".

/** A symbol beside the head or on the chest (漫符), drawn by the app. */
export type SymbolName =
  | 'exclaim'
  | 'shockLines'
  | 'vein'
  | 'question'
  | 'dots'
  | 'sigh'
  | 'heart'
  | 'scribble'
  | 'zzz'
  | 'glint'

/** A background behind the character (効果背景), drawn by the app. */
export type BackgroundName =
  | 'flowers'
  | 'focusLines'
  | 'lightning'
  | 'heat'
  | 'haze'
  | 'pale'
  | 'gloomLines'
  | 'coldLines'
  | 'bubbles'
  | 'grey'
  | 'sparkles'
  | 'aura'

export interface State {
  /** The picker's name for it. */
  label: string
  /** The picker's icon (proposed, to be reviewed). */
  icon: string
  /** The base motion: one of the engine's presets. */
  motion: ImageAnimationPreset
  /** Movement the engine adds on top of the motion. */
  effect?: ImageEffect
  symbol?: SymbolName
  background?: BackgroundName
}

/** Every state designed so far, in picker order. Sets pick from this list. */
export const STATES = {
  happy: {
    label: '开心',
    icon: '😊',
    motion: 'breath',
    effect: 'hop',
    background: 'flowers',
  },
  surprised: {
    label: '惊讶',
    icon: '😮',
    motion: 'elastic',
    symbol: 'exclaim',
    background: 'focusLines',
  },
  shocked: {
    label: '震惊',
    icon: '😱',
    motion: 'none',
    effect: 'jolt',
    symbol: 'shockLines',
    background: 'lightning',
  },
  angry: {
    label: '生气',
    icon: '😠',
    motion: 'explosion',
    symbol: 'vein',
    background: 'heat',
  },
  confused: {
    label: '疑惑',
    icon: '😕',
    motion: 'elastic',
    effect: 'swell',
    symbol: 'question',
    background: 'haze',
  },
  speechless: {
    label: '无言',
    icon: '😶',
    motion: 'none',
    symbol: 'dots',
    background: 'pale',
  },
  gloomy: {
    label: '消沉',
    icon: '😞',
    motion: 'none',
    effect: 'sink',
    symbol: 'sigh',
    background: 'gloomLines',
  },
  afraid: {
    label: '害怕',
    icon: '😨',
    motion: 'breath',
    effect: 'melt',
    background: 'coldLines',
  },
  touched: { label: '感动', icon: '🥹', motion: 'none', effect: 'jelly' },
  lovestruck: {
    label: '心动',
    icon: '😍',
    motion: 'breath',
    effect: 'heartbeat',
    symbol: 'heart',
    background: 'bubbles',
  },
  nagging: {
    label: '唠叨',
    icon: '💬',
    motion: 'breath',
    effect: 'nag',
    symbol: 'scribble',
  },
  bored: {
    label: '无聊',
    icon: '🥱',
    motion: 'none',
    effect: 'droop',
    symbol: 'zzz',
    background: 'grey',
  },
  smug: {
    label: '得意',
    icon: '😏',
    motion: 'breath',
    effect: 'puff',
    symbol: 'glint',
    background: 'sparkles',
  },
  serious: {
    label: '认真',
    icon: '🧐',
    motion: 'none',
    effect: 'push',
    background: 'aura',
  },
} satisfies Record<string, State>

export type StateId = keyof typeof STATES
export type SetName = 'usercustomed' | 'katsura' | 'takasugi'
type StateSet = Partial<Record<StateId, State>>

/** Each set lists every state it has, in picker order. */
export const SETS: Readonly<Record<SetName, StateSet>> = {
  // Every character except 桂 and 高杉. For now, all the designed states.
  usercustomed: {
    happy: STATES.happy,
    surprised: STATES.surprised,
    shocked: STATES.shocked,
    angry: STATES.angry,
    confused: STATES.confused,
    speechless: STATES.speechless,
    gloomy: STATES.gloomy,
    afraid: STATES.afraid,
    touched: STATES.touched,
    lovestruck: STATES.lovestruck,
    bored: STATES.bored,
  },


  katsura: {
    happy: STATES.happy,
    surprised: STATES.surprised,
    shocked: STATES.shocked,
    angry: STATES.angry,
    confused: STATES.confused,
    speechless: STATES.speechless,
    gloomy: STATES.gloomy,
    afraid: STATES.afraid,
    touched: STATES.touched,
    lovestruck: STATES.lovestruck,
    nagging: STATES.nagging,
    bored: STATES.bored,
    smug: STATES.smug,
    serious: STATES.serious,
  },


  takasugi: {
    happy: { ...STATES.happy, effect: 'ripple' },
    surprised: STATES.surprised,
    angry: STATES.angry,
    confused: STATES.confused,
    speechless: STATES.speechless,
    touched: { ...STATES.touched, motion: 'breath', effect: 'heartRipple' },
    serious: STATES.serious,
  },
}

/**
 * Where effects sit on a set's pictures, as shares of the picture. A set
 * missing here uses the engine's guesses (face 50% across and 30% down,
 * heart 40% across and 66% down).
 */
export const PLACES: Readonly<Partial<Record<SetName, ImageEffectOptions>>> = {
  takasugi: { heart: { x: 0.5, y: 0.55 } },
}

const SET_OF = new Map<string, SetName>([
  ['gintama:katsura', 'katsura'],
  ['gintama:takasugi', 'takasugi'],
])

/** The set a character's pictures use: 桂 katsura, 高杉 takasugi, everyone else usercustomed. */
export function setOf(characterId?: string): SetName {
  return (characterId && SET_OF.get(characterId)) || 'usercustomed'
}

/** A set's states, in picker order. */
export function statesIn(set: SetName): [StateId, State][] {
  return Object.entries(SETS[set]).filter(
    (entry): entry is [StateId, State] => entry[1] !== undefined,
  )
}

/** A set's state; undefined when the set does not have it (a saved id may be anything). */
export function stateIn(set: SetName, id: string): State | undefined {
  const states = SETS[set]
  return Object.hasOwn(states, id) ? states[id as StateId] : undefined
}
