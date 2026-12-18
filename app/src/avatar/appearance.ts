import type { Collection, ReaderData } from '../types'
import type { Appearance } from './types'
import type { AvatarLibrary, AvatarModel } from './library'

type ModelCatalog = Pick<AvatarLibrary, 'get' | 'defaultFor'>

export interface LineAppearance {
  modelId?: string
  stateByModel: Record<string, string | null>
  motionByModel?: Record<string, string | null>
}
export interface CollectionAvatars {
  defaults: Record<string, string>
  lines: Record<string, Record<string, LineAppearance>>
}
export interface ResolvedAppearance {
  characterId: string
  lineUuid: string
  model: AvatarModel | undefined
  stateId: string | null
  motionId: string | null
  source: 'line' | 'previous' | 'collection' | 'site' | 'initial'
  missingModel: boolean
}
export function avatarPreferences(collection: Collection): CollectionAvatars {
  return (collection.avatars ??= { defaults: {}, lines: {} })
}
export function lineAppearance(
  collection: Collection,
  uuid: string,
  characterId: string,
): LineAppearance {
  const prefs = avatarPreferences(collection)
  const line = (prefs.lines[uuid] ??= {})
  return (line[characterId] ??= { stateByModel: {} })
}
export function collectionDefault(
  collection: Collection,
  characterId: string,
  library: ModelCatalog,
): AvatarModel | undefined {
  const model = library.get(collection.avatars?.defaults[characterId])
  return model?.characterId === characterId
    ? model
    : library.defaultFor(characterId)
}
/** Resolve once per character/order, rather than rescanning the script for every row. */
export function resolveAppearances(
  collection: Collection,
  characterId: string,
  orderedIds: readonly string[],
  library: ModelCatalog,
): Map<string, ResolvedAppearance> {
  const result = new Map<string, ResolvedAppearance>()
  const prefs = collection.avatars
  const owned = (id: string | undefined) => {
    const model = library.get(id)
    return model?.characterId === characterId ? model : undefined
  }
  const collectionModel = owned(prefs?.defaults[characterId])
  const siteModel = library.defaultFor(characterId)
  let previousModel: AvatarModel | undefined
  let previousAppearance: ResolvedAppearance | undefined
  for (const uuid of orderedIds) {
    const explicit = prefs?.lines[uuid]?.[characterId]
    const selected = owned(explicit?.modelId)
    const model = selected ?? previousModel ?? collectionModel ?? siteModel
    const source: ResolvedAppearance['source'] = selected
      ? 'line'
      : previousModel
        ? 'previous'
        : collectionModel
          ? 'collection'
          : siteModel
            ? 'site'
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
      missingModel:
        Boolean(explicit?.modelId && !selected) ||
        Boolean(prefs?.defaults[characterId] && !collectionModel),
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
  characterId: string,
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
  characterId: string,
  modelId: string | null,
): void {
  const line = lineAppearance(collection, uuid, characterId)
  if (modelId === null) delete line.modelId
  else line.modelId = modelId
}
export function selectLineState(
  collection: Collection,
  uuid: string,
  characterId: string,
  modelId: string,
  stateId: string | null,
): void {
  const line = lineAppearance(collection, uuid, characterId)
  line.stateByModel[modelId] = stateId
}
export function selectLineMotion(
  collection: Collection,
  uuid: string,
  characterId: string,
  modelId: string,
  motionId: string | null,
): void {
  const line = lineAppearance(collection, uuid, characterId)
  line.motionByModel ??= {}
  line.motionByModel[modelId] = motionId
}
export function removeModelReferences(data: ReaderData, modelId: string): void {
  for (const collection of data.collections) {
    if (!collection.avatars) continue
    for (const [characterId, id] of Object.entries(collection.avatars.defaults))
      if (id === modelId) delete collection.avatars.defaults[characterId]
    for (const characters of Object.values(collection.avatars.lines))
      for (const line of Object.values(characters)) {
        if (line.modelId === modelId) delete line.modelId
        delete line.stateByModel[modelId]
        delete line.motionByModel?.[modelId]
      }
  }
}
/** Preserve the old preview store. Never assign its demo A/B models to real people. */
export function migrateAppearances(
  data: ReaderData,
  legacy: Appearance[],
  characterIds: readonly string[],
): void {
  if (data.avatarMigration === 1) return
  for (const appearance of legacy) {
    const collection = data.collections.find(
      (item) => item.id === appearance.collectorId,
    )
    if (!collection || !characterIds.includes(appearance.characterId)) continue
    const line = lineAppearance(
      collection,
      appearance.lineUuid,
      appearance.characterId,
    )
    line.modelId ??= appearance.selectedModelId ?? undefined
    line.stateByModel = { ...appearance.emotionByModel, ...line.stateByModel }
  }
  data.avatarMigration = 1
}
