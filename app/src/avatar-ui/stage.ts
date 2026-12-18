import type { AvatarLibrary } from '../avatar/library'
import type { ResolvedAppearance } from '../avatar/appearance'
import { AvatarScene } from '../avatar/scene'

export interface StageAvatar extends ResolvedAppearance {
  anchor: HTMLElement
  speaking: boolean
}
/** Persistent scene; reader DOM may be rebuilt without rebuilding its models. */
export class AvatarStage {
  readonly host: HTMLDivElement
  private scene?: AvatarScene
  private opening?: Promise<AvatarScene>
  private models = new Map<string, string>()
  private revisions = new Map<string, number>()
  private current: StageAvatar[] = []
  private thumbnails = new Map<string, Promise<void>>()
  private disposed = false
  private parent?: HTMLElement
  private pointerMove = (event: PointerEvent): void =>
    this.scene?.trackPointer(event)
  private pointerLeave = (): void => this.scene?.resetPointer()
  private observer: ResizeObserver
  constructor(
    private library: AvatarLibrary,
    document: Document,
    private onThumbnail: () => void,
  ) {
    this.host = document.createElement('div')
    this.host.className = 'avatar-canvas-layer'
    this.observer = new ResizeObserver(() => this.layout())
    this.observer.observe(this.host)
  }
  mount(parent: HTMLElement): void {
    this.parent?.removeEventListener('pointermove', this.pointerMove)
    this.parent?.removeEventListener('pointerleave', this.pointerLeave)
    this.parent = parent
    parent.addEventListener('pointermove', this.pointerMove)
    parent.addEventListener('pointerleave', this.pointerLeave)
    parent.prepend(this.host)
    this.scene?.resume()
  }
  hide(): void {
    this.scene?.pause()
    this.host.remove()
    this.parent?.removeEventListener('pointermove', this.pointerMove)
    this.parent?.removeEventListener('pointerleave', this.pointerLeave)
    this.parent = undefined
  }
  private async getScene(): Promise<AvatarScene> {
    return (
      this.scene ??
      (await (this.opening ??= AvatarScene.create(this.host)
        .then((scene) => {
          if (this.disposed) {
            scene.dispose()
            throw new Error('Avatar stage disposed')
          }
          this.scene = scene
          return scene
        })
        .catch((error) => {
          this.opening = undefined
          throw error
        })))
    )
  }
  update(avatars: StageAvatar[]): void {
    if (
      avatars.length > 2 ||
      new Set(avatars.map((avatar) => avatar.characterId)).size !==
        avatars.length
    )
      throw new Error('Display at most two different characters')
    for (const avatar of this.current) this.observer.unobserve(avatar.anchor)
    this.current = avatars
    for (const avatar of avatars) this.observer.observe(avatar.anchor)
    for (const id of this.revisions.keys())
      if (
        !avatars.some((avatar) => avatar.characterId === id && avatar.model)
      ) {
        this.revisions.set(id, (this.revisions.get(id) ?? 0) + 1)
        this.scene?.removeAvatar(id)
        this.models.delete(id)
      }
    for (const avatar of avatars) void this.display(avatar)
    this.layout()
  }
  private async display(avatar: StageAvatar): Promise<void> {
    const { characterId: id, model, anchor } = avatar
    if (!model) return
    const revision = (this.revisions.get(id) ?? 0) + 1
    this.revisions.set(id, revision)
    anchor.dataset.renderState = 'loading'
    try {
      const scene = await this.getScene()
      if (this.disposed || this.revisions.get(id) !== revision) return
      if (this.models.get(id) !== model.id) {
        this.models.delete(id)
        const data = await this.library.package(model.id)
        if (this.disposed || this.revisions.get(id) !== revision) return
        await scene.setModel(id, data)
        if (this.disposed || this.revisions.get(id) !== revision) return
        this.models.set(id, model.id)
      }
      await scene.setState(id, avatar.stateId)
      await scene.setMotion(id, avatar.motionId)
      if (this.disposed || this.revisions.get(id) !== revision) return
      anchor.dataset.renderState = 'ready'
      anchor.title = ''
      this.layout()
      if (
        !model.thumbnail &&
        model.source === 'local' &&
        !this.thumbnails.has(model.id)
      ) {
        const thumbnail = (async () => {
          await scene.setState(id, null)
          const blob = await scene.snapshot(id)
          const current = this.current.find((item) => item.characterId === id)
          if (current?.model?.id === model.id)
            await scene.setState(id, current.stateId)
          await this.library.saveThumbnail(model.id, blob)
          this.onThumbnail()
        })()
          .catch((error) => {
            anchor.title = `缩略图未能缓存：${String(error)}`
          })
          .finally(() => this.thumbnails.delete(model.id))
        this.thumbnails.set(model.id, thumbnail)
      }
    } catch (error) {
      if (this.revisions.get(id) !== revision) return
      this.models.delete(id)
      this.scene?.removeAvatar(id)
      anchor.dataset.renderState = 'error'
      anchor.title = error instanceof Error ? error.message : String(error)
      const message = anchor.ownerDocument.createElement('small')
      message.className = 'avatar-load-error'
      message.textContent = '加载失败，重新选择模型可重试'
      anchor.querySelector('.avatar-load-error')?.remove()
      anchor.append(message)
    }
  }
  private layout(): void {
    if (!this.scene || !this.host.isConnected) return
    const bounds = this.host.getBoundingClientRect()
    for (const avatar of this.current) {
      const rect = avatar.anchor.getBoundingClientRect()
      this.scene.setSlot(avatar.characterId, {
        x: rect.left - bounds.left,
        y: rect.top - bounds.top,
        width: rect.width,
        height: rect.height,
        speaking: avatar.speaking,
      })
    }
  }
  async previewAppearance(
    characterId: string,
    modelId: string,
    choice: { stateId?: string | null; motionId?: string | null } = {},
  ): Promise<void> {
    const saved = this.current.find((item) => item.characterId === characterId)
    const model = this.library.get(modelId)
    if (!saved || !model || model.characterId !== characterId) return
    await this.display({
      ...saved,
      model,
      stateId:
        choice.stateId !== undefined
          ? choice.stateId
          : saved.model?.id === modelId
            ? saved.stateId
            : null,
      motionId:
        choice.motionId !== undefined
          ? choice.motionId
          : saved.model?.id === modelId
            ? saved.motionId
            : null,
    })
  }
  async clearPreview(characterId: string): Promise<void> {
    const saved = this.current.find((item) => item.characterId === characterId)
    if (!saved) return
    if (saved.model) await this.display(saved)
    else {
      this.revisions.set(
        characterId,
        (this.revisions.get(characterId) ?? 0) + 1,
      )
      this.models.delete(characterId)
      this.scene?.removeAvatar(characterId)
      delete saved.anchor.dataset.renderState
    }
  }
  snapshot(characterId: string): Promise<Blob> {
    if (!this.scene)
      return Promise.reject(new Error('Avatar scene is not ready'))
    return this.scene.snapshot(characterId)
  }
  dispose(): void {
    this.disposed = true
    this.hide()
    this.observer.disconnect()
    this.scene?.dispose()
  }
}
