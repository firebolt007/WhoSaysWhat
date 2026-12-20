import type { CharacterId, Collection, ReaderData } from '../types'
import type { Appearance } from './types'
import type { AvatarLibrary, AvatarModel } from './library'

type ModelCatalog = Pick<AvatarLibrary, 'get' | 'defaultFor'>

export interface LineAppearance {
  modelId?: string
  stateByModel: Record<string, string | null>
  motionByModel?: Record<string, string | null>
}
// Model settings per line and speaker. Collections have no default model of
// their own: the character's default applies (doc/READER_DATA_V2.md).
export interface CollectionAvatars {
  lines: Record<string, Record<CharacterId, LineAppearance>>
}
export interface ResolvedAppearance {
  characterId: CharacterId
  lineUuid: string
  model: AvatarModel | undefined
  stateId: string | null
  motionId: string | null
  source: 'line' | 'previous' | 'character' | 'initial'
  missingModel: boolean
}
export function avatarPreferences(collection: Collection): CollectionAvatars {
  return (collection.avatars ??= { lines: {} })
}
export function lineAppearance(
  collection: Collection,
  uuid: string,
  characterId: CharacterId,
): LineAppearance {
  const prefs = avatarPreferences(collection)
  const line = (prefs.lines[uuid] ??= {})
  return (line[characterId] ??= { stateByModel: {} })
}
/**
 * Resolve once per character/order, rather than rescanning the script for
 * every row. The first match wins: this line's model, the last one chosen
 * earlier in the collection, the character's default, then none (the
 * initial; the chibi from step 7).
 */
export function resolveAppearances(
  collection: Collection,
  characterId: CharacterId,
  orderedIds: readonly string[],
  library: ModelCatalog,
): Map<string, ResolvedAppearance> {
  const result = new Map<string, ResolvedAppearance>()
  const prefs = collection.avatars
  const owned = (id: string | undefined) => {
    const model = library.get(id)
    return model?.characterId === characterId ? model : undefined
  }
  const characterModel = library.defaultFor(characterId)
  let previousModel: AvatarModel | undefined
  let previousAppearance: ResolvedAppearance | undefined
  for (const uuid of orderedIds) {
    const explicit = prefs?.lines[uuid]?.[characterId]
    const selected = owned(explicit?.modelId)
    const model = selected ?? previousModel ?? characterModel
    const source: ResolvedAppearance['source'] = selected
      ? 'line'
      : previousModel
        ? 'previous'
        : characterModel
          ? 'character'
          : 'initial'
    const sameModel = Boolean(
      model && model.id === previousAppearance?.model?.id,
    )
    const savedState = model ? explicit?.stateByModel[model.id] : undefined
    const savedMotion = model ? explicit?.motionByModel?.[model.id] : undefined
    // Missing means inherit; null explicitly restores the model's default.
    const stateId =
      savedState === undefined && sameModel
        ? previousAppearance?.stateId
        : savedState
    const motionId =
      savedMotion === undefined && sameModel
        ? previousAppearance?.motionId
        : savedMotion
    const appearance: ResolvedAppearance = {
      characterId,
      lineUuid: uuid,
      model,
      stateId: model?.states.some((state) => state.id === stateId)
        ? stateId!
        : null,
      motionId: model?.motions.some((motion) => motion.id === motionId)
        ? motionId!
        : null,
      source,
      missingModel: Boolean(explicit?.modelId && !selected),
    }
    result.set(uuid, appearance)
    previousAppearance = appearance
    if (selected) previousModel = selected
  }
  return result
}
export function resolveAppearance(
  collection: Collection,
  lineUuid: string,
  characterId: CharacterId,
  orderedIds: readonly string[],
  library: ModelCatalog,
): ResolvedAppearance {
  return resolveAppearances(
    collection,
    characterId,
    orderedIds.includes(lineUuid) ? orderedIds : [...orderedIds, lineUuid],
    library,
  ).get(lineUuid)!
}
export function selectLineModel(
  collection: Collection,
  uuid: string,
  characterId: CharacterId,
  modelId: string | null,
): void {
  const line = lineAppearance(collection, uuid, characterId)
  if (modelId === null) delete line.modelId
  else line.modelId = modelId
}
export function selectLineState(
  collection: Collection,
  uuid: string,
  characterId: CharacterId,
  modelId: string,
  stateId: string | null,
): void {
  const line = lineAppearance(collection, uuid, characterId)
  line.stateByModel[modelId] = stateId
}
export function selectLineMotion(
  collection: Collection,
  uuid: string,
  characterId: CharacterId,
  modelId: string,
  motionId: string | null,
): void {
  const line = lineAppearance(collection, uuid, characterId)
  line.motionByModel ??= {}
  line.motionByModel[modelId] = motionId
}
/** A deleted model: drop line choices; a default on it falls back to the chibi. */
export function removeModelReferences(data: ReaderData, modelId: string): void {
  for (const override of data.builtinOverrides)
    if (override.defaultModelId === modelId) delete override.defaultModelId
  for (const character of data.userCharacters)
    if (character.defaultModelId === modelId) character.defaultModelId = 'chibi'
  for (const collection of data.collections) {
    if (!collection.avatars) continue
    for (const characters of Object.values(collection.avatars.lines))
      for (const line of Object.values(characters)) {
        if (line.modelId === modelId) delete line.modelId
        delete line.stateByModel[modelId]
        delete line.motionByModel?.[modelId]
      }
  }
}
