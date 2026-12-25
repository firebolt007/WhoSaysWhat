import { ModelImporter } from 'untitled-pixi-live2d-engine/import'
import { avatarFormats } from './formats'
import { AvatarScene } from './scene'
import { AvatarRepository } from './repository'
import { appearanceKey } from './types'
import type {
  Appearance,
  AvatarContext,
  AvatarLine,
  AvatarService,
  AvatarSnapshot,
  AvatarState,
  ImportOptions,
  ModelInfo,
} from './types'

/** Website policy only; engine models know nothing about characters or collectors. */
export class AvatarController implements AvatarService {
  private context: AvatarContext | null = null
  private models = new Map<string, ModelInfo>()
  private appearances = new Map<string, Appearance>()
  private targets = new Map<string, string>()
  private revisions = new Map<string, number>()
  private statuses = new Map<string, Pick<AvatarState, 'status' | 'error'>>()
  private jobs = new Map<string, Promise<void>>()
  private listeners = new Set<(snapshot: AvatarSnapshot) => void>()
  private importer = new ModelImporter({
    runtimeBase: new URL('./avatar-runtime/', document.baseURI),
  })
  private queue: Promise<unknown> = Promise.resolve()
  private disposed = false
  private constructor(
    private scene: AvatarScene,
    private repository: AvatarRepository,
  ) {}

