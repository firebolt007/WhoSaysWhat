import { imageFrameSize } from 'untitled-pixi-live2d-engine/image/config'
import { avatarFormats } from './formats'
import { ModelImporter } from 'untitled-pixi-live2d-engine/import'
import type { ImportOptions, ModelKind, ModelPackage } from './types'
import type { Appearance, ModelInfo } from './types'
import type { Character, CharacterId } from '../types'
import { AvatarRepository } from './repository'
import { CHIBI_KIND, chibiExpressions, chibiPackage } from '../chibi/adapter'
import { CHIBI, chibiId, chibiLook, chibiOwner, isChibiId, type ChibiDesign, type ChibiLook } from '../chibi/id'
import {
  measureBottomEdge,
  type BottomEdge,
  type Framing,
} from './framing'

/** What the library needs to know about a model owner. */
export type ModelOwner = Pick<
  Character,
  'id' | 'name' | 'color' | 'chibi' | 'defaultModelId'
>

export interface ModelState {
  id: string
  label: string
  emoji: string
}
// A model's owner is a typed ID: set only when importing a model and when
// reading the site catalog or the stored records. Lookups take any string.
export interface AvatarModel {
  id: string
  characterId: CharacterId
  name: string
  kind: ModelKind
  states: ModelState[]
  motions: ModelState[]
  // 'chibi': drawn by the site's code; every character has one (chibi/).
  source: 'site' | 'local' | 'chibi'
  thumbnail?: string
  /** Whole body or cut off at the bottom; missing until drawn. */
  framing?: Framing
  bottomEdge?: BottomEdge | null
  warnings: string[]
}
export interface SiteAvatar {
  id: string
  characterId: CharacterId
  name: string
  kind: ModelKind
  file: string
  thumbnail?: string
  states?: ModelState[]
  motions?: ModelState[]
}
const icons = [
  '🌟',
  '🌸',
  '🍀',
  '🌙',
  '🦋',
  '🍊',
  '🎈',
  '🌊',
  '🍓',
  '💎',
  '🌻',
  '🪐',
]
// A stable, arbitrary assignment, not a claim about a state's emotional meaning.
export function stateEmoji(modelId: string, stateId: string): string {
  let hash = 0
  for (const char of `${modelId}:${stateId}`)
    hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0
  return icons[hash % icons.length]!
}
/** An option's own icon, when its format gives one (an image's states do). */
function optionEmoji(option: object): string | undefined {
  return 'emoji' in option && typeof option.emoji === 'string'
    ? option.emoji
    : undefined
}

interface Picture {
  thumbnail: Blob
  framing: Framing
  bottomEdge?: BottomEdge | null
}

/** An edge with today's measurements: none at all (null) counts, a missing `half` does not. */
function edgeIsCurrent(edge: BottomEdge | null | undefined): edge is BottomEdge | null {
  return edge === null || (edge !== undefined && edge.half !== undefined)
}

/** Sample an image's first frame without Pixi, also for site images without a thumbnail record. */
async function sampleImage(data: ModelPackage) {
  const blob = data.files.find((file) => file.path === data.entry)?.blob
  if (!blob) throw new Error('图片文件缺失')
  const image = await createImageBitmap(blob)
  try {
    const { width, height } = imageFrameSize(
      image.width,
      image.height,
      data.imageAnimation,
    )
    const scale = Math.min(1, 128 / Math.max(width, height))
    const canvas = new OffscreenCanvas(
      Math.max(1, Math.round(width * scale)),
      Math.max(1, Math.round(height * scale)),
    )
    const context = canvas.getContext('2d')!
    context.drawImage(
      image,
      0,
      0,
      width,
      height,
      0,
      0,
      canvas.width,
      canvas.height,
    )
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height)
    return { canvas, bottomEdge: measureBottomEdge(pixels) }
  } finally {
    image.close()
  }
}
/**
 * A model's thumbnail and framing, drawn once: images from their file, other
 * models off screen in their default pose. Undefined when it cannot be drawn.
 */
async function picture(data: ModelPackage): Promise<Picture | undefined> {
  try {
    if (data.kind === 'image') {
      const { canvas, bottomEdge } = await sampleImage(data)
      return {
        thumbnail: await canvas.convertToBlob({ type: 'image/png' }),
        framing: 'full', // The base covers the cut, so every picture uses the floor.
        bottomEdge,
      }
    }
    const { drawModel } = await import('./picture')
    return await drawModel(data)
  } catch (error) {
    console.warn(`模型缩略图未能生成：${String(error)}`)
    return undefined
  }
}

