import { ModelImporter } from 'untitled-pixi-live2d-engine/import'
import type { ImportOptions, ModelKind, ModelPackage } from './types'
import type { Appearance, ModelInfo } from './types'
import { AvatarRepository } from './repository'

export interface ModelState {
  id: string
  label: string
  emoji: string
}
export interface AvatarModel {
  id: string
  characterId: string
  name: string
  kind: ModelKind
  states: ModelState[]
  source: 'site' | 'local'
  thumbnail?: string
  warnings: string[]
}
export interface SiteAvatar {
  id: string
  characterId: string
  name: string
  kind: ModelKind
  file: string
  thumbnail?: string
  default?: boolean
  states?: ModelState[]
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

async function imageThumbnail(data: ModelPackage): Promise<Blob | undefined> {
  if (data.kind !== 'image') return undefined
  const blob = data.files.find((file) => file.path === data.entry)?.blob
  if (!blob) throw new Error('图片文件缺失')
  const image = await createImageBitmap(blob)
  try {
    const scale = Math.min(1, 128 / Math.max(image.width, image.height))
    const canvas = new OffscreenCanvas(
      Math.max(1, Math.round(image.width * scale)),
      Math.max(1, Math.round(image.height * scale)),
    )
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return await canvas.convertToBlob({ type: 'image/png' })
  } finally {
    image.close()
  }
}

/** Model files and catalog only. Collection policy belongs to appearance.ts. */
export class AvatarLibrary {
  private local = new Map<string, ModelInfo>()
  private site = new Map<string, SiteAvatar>()
  private urls = new Map<string, string>()
  private packages = new Map<string, Promise<ModelPackage>>()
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
          !['image', 'live2d', 'pngtuber'].includes(model.kind)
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
  list(characterId?: string): AvatarModel[] {
    const site: AvatarModel[] = [...this.site.values()].map((model) => ({
      ...model,
      source: 'site',
      states: model.kind === 'image' ? [] : (model.states ?? []),
      warnings: [],
      thumbnail: model.thumbnail
        ? new URL(model.thumbnail, this.base).href
        : model.kind === 'image'
          ? new URL(model.file, this.base).href
          : undefined,
    }))
    const local: AvatarModel[] = [...this.local.values()].map((model) => {
      if (model.thumbnail && !this.urls.has(model.id))
        this.urls.set(model.id, URL.createObjectURL(model.thumbnail))
      return {
        id: model.id,
        characterId: model.characterId,
        name: model.name,
        kind: model.kind,
        source: 'local',
        warnings: model.warnings,
        thumbnail: this.urls.get(model.id),
        states:
          model.kind === 'image'
            ? []
            : model.emotions.map((state) => ({
                ...state,
                emoji:
                  model.stateEmojis?.[state.id] ??
                  stateEmoji(model.id, state.id),
              })),
      }
    })
    return [...site, ...local].filter(
      (model) => !characterId || model.characterId === characterId,
    )
  }
  get(id: string | undefined | null): AvatarModel | undefined {
    return id ? this.list().find((model) => model.id === id) : undefined
  }
  defaultFor(characterId: string): AvatarModel | undefined {
    const site = [...this.site.values()].find(
      (model) =>
        model.characterId === characterId &&
        model.default &&
        model.kind === 'image',
    )
    return site ? this.get(site.id) : undefined
  }
  async import(
    characterId: string,
    file: File,
    options?: ImportOptions,
  ): Promise<AvatarModel> {
    const data = await this.importer.importModel(file, options)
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
      emotions: data.emotions,
      warnings: data.warnings,
      thumbnail: await imageThumbnail(data),
      stateEmojis: Object.fromEntries(
        data.emotions.map((state) => [state.id, stateEmoji(id, state.id)]),
      ),
    }
    await this.repository.add(model, data)
    this.local.set(id, model)
    this.emit('models')
    return this.get(id)!
  }
  package(id: string): Promise<ModelPackage> {
    const site = this.site.get(id)
    if (!site) return this.repository.package(id)
    let pending = this.packages.get(id)
    if (!pending) {
      pending = (async () => {
        const response = await fetch(new URL(site.file, this.base))
        if (!response.ok) throw new Error(`无法加载 ${site.name}`)
        const file = new File(
          [await response.blob()],
          site.file.split('/').pop()!,
        )
        const data = await this.importer.importModel(file)
        if (data.kind !== site.kind)
          throw new Error('网站目录声明的模型类型与文件不一致')
        const states = data.emotions.map((state) => ({
          ...state,
          emoji:
            site.states?.find((option) => option.id === state.id)?.emoji ??
            stateEmoji(id, state.id),
        }))
        if (JSON.stringify(states) !== JSON.stringify(site.states ?? [])) {
          site.states = states
          this.emit('states')
        }
        return data
      })().catch((error) => {
        this.packages.delete(id)
        throw error
      })
      this.packages.set(id, pending)
    }
    return pending
  }
  async saveThumbnail(id: string, blob: Blob): Promise<void> {
    const model = this.local.get(id)
    if (!model || model.thumbnail) return
    const updated = { ...model, thumbnail: blob }
    await this.repository.updateMetadata(updated)
    this.local.set(id, updated)
    this.emit('thumbnail')
  }
  async delete(id: string): Promise<void> {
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
    const url = this.urls.get(id)
    if (url) URL.revokeObjectURL(url)
    this.urls.delete(id)
    this.emit('models')
  }
  async legacyAppearances(): Promise<Appearance[]> {
    return (await this.repository.read()).appearances
  }
  dispose(): void {
    this.listeners.clear()
    this.urls.forEach((url) => URL.revokeObjectURL(url))
    this.urls.clear()
    this.packages.clear()
    this.importer.dispose()
    this.repository.close()
  }
}