  static async create(host: HTMLElement): Promise<AvatarController> {
    const repository = await AvatarRepository.open()
    try {
      const data = await repository.read()
      const controller = new AvatarController(
        await AvatarScene.create(host),
        repository,
      )
      data.models.forEach((model) => controller.models.set(model.id, model))
      data.appearances.forEach((state) =>
        controller.appearances.set(state.key, state),
      )
      return controller
    } catch (error) {
      repository.close()
      throw error
    }
  }
  private command<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.queue.then(() => {
      if (this.disposed) throw new Error('Avatar service has been disposed')
      return operation()
    })
    this.queue = result.catch(() => {})
    return result
  }
  private lines(): readonly AvatarLine[] {
    return this.context
      ? (this.context.visibleLines ?? [this.context.line])
      : []
  }
  private state(line: AvatarLine): Appearance {
    if (!this.context) throw new Error('Choose a collector and line first')
    const key = appearanceKey(this.context.collectorId, line)
    return (
      this.appearances.get(key) ?? {
        key,
        collectorId: this.context.collectorId,
        lineUuid: line.uuid,
        characterId: line.characterId,
        selectedModelId: null,
        emotionByModel: {},
      }
    )
  }
  private active(): Appearance {
    if (!this.context) throw new Error('Choose a collector and line first')
    return structuredClone(this.state(this.context.line))
  }
  async setContext(context: AvatarContext | null): Promise<void> {
    const next = structuredClone(context)
    if (next) {
      const lines = next.visibleLines ?? [next.line]
      if (
        lines.length > 2 ||
        new Set(lines.map((line) => line.characterId)).size !== lines.length
      )
        throw new Error('Display at most two different characters')
      if (
        !lines.some(
          (line) =>
            line.uuid === next.line.uuid &&
            line.characterId === next.line.characterId,
        )
      )
        throw new Error('Active line must belong to a displayed character')
      if (new Set(lines.map((line) => line.uuid)).size !== lines.length)
        throw new Error('One line cannot belong to two characters')
    }
    await this.command(async () => {
      this.context = next
      this.sync()
    })
    await Promise.all([...this.jobs.values()])
  }
  async importModel(
    characterId: string,
    file: File,
    options: ImportOptions = {},
  ): Promise<ModelInfo> {
    if (this.disposed) throw new Error('Avatar service has been disposed')
    const data = await this.importer.importModel(file, options)
    const model: ModelInfo = {
      id: crypto.randomUUID(),
      characterId,
      name: file.name.replace(
        /\.(zip|rar|model3?\.json|json|pngremix|save|png|jpe?g|webp|gif)$/i,
        '',
      ),
      kind: data.kind,
      // What the format offers: an image's are its owner's states, which a
      // demo character gets from the usercustomed set (image/states.ts).
      emotions: (await avatarFormats.choices(data)).expressions,
      warnings: data.warnings,
    }
    await this.command(async () => {
      const existing = new Set(
        [...this.models.values()]
          .filter((item) => item.characterId === characterId)
          .map((item) => item.name),
      )
      const baseName = model.name
      let suffix = 2
      while (existing.has(model.name)) model.name = `${baseName} (${suffix++})`
      await this.repository.add(model, data)
      this.models.set(model.id, model)
      this.emit()
    })
    return structuredClone(model)
  }
  setMouseTracking(enabled: boolean): void {
    this.scene.setMouseTracking(enabled)
    this.emit()
  }
  getModels(): ModelInfo[] {
    const id = this.context?.line.characterId
    return structuredClone(
      [...this.models.values()].filter((model) => model.characterId === id),
    )
  }
  async selectModel(modelId: string | null): Promise<void> {
    const captured = this.active()
    await this.command(async () => {
      if (
        modelId &&
        this.models.get(modelId)?.characterId !== captured.characterId
      )
        throw new Error('Model belongs to another character')
      const state = {
        ...(this.appearances.get(captured.key) ?? captured),
        selectedModelId: modelId,
      }
      await this.repository.save(state)
      this.appearances.set(state.key, state)
      // Selecting a failed model again retries loading it.
      if (this.statuses.get(state.characterId)?.status === 'error')
        this.targets.delete(state.characterId)
      this.sync()
    })
    await this.jobs.get(captured.characterId)
    const status = this.statuses.get(captured.characterId)
    if (status?.status === 'error') throw new Error(status.error!)
  }
  async setEmotion(emotionId: string | null): Promise<void> {
    const captured = this.active()
    await this.command(async () => {
      const current = this.appearances.get(captured.key) ?? captured
      const model = current.selectedModelId
        ? this.models.get(current.selectedModelId)
        : undefined
      if (!model) throw new Error('This selection has no emotion control')
      if (
        emotionId !== null &&
        !model.emotions.some((option) => option.id === emotionId)
      )
        throw new Error('Expression is unavailable on this model')
      const state = {
        ...current,
        emotionByModel: { ...current.emotionByModel },
      }
      if (emotionId === null) delete state.emotionByModel[model.id]
      else state.emotionByModel[model.id] = emotionId
      await this.repository.save(state)
      this.appearances.set(state.key, state)
      this.sync()
    })
    await this.jobs.get(captured.characterId)
  }
  async deleteModel(modelId: string): Promise<void> {
    await this.command(async () => {
      if (!this.models.has(modelId)) throw new Error('Model does not exist')
      const updates: Appearance[] = []
      for (const original of this.appearances.values()) {
        if (
          original.selectedModelId !== modelId &&
          !Object.hasOwn(original.emotionByModel, modelId)
        )
          continue
        const state = structuredClone(original)
        if (state.selectedModelId === modelId) state.selectedModelId = null
        delete state.emotionByModel[modelId]
        updates.push(state)
      }
      await this.repository.deleteModel(modelId, updates)
      this.models.delete(modelId)
      updates.forEach((state) => this.appearances.set(state.key, state))
      this.sync()
    })
  }
  private sync(): void {
    if (this.disposed) return
    const lines = this.lines(),
      ids = lines.map((line) => line.characterId)
    this.scene.layout(ids)
    for (const id of this.revisions.keys()) {
      if (!ids.includes(id)) {
        this.revisions.set(id, (this.revisions.get(id) ?? 0) + 1)
        this.scene.removeAvatar(id)
        this.targets.delete(id)
        this.statuses.delete(id)
        this.jobs.delete(id)
      }
    }
    for (const line of lines) {
      const state = this.state(line),
        id = line.characterId,
        modelId = state.selectedModelId
      if (!modelId) {
        this.revisions.set(id, (this.revisions.get(id) ?? 0) + 1)
        this.scene.removeAvatar(id)
        this.targets.delete(id)
        this.jobs.delete(id)
        this.statuses.set(id, { status: 'empty', error: null })
        continue
      }
      if (this.targets.get(id) === modelId) {
        // If still loading, its completion reads the latest expression.
        if (this.statuses.get(id)?.status === 'ready') {
          const emotion = state.emotionByModel[modelId] ?? null
          const job = this.scene
            .setState(id, emotion)
            .catch((error) => this.failed(id, error))
          this.jobs.set(id, job)
        }
        continue
      }
      this.targets.set(id, modelId)
      const revision = (this.revisions.get(id) ?? 0) + 1
      this.revisions.set(id, revision)
      this.statuses.set(id, { status: 'loading', error: null })
      const job = (async () => {
        const data = await this.repository.package(modelId)
        if (this.disposed || this.revisions.get(id) !== revision) return
        await this.scene.setModel(id, data)
        if (this.disposed || this.revisions.get(id) !== revision) return
        const current = this.lines().find((item) => item.characterId === id)
        if (!current) return
        const appearance = this.state(current)
        await this.scene.setState(
          id,
          appearance.emotionByModel[modelId] ?? null,
        )
        this.statuses.set(id, { status: 'ready', error: null })
        this.emit()
      })().catch((error) => {
        if (!this.disposed && this.revisions.get(id) === revision)
          this.failed(id, error)
      })
      this.jobs.set(id, job)
    }
    this.emit()
  }
  private failed(id: string, error: unknown): void {
    this.statuses.set(id, {
      status: 'error',
      error: error instanceof Error ? error.message : String(error),
    })
    this.emit()
  }
  getSnapshot(): AvatarSnapshot {
    return structuredClone({
      mouseTracking: this.scene.mouseTracking,
      context: this.context,
      models: [...this.models.values()],
      avatars: this.lines().map((line) => {
        const state = this.state(line)
        return {
          ...line,
          saved: this.appearances.has(state.key),
          supportsMouseTracking: this.scene.supportsMouseTracking(
            line.characterId,
          ),
          modelId: state.selectedModelId,
          emotionId: state.selectedModelId
            ? (state.emotionByModel[state.selectedModelId] ?? null)
            : null,
          ...(this.statuses.get(line.characterId) ?? {
            status: 'empty' as const,
            error: null,
          }),
        }
      }),
    })
  }
  subscribe(listener: (state: AvatarSnapshot) => void): () => void {
    this.listeners.add(listener)
    listener(this.getSnapshot())
    return () => {
      this.listeners.delete(listener)
    }
  }
  private emit(): void {
    if (!this.disposed)
      this.listeners.forEach((listener) => listener(this.getSnapshot()))
  }
  dispose(): void {
    this.disposed = true
    this.listeners.clear()
    this.importer.dispose()
    this.scene.dispose()
    void this.queue.finally(() => this.repository.close())
  }
}
