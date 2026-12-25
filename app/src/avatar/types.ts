import type { BottomEdge, Framing } from './framing'
import type {
  ImportOptions,
  ModelKind,
  ModelPackage as EnginePackage,
  EmotionOption,
} from 'untitled-pixi-live2d-engine/import'
export type { ImportOptions, ModelKind, EmotionOption }
/**
 * A model's package. The library also writes the model's owner into it when
 * it hands a package on (never stored), since an image offers its owner's
 * states (image/adapter.ts).
 */
export type ModelPackage = EnginePackage & { characterId?: string }
export interface AvatarLine {
  uuid: string
  characterId: string
}
export interface AvatarContext {
  collectorId: string
  line: AvatarLine
  /** Each visible avatar is bound to its own line. Defaults to the active line only. */
  visibleLines?: readonly AvatarLine[]
}
export interface ModelInfo {
  id: string
  characterId: string
  name: string
  kind: ModelKind
  emotions: EmotionOption[]
  motions?: EmotionOption[]
  warnings: string[]
  stateEmojis?: Record<string, string>
  thumbnail?: Blob
  // Whole body or cut off at the bottom (framing.ts); drawn with the
  // thumbnail. Missing: not drawn yet.
  framing?: Framing
  // Image only. Missing until measured, null for a fully transparent frame.
  bottomEdge?: BottomEdge | null
}
export interface Appearance {
  key: string
  collectorId: string
  lineUuid: string
  characterId: string
  selectedModelId: string | null
  emotionByModel: Record<string, string>
}
export interface AvatarState extends AvatarLine {
  saved: boolean
  supportsMouseTracking: boolean
  modelId: string | null
  emotionId: string | null
  status: 'empty' | 'loading' | 'ready' | 'error'
  error: string | null
}
export interface AvatarSnapshot {
  mouseTracking: boolean
  context: AvatarContext | null
  models: readonly ModelInfo[]
  avatars: readonly AvatarState[]
}
export interface AvatarService {
  setContext(context: AvatarContext | null): Promise<void>
  importModel(
    characterId: string,
    file: File,
    options?: ImportOptions,
  ): Promise<ModelInfo>
  setMouseTracking(enabled: boolean): void
  getModels(): ModelInfo[]
  selectModel(modelId: string | null): Promise<void>
  setEmotion(emotionId: string | null): Promise<void>
  deleteModel(modelId: string): Promise<void>
  getSnapshot(): AvatarSnapshot
  subscribe(listener: (state: AvatarSnapshot) => void): () => void
  dispose(): void
}
export const appearanceKey = (collectorId: string, line: AvatarLine): string =>
  JSON.stringify([collectorId, line.uuid, line.characterId])
