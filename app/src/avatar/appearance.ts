import type { CharacterId, Collection, ReaderData } from '../types'
import type { Appearance } from './types'
import type { AvatarLibrary, AvatarModel } from './library'
import { storedModelId } from '../chibi/id'

type ModelCatalog = Pick<AvatarLibrary, 'get' | 'defaultFor'>

export interface LineAppearance {
  modelId?: string
  stateByModel: Record<string, string | null>
  motionByModel?: Record<string, string | null>
}
// Model settings per line and speaker. Collections have no default model of
// their own: the character's default applies (doc/READER_DATA_V2.md).
// Saved model IDs spell every chibi "chibi" (chibi/id.ts): reading passes the
// owner to the library, writing stores `storedModelId`.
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
 * earlier in the collection, the character's default (the chibi when that is
 * gone), then none for a character the library does not know (the initial).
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
    const model = library.get(id, characterId)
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
    const key = model && storedModelId(model.id)
    const savedState = key ? explicit?.stateByModel[key] : undefined
    const savedMotion = key ? explicit?.motionByModel?.[key] : undefined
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
  else line.modelId = storedModelId(modelId)
}
export function selectLineState(
  collection: Collection,
  uuid: string,
  characterId: CharacterId,
  modelId: string,
  stateId: string | null,
): void {
  const line = lineAppearance(collection, uuid, characterId)
  line.stateByModel[storedModelId(modelId)] = stateId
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
  line.motionByModel[storedModelId(modelId)] = motionId
}
/**
 * A deleted model: drop line choices and its backstage check; a default on it
 * falls back to the chibi.
 */
export function removeModelReferences(data: ReaderData, modelId: string): void {
  for (const owner of [...data.builtinOverrides, ...data.userCharacters]) {
    if (!owner.noBaseModelIds) continue
    owner.noBaseModelIds = owner.noBaseModelIds.filter((id) => id !== modelId)
    if (!owner.noBaseModelIds.length) delete owner.noBaseModelIds
  }
  for (const override of data.builtinOverrides) {
    if (override.defaultModelId === modelId) delete override.defaultModelId
    override.backstageModelIds = override.backstageModelIds?.filter(
      (id) => id !== modelId,
    )
    // Only the chibi checked is a built-in's default: nothing to keep.
    const left = override.backstageModelIds
    if (!left || (left.length === 1 && left[0] === 'chibi'))
      delete override.backstageModelIds
  }
  data.builtinOverrides = data.builtinOverrides.filter(
    (o) =>
      o.color !== undefined ||
      o.defaultModelId !== undefined ||
      o.backstageModelIds !== undefined ||
      o.noBaseModelIds !== undefined,
  )
  for (const character of data.userCharacters) {
    if (character.defaultModelId === modelId) character.defaultModelId = 'chibi'
    character.backstageModelIds = character.backstageModelIds?.filter(
      (id) => id !== modelId,
    )
    if (!character.backstageModelIds) delete character.backstageModelIds
  }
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