/** Model files and catalog only. Collection policy belongs to appearance.ts. */
export class AvatarLibrary {
  private local = new Map<string, ModelInfo>()
  private site = new Map<string, SiteAvatar>()
  private urls = new Map<string, string>()
  private packages = new Map<string, Promise<ModelPackage>>()
  // Chibi pictures by chibi ID: a data URL, or null while drawing or failed.
  private pictures = new Map<string, string | null>()
  // Site models' framing, drawn when first asked for (they have no record).
  private siteFraming = new Map<string, Promise<Framing>>()
  private siteEdges = new Map<string, BottomEdge | null>()
  // Owners come from the character catalog: names, colours, chibis, defaults.
  private owners: (id: string) => ModelOwner | undefined = () => undefined
  private listeners = new Set<
    (change: 'models' | 'states' | 'thumbnail') => void
  >()
  subscribe(
    listener: (change: 'models' | 'states' | 'thumbnail') => void,
  ): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }
  private emit(change: 'models' | 'states' | 'thumbnail'): void {
    this.listeners.forEach((listener) => listener(change))
  }
  private importer: ModelImporter
  private constructor(
    private repository: AvatarRepository,
    private base: URL,
  ) {
    this.importer = new ModelImporter({
      runtimeBase: new URL('../avatar-runtime/', base),
    })
  }
  static async open(
    base = new URL('./avatars/', document.baseURI),
  ): Promise<AvatarLibrary> {
    const repository = await AvatarRepository.open()
    const library = new AvatarLibrary(repository, base)
    try {
      const stored = await repository.read()
      stored.models.forEach((model) => library.local.set(model.id, model))
      const response = await fetch(new URL('catalog.json', base))
      if (!response.ok) throw new Error('无法读取网站头像目录')
      const catalog = (await response.json()) as { models: SiteAvatar[] }
      if (!Array.isArray(catalog.models))
        throw new Error('网站头像目录格式无效')
      for (const model of catalog.models) {
        if (
          !model.id.startsWith('site:') ||
          library.site.has(model.id) ||
          !model.characterId ||
          !model.file ||
          !avatarFormats.has(model.kind)
        )
          throw new Error('网站头像目录包含无效模型')
        library.site.set(model.id, model)
      }
      return library
    } catch (error) {
      library.dispose()
      throw error
    }
  }
  /** Resolve the current roster at draw time, including after an import. */
  useCharacters(
    lookup: (id: string) => ModelOwner | undefined,
    membersOf?: (id: string) => readonly CharacterId[] | undefined,
  ): void {
    this.owners = lookup
    this.membersOf = membersOf
  }

  private membersOf?: (id: string) => readonly CharacterId[] | undefined

  private designOf(id: string): ChibiDesign | undefined {
    const ids = this.membersOf?.(id)
    if (!ids) {
      const owner = this.owners(id)
      return owner && chibiLook(owner)
    }
    if (ids.length < 2 || ids.length > 3) return undefined
    const members: ChibiLook[] = []
    for (const member of ids) {
      const character = this.owners(member)
      if (!character) return undefined
      members.push(chibiLook(character))
    }
    return { members }
  }

  /** A change to any member's look gives the stack a new picture ID. */
  private chibi(ownerId: string): AvatarModel | undefined {
    const look = this.designOf(ownerId)
    if (!look) return undefined
    const id = chibiId(ownerId, look)
    if (!this.pictures.has(id)) {
      this.pictures.set(id, null)
      void import('../chibi/thumbnail')
        .then(({ chibiPicture }) => chibiPicture(look))
        .then((url) => {
          this.pictures.set(id, url)
          this.emit('thumbnail')
        })
        .catch(() => {})
    }
    return {
      id,
      characterId: ownerId as CharacterId,
      name: 'members' in look ? '趴趴叠叠乐' : 'Q版',
      kind: CHIBI_KIND,
      framing: 'full',
      // The faces it draws, as its adapter lists them (chibi/adapter.ts).
      states: chibiExpressions(look),
      motions: [],
      source: 'chibi',
      thumbnail: this.pictures.get(id) ?? undefined,
      warnings: [],
    }
  }
  /**
   * A character's models, its chibi last (pickers page three at a time; the
   * models to switch between come first); without one, every stored model.
   */
  list(characterId?: string): AvatarModel[] {
    const chibi = characterId ? this.chibi(characterId) : undefined
    const site: AvatarModel[] = [...this.site.values()].map((model) => ({
      ...model,
      source: 'site',
      ...(model.kind === 'image' && { framing: 'full' as const }),
      states: model.states ?? [],
      // Each format's own choices (avatar/formats.ts): an image has none.
      motions: (model.motions ?? []).map((motion) => ({
        ...motion,
        emoji: motion.emoji ?? stateEmoji(model.id, `motion:${motion.id}`),
      })),
      warnings: [],
      thumbnail: model.thumbnail
        ? new URL(model.thumbnail, this.base).href
        : model.kind === 'image'
          ? new URL(model.file, this.base).href
          : this.urls.get(model.id),
    }))
    const local: AvatarModel[] = [...this.local.values()].map((model) => {
      if (model.thumbnail && !this.urls.has(model.id))
        this.urls.set(model.id, URL.createObjectURL(model.thumbnail))
      return {
        id: model.id,
        characterId: model.characterId as CharacterId, // a stored record
        name: model.name,
        kind: model.kind,
        source: 'local',
        framing: model.kind === 'image' ? 'full' : model.framing,
        bottomEdge: model.bottomEdge,
        warnings: model.warnings,
        thumbnail: this.urls.get(model.id),
        states: model.emotions.map((state) => ({
          ...state,
          emoji:
            optionEmoji(state) ??
            model.stateEmojis?.[state.id] ??
            stateEmoji(model.id, state.id),
        })),
        motions: (model.motions ?? []).map((motion) => ({
          ...motion,
          emoji: stateEmoji(model.id, `motion:${motion.id}`),
        })),
      }
    })
    return [
      ...[...site, ...local].filter(
        (model) => !characterId || model.characterId === characterId,
      ),
      ...(chibi ? [chibi] : []),
    ]
  }
  /**
   * A model by ID. Saved data's "chibi" needs its owner; an in-memory chibi
   * ID gives the owner's chibi as it looks now.
   */
  get(id: string | undefined | null, owner?: string): AvatarModel | undefined {
    if (!id) return undefined
    if (id === CHIBI) return owner ? this.chibi(owner) : undefined
    if (isChibiId(id)) {
      const from = chibiOwner(id)
      return from ? this.chibi(from) : undefined
    }
    return this.list().find((model) => model.id === id)
  }
  /** The character's default model; the chibi when the saved one is gone. */
  defaultFor(characterId: string): AvatarModel | undefined {
    const model = this.get(this.owners(characterId)?.defaultModelId, characterId)
    return model?.characterId === characterId ? model : this.chibi(characterId)
  }
  async import(
    characterId: CharacterId,
    file: File,
    options?: ImportOptions,
  ): Promise<AvatarModel> {
    const data = await avatarFormats.importModel(file, options ?? {}, () =>
      this.importer.importModel(file, options),
    )
    // Whose model it is (avatar/types.ts): an image offers its owner's states.
    const owned: ModelPackage = { ...data, characterId }
    const choices = await avatarFormats.choices(owned)
    const id = crypto.randomUUID()
    const baseName = file.name.replace(
      /\.(zip|rar|model3?\.json|json|pngremix|save|png|jpe?g|webp|gif)$/i,
      '',
    )
    const names = new Set(this.list(characterId).map((model) => model.name))
    let name = baseName,
      suffix = 2
    while (names.has(name)) name = `${baseName} (${suffix++})`
    const model: ModelInfo = {
      id,
      characterId,
      name,
      kind: data.kind,
      emotions: choices.expressions,
      motions: choices.motions,
      warnings: data.warnings,
      ...(await picture(data)),
      stateEmojis: Object.fromEntries(
        choices.expressions.map((state) => [
          state.id,
          optionEmoji(state) ?? stateEmoji(id, state.id),
        ]),
      ),
    }
    await this.repository.add(model, data)
    this.local.set(id, model)
    this.emit('models')
    return this.get(id)!
  }
  package(id: string): Promise<ModelPackage> {
    if (isChibiId(id)) {
      const look = this.designOf(chibiOwner(id) ?? '')
      return look
        ? Promise.resolve(chibiPackage(look))
        : Promise.reject(new Error('Q版的角色不存在'))
    }
    let pending = this.packages.get(id)
    if (!pending) {
      pending = (async () => {
        const site = this.site.get(id)
        let data: ModelPackage
        if (site) {
          const response = await fetch(new URL(site.file, this.base))
          if (!response.ok) throw new Error(`无法加载 ${site.name}`)
          const file = new File(
            [await response.blob()],
            site.file.split('/').pop()!,
          )
          data = await avatarFormats.importModel(file, {}, () =>
            this.importer.importModel(file),
          )
          if (data.kind !== site.kind)
            throw new Error('网站目录声明的模型类型与文件不一致')
        } else data = await this.repository.package(id)
        // Whose model it is, for every format that offers choices by owner
        // (an image offers its owner's states). Handed on, never stored.
        data = {
          ...data,
          characterId: site?.characterId ?? this.local.get(id)?.characterId,
        }
        const choices = await avatarFormats.choices(data)
        if (site) {
          const decorate = (
            options: typeof choices.expressions,
            previous: ModelState[] = [],
          ) =>
            options.map((option) => ({
              ...option,
              emoji:
                optionEmoji(option) ??
                previous.find((item) => item.id === option.id)?.emoji ??
                stateEmoji(id, option.id),
            }))
          const states = decorate(choices.expressions, site.states)
          const motions = decorate(choices.motions, site.motions)
          if (
            JSON.stringify([states, motions]) !==
            JSON.stringify([site.states ?? [], site.motions ?? []])
          ) {
            site.states = states
            site.motions = motions
            this.emit('states')
          }
        } else {
          const model = this.local.get(id)
          if (
            model &&
            JSON.stringify([model.emotions, model.motions]) !==
              JSON.stringify([choices.expressions, choices.motions])
          ) {
            const updated = {
              ...model,
              emotions: choices.expressions,
              motions: choices.motions,
            }
            await this.repository.updateMetadata(updated)
            if (this.local.has(id)) {
              this.local.set(id, updated)
              this.emit('states')
            }
          }
        }
        return data
      })()
        .catch((error) => {
          this.packages.delete(id)
          throw error
        })
        .finally(() => {
          // Share concurrent reads, without retaining every local model's files.
          if (!this.site.has(id)) this.packages.delete(id)
        })
      this.packages.set(id, pending)
    }
    return pending
  }
  /**
   * Draw the pictures stored models are missing (imported before models were
   * drawn at import, or whose drawing failed): one at a time, in the
   * background. Emits 'thumbnail' after each.
   */
  async fillPictures(): Promise<void> {
    for (const model of [...this.local.values()]) {
      const needsEdge = model.kind === 'image' && !edgeIsCurrent(model.bottomEdge)
      if (model.thumbnail && model.framing && !needsEdge) continue
      const drawn = await picture(await this.repository.package(model.id))
      const current = this.local.get(model.id)
      if (!drawn || !current) continue
      const updated = {
        ...current,
        ...drawn,
        thumbnail: current.thumbnail ?? drawn.thumbnail,
      }
      await this.repository.updateMetadata(updated)
      if (!this.local.has(model.id)) continue
      this.local.set(model.id, updated)
      this.emit('thumbnail')
    }
  }
  /**
   * Imported images already have an edge. Sample a site's picture once per
   * visit, and a stored one measured before half bodies were (`half`) until
   * `fillPictures` has updated its record.
   */
  async bottomEdgeOf(model: AvatarModel, data: ModelPackage): Promise<BottomEdge | null> {
    if (edgeIsCurrent(model.bottomEdge)) return model.bottomEdge
    const cached = this.siteEdges.get(model.id)
    if (cached !== undefined) return cached
    try {
      const { bottomEdge } = await sampleImage(data)
      this.siteEdges.set(model.id, bottomEdge)
      return bottomEdge
    } catch (error) {
      console.warn(`图片下缘未能测量：${String(error)}`)
      return null
    }
  }
  /**
   * A model's framing: the chibi is a whole body, a stored model has it on
   * its record, a site model is drawn the first time (kept for the visit).
   * A model that cannot be drawn counts as a whole body.
   */
  async framingOf(id: string): Promise<Framing> {
    const model = this.get(id)
    if (!model) return 'full'
    if (model.framing) return model.framing
    if (model.source !== 'site') return 'full'
    let pending = this.siteFraming.get(id)
    if (!pending) {
      pending = this.package(id).then(
        async (data) => {
          const drawn = await picture(data)
          // Reuse the framing shot unless the catalog supplied a picture or
          // the library was disposed while this model was loading.
          if (drawn && !model.thumbnail && this.siteFraming.has(id)) {
            this.urls.set(id, URL.createObjectURL(drawn.thumbnail))
            this.emit('thumbnail')
          }
          return drawn?.framing ?? 'full'
        },
        () => 'full' as const,
      )
      this.siteFraming.set(id, pending)
    }
    return pending
  }
  async delete(id: string): Promise<void> {
    if (isChibiId(id)) throw new Error('Q版不能删除')
    if (this.site.has(id)) throw new Error('网站提供的模型不能删除')
    if (!this.local.has(id)) throw new Error('模型不存在')
    // Also remove references used by the standalone legacy preview.
    const { appearances } = await this.repository.read()
    const updates = appearances
      .filter(
        (state) => state.selectedModelId === id || id in state.emotionByModel,
      )
      .map((state) => {
        const updated = structuredClone(state)
        if (updated.selectedModelId === id) updated.selectedModelId = null
        delete updated.emotionByModel[id]
        return updated
      })
    await this.repository.deleteModel(id, updates)
    this.local.delete(id)
    this.packages.delete(id)
    const url = this.urls.get(id)
    if (url) URL.revokeObjectURL(url)
    this.urls.delete(id)
    this.emit('models')
  }
  dispose(): void {
    this.listeners.clear()
    this.siteFraming.clear()
    this.urls.forEach((url) => URL.revokeObjectURL(url))
    this.urls.clear()
    this.packages.clear()
    this.pictures.clear()
    this.importer.dispose()
    this.repository.close()
  }
}
