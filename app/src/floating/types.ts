import type { Character } from '../types'

export interface AvatarSelection {
  modelId: string | null
  stateId: string | null
  motionId: string | null
}
export type FloatingCharacter = Pick<Character, 'id' | 'name' | 'color'>
/** Transient presentation state. Never stored in line preferences or model packages. */
export type FloatingAvatarState =
  | { status: 'closed' }
  | {
      status: 'opening' | 'open'
      characterId: string
      appearance: AvatarSelection
    }
  | { status: 'error'; message: string }

export interface DocumentPiP {
  requestWindow(options: {
    width: number
    height: number
    disallowReturnToOpener: boolean
  }): Promise<Window>
}
