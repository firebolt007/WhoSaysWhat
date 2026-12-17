import type { AvatarLibrary } from '../avatar/library'
import type { AvatarScene } from '../avatar/scene'
import type {
  AvatarSelection,
  DocumentPiP,
  FloatingAvatarState,
  FloatingCharacter,
} from './types'
import { createFloatingView } from './view'

type View = ReturnType<typeof createFloatingView>
interface Session {
  window: Window
  character: FloatingCharacter
  appearance: AvatarSelection
  choices: Map<string, AvatarSelection>
  view: View
  scene?: AvatarScene
  revision: number
  loading: boolean
  queue: Promise<void>
  cleanup(): void
}
/** Independent character presentation. No collection IDs, line mutations or persisted window flags. */
export class FloatingAvatarController {
  private session?: Session
  private state: FloatingAvatarState = { status: 'closed' }
  private generation = 0
  private unsubscribe: () => void
  private api?: DocumentPiP
  readonly supported: boolean
  constructor(
    private library: AvatarLibrary,
    private onLocationChange: () => void,
  ) {
    this.api = (
      window as Window & { documentPictureInPicture?: DocumentPiP }
    ).documentPictureInPicture
    this.supported = Boolean(
      this.api && window.isSecureContext && window.top === window,
    )
    this.unsubscribe = library.subscribe(() => {
      const session = this.session
      if (!session) return
      session.view.models(
        library.list(session.character.id),
        session.appearance.modelId,
      )
      if (
        session.appearance.modelId &&
        !library.get(session.appearance.modelId)
      )
        void this.selectModel(null).catch((error) => this.error(error))
    })
  }
  getState(): FloatingAvatarState {
    return structuredClone(this.state)
  }
  isFloating(characterId: string): boolean {
    return (
      this.state.status === 'open' && this.state.characterId === characterId
    )
  }
  async open(
    character: FloatingCharacter,
    initial: AvatarSelection,
  ): Promise<void> {
    if (!this.supported || !this.api)
      throw new Error(
        '此浏览器不支持悬浮窗口，请使用支持 Document PiP 的桌面浏览器。',
      )
    if (this.isFloating(character.id)) {
      this.session?.window.focus()
      return
    }
    this.close()
    const generation = ++this.generation
    const appearance = { ...initial }
    // Request before any await: the drag's mouse-down activation must still be active.
    const pending = this.api.requestWindow({
      width: 300,
      height: 360,
      disallowReturnToOpener: true,
    })
    this.state = { status: 'opening', characterId: character.id, appearance }
    let host: Window | undefined
    try {
      host = await pending
      if (generation !== this.generation) {
        host.close()
        return
      }
      const view = createFloatingView(host.document, character, {
        selectModel: (id) => {
          void this.selectModel(id).catch((error) => this.error(error))
        },
        react: () => {
          void this.react().catch((error) => this.error(error))
        },
        importModel: (file) => {
          void this.importModel(file).catch((error) => this.error(error))
        },
      })
      const onClose = () => this.close()
      const pointer = (event: PointerEvent) =>
        this.session?.scene?.trackPointer(event)
      const leave = () => this.session?.scene?.resetPointer()
      host.addEventListener('pagehide', onClose, { once: true })
      view.viewport.addEventListener('pointermove', pointer)
      view.viewport.addEventListener('pointerleave', leave)
      const session: Session = {
        window: host,
        character,
        appearance,
        choices: new Map(),
        view,
        revision: 0,
        loading: true,
        queue: Promise.resolve(),
        cleanup: () => {
          host!.removeEventListener('pagehide', onClose)
          view.viewport.removeEventListener('pointermove', pointer)
          view.viewport.removeEventListener('pointerleave', leave)
        },
      }
      this.session = session
      view.status('正在准备模型…')
      const { AvatarScene } = await import('../avatar/scene')
      if (this.session !== session) return
      const scene = await AvatarScene.create(view.viewport)
      if (this.session !== session) {
        scene.dispose()
        return
      }
      session.scene = scene
      await this.selectModel(initial.modelId, initial)
      if (this.session !== session) return
      this.state = {
        status: 'open',
        characterId: character.id,
        appearance: session.appearance,
      }
      this.onLocationChange()
    } catch (error) {
      if (generation !== this.generation) return
      this.close()
      if (host && !host.closed) host.close()
      this.state = { status: 'error', message: String(error) }
      throw error
    }
  }
  async selectModel(
    modelId: string | null,
    initial?: AvatarSelection,
  ): Promise<void> {
    const session = this.session
    if (!session?.scene) return
    const model = this.library.get(modelId)
    if (modelId && model?.characterId !== session.character.id)
      throw new Error('模型属于其他角色或已删除')
    const revision = ++session.revision
    const previous = session.appearance
    if (previous.modelId) session.choices.set(previous.modelId, { ...previous })
    const next = initial ??
      (modelId ? session.choices.get(modelId) : undefined) ?? {
        modelId,
        stateId: null,
        motionId: null,
      }
    session.loading = true
    session.view.status('正在加载模型…')
    if (modelId) {
      const data = await this.library.package(modelId)
      if (this.session !== session || revision !== session.revision) return
      await session.scene.setModel(session.character.id, data)
      if (this.session !== session || revision !== session.revision) return
      const choices = await import('../avatar/formats').then(
        ({ avatarFormats }) => avatarFormats.choices(data),
      )
      const selection = {
        modelId,
        stateId: choices.expressions.some((item) => item.id === next.stateId)
          ? next.stateId
          : null,
        motionId: choices.motions.some((item) => item.id === next.motionId)
          ? next.motionId
          : null,
      }
      await session.scene.setState(session.character.id, selection.stateId)
      await session.scene.setMotion(session.character.id, selection.motionId)
      if (this.session !== session || revision !== session.revision) return
      session.appearance = selection
    } else {
      session.scene.removeAvatar(session.character.id)
      session.appearance = { modelId: null, stateId: null, motionId: null }
    }
    session.loading = false
    if (this.state.status === 'open')
      this.state = { ...this.state, appearance: session.appearance }
    session.view.models(this.library.list(session.character.id), modelId)
    session.view.loaded(Boolean(modelId))
    session.view.selection(
      session.appearance.stateId,
      session.appearance.motionId,
    )
    session.view.status(
      modelId ? '点击角色，随机表情或动作' : '选择或上传此角色的模型',
    )
  }
  react(): Promise<void> {
    const session = this.session
    if (!session) return Promise.resolve()
    const command = session.queue
      .catch(() => {})
      .then(async () => {
        if (this.session !== session) return
        const model = this.library.get(session.appearance.modelId)
        if (!model || !session.scene || session.loading) return
        const revision = session.revision
        const choices = [
          ...(model.states.length
            ? [{ kind: 'state' as const, id: null, label: '默认' }]
            : []),
          ...model.states.map((item) => ({ kind: 'state' as const, ...item })),
          ...model.motions.map((item) => ({
            kind: 'motion' as const,
            ...item,
          })),
        ].filter(
          (item) =>
            item.kind === 'motion' || item.id !== session.appearance.stateId,
        )
        if (!choices.length) {
          session.view.status('此模型没有额外可选表情或动作')
          return
        }
        const different = choices.filter(
          (item) =>
            item.kind === 'state' || item.id !== session.appearance.motionId,
        )
        const available = different.length ? different : choices
        const choice = available[Math.floor(Math.random() * available.length)]!
        if (choice.kind === 'state')
          await session.scene.setState(session.character.id, choice.id)
        else await session.scene.playMotion(session.character.id, choice.id)
        if (this.session !== session || session.revision !== revision) return
        session.appearance = {
          ...session.appearance,
          [choice.kind === 'state' ? 'stateId' : 'motionId']: choice.id,
        }
        this.state = {
          status: 'open',
          characterId: session.character.id,
          appearance: session.appearance,
        }
        session.view.selection(
          session.appearance.stateId,
          session.appearance.motionId,
        )
        session.view.status(choice.label)
      })
    session.queue = command
    return command
  }
  private async importModel(file: File): Promise<void> {
    const session = this.session
    if (!session) return
    session.view.status('正在导入模型…')
    const model = await this.library.import(session.character.id, file, {
      maxTextureSize: 2048,
      onProgress: () => session.view.status('正在准备导入文件…'),
    })
    if (this.session === session) await this.selectModel(model.id)
  }
  private error(error: unknown): void {
    const session = this.session
    if (!session) return
    session.loading = false
    session.view.models(
      this.library.list(session.character.id),
      session.appearance.modelId,
    )
    session.view.status(
      error instanceof Error ? error.message : String(error),
      true,
    )
  }
  close(): void {
    ++this.generation
    const session = this.session
    const wasOpen = this.state.status === 'open'
    this.session = undefined
    this.state = { status: 'closed' }
    if (session) {
      ++session.revision
      session.cleanup()
      session.scene?.dispose()
      session.view.destroy()
      if (!session.window.closed) session.window.close()
    }
    if (wasOpen) this.onLocationChange()
  }
  dispose(): void {
    this.close()
    this.unsubscribe()
  }
}
