import { createPip, isPipError, type Phase, type PipCode } from 'pipthrough'
import styles from './floating.css?inline'
import { avatarFormats } from '../avatar/formats'
import type { AvatarLibrary, AvatarModel } from '../avatar/library'
import type { AvatarScene } from '../avatar/scene'
import type { Character } from '../types'

// The floating character (doc/FLOATING.md): dragged out of the reader into
// an always-on-top Document Picture-in-Picture window. PipThrough (vendor/)
// opens and closes the window, moves our content into it and back, and can
// make its background the desktop behind it ("透明", which shares the
// screen). This file owns the content: the character's Pixi scene, the model
// menu, upload and reactions, with a selection of its own that never
// changes the reader's settings. One floating character at a time.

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

const WIDTH = 300
const HEIGHT = 360

// What a stop to transparency means, in the window's status line.
const REASONS: Partial<Record<PipCode, string>> = {
  DENIED: '没有共享屏幕',
  CAPTURE_FAILED: '共享屏幕失败',
  PLAYBACK_FAILED: '共享屏幕失败',
  MONITOR_REQUIRED: '透明需要共享整个屏幕，不是窗口或标签页',
  NOT_HIDDEN: '浏览器把悬浮窗也录进了共享画面，无法透明，已改回纯色背景',
  SCALE_MISMATCH: '连接了多个显示器或缩放不是 100%，无法透明',
  GEOMETRY_CHANGED: '显示器或画面大小变了，已停止透明',
  CAPTURE_ENDED: '已停止共享屏幕',
  TIMEOUT: '检查时窗口一直在移动，已改回纯色背景',
  UNSUPPORTED: '此浏览器不支持共享屏幕',
}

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
}

export class FloatingAvatarController {
  private session?: Session
  private state: FloatingAvatarState = { status: 'closed' }
  private generation = 0
  private unsubscribe: () => void
  private unwatch: () => void
  private pip = createPip({
    width: WIDTH,
    height: HEIGHT,
    background: '#f1edf5',
  })
  readonly supported: boolean
  constructor(
    private library: AvatarLibrary,
    private onLocationChange: () => void,
  ) {
    this.supported = this.pip.support().pip && window.top === window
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
    // The window's own close button, either window closing or leaving the
    // page all end at idle: the session ends with them.
    this.unwatch = this.pip.subscribe((phase, reason) =>
      this.phase(phase, reason),
    )
  }
  getState(): FloatingAvatarState {
    return structuredClone(this.state)
  }
  isFloating(characterId: string): boolean {
    return (
      this.state.status === 'open' && this.state.characterId === characterId
    )
  }
  /** Float a character: called inside the drag, so the window may open. */
  async open(
    character: FloatingCharacter,
    initial: AvatarSelection,
  ): Promise<void> {
    if (!this.supported)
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
    const view = createView(character, {
      selectModel: (id) =>
        void this.selectModel(id).catch((error) => this.error(error)),
      react: () => void this.react().catch((error) => this.error(error)),
      importModel: (file) =>
        void this.importModel(file).catch((error) => this.error(error)),
      share: () => this.share(),
      stopSharing: () => this.pip.stopCapture(),
    })
    view.transparency(this.pip.support().displayCapture)
    // PipThrough asks for the window at once, inside the drag's activation.
    const opening = this.pip.open(view.root)
    this.state = { status: 'opening', characterId: character.id, appearance }
    try {
      const host = await opening
      if (generation !== this.generation) return
      host.document.title = character.name
      host.document.documentElement.lang = 'zh-Hans'
      const pointer = (event: PointerEvent) =>
        this.session?.scene?.trackPointer(event)
      const leave = () => this.session?.scene?.resetPointer()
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
      }
      this.session = session
      view.status('正在准备模型…')
      // The content is in the window now: the scene follows the window's
      // own animation frames, which keep running if the page is minimized.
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
      const message = isPipError(error)
        ? `悬浮窗口没能打开${
            error.cause instanceof Error ? `：${error.cause.message}` : ''
          }`
        : String(error)
      this.state = { status: 'error', message }
      throw new Error(message)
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
      const choices = await avatarFormats.choices(data)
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
  /**
   * 「透明」, confirmed: share the screen. Called from the click on the
   * confirmation inside the window, which also counts as the page's action.
   */
  private share(): void {
    this.session?.view.status('请在浏览器的窗口里选择整个屏幕…')
    this.pip.startCapture().catch((error) => {
      // The reason also arrives as the next phase; shown there, once.
      if (!isPipError(error)) this.error(error)
    })
  }
  /** Transparency follows PipThrough's phases; idle ends the session. */
  private phase(phase: Phase, reason?: PipCode): void {
    const session = this.session
    if (phase === 'idle') {
      if (session) this.finish()
      return
    }
    if (!session) return
    session.view.sharing(['requesting', 'checking', 'running'].includes(phase))
    if (phase === 'checking') session.view.status('正在检查能否透明…')
    else if (phase === 'running') session.view.status('')
    else if (phase === 'plain' && reason && REASONS[reason])
      session.view.status(REASONS[reason]!, reason !== 'CAPTURE_ENDED')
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
  /** Close the window: PipThrough ends sharing and returns our content. */
  close(): void {
    ++this.generation
    if (this.pip.phase !== 'idle') this.pip.close()
    this.finish()
  }
  /** The session ends: dispose of the scene, tell the reader. */
  private finish(): void {
    const session = this.session
    const wasOpen = this.state.status === 'open'
    this.session = undefined
    if (this.state.status !== 'error') this.state = { status: 'closed' }
    if (session) {
      ++session.revision
      session.scene?.dispose()
      session.view.root.remove()
    }
    if (wasOpen) this.onLocationChange()
  }
  dispose(): void {
    this.close()
    this.unwatch()
    this.unsubscribe()
  }
}

type View = ReturnType<typeof createView>

/** The window's content, built on the page and moved into the window. */
function createView(
  character: FloatingCharacter,
  actions: {
    selectModel(id: string | null): void
    react(): void
    importModel(file: File): void
    share(): void
    stopSharing(): void
  },
) {
  const make = <K extends keyof HTMLElementTagNameMap>(
    tag: K,
    className = '',
    text?: string,
  ) => {
    const node = document.createElement(tag)
    if (className) node.className = className
    if (text !== undefined) node.textContent = text
    return node
  }
  const button = (text: string, action: () => void, className = '') => {
    const node = make('button', className, text)
    node.type = 'button'
    node.addEventListener('click', action)
    return node
  }
  const root = make('main', 'floating-avatar')
  root.style.setProperty('--character', character.color)
  // PipThrough copies no stylesheets: the content brings its own.
  root.append(make('style', '', styles))
  const viewport = make('div', 'floating-viewport')
  viewport.tabIndex = 0
  viewport.setAttribute('role', 'button')
  viewport.setAttribute('aria-label', `${character.name}：随机表情或动作`)
  viewport.addEventListener('click', () => actions.react())
  viewport.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      actions.react()
    }
  })
  const initial = make('span', 'floating-initial', character.name[0]!)
  viewport.append(initial)
  const toolbar = make('div', 'floating-tools')
  const label = make('label')
  label.append('模型')
  const select = make('select')
  select.setAttribute('aria-label', `${character.name} 的悬浮模型`)
  select.addEventListener('change', () =>
    actions.selectModel(select.value || null),
  )
  label.append(select)
  const file = make('input')
  file.type = 'file'
  file.accept = avatarFormats.accept
  file.hidden = true
  file.setAttribute('aria-label', '上传悬浮模型')
  file.addEventListener('change', () => {
    const selected = file.files?.[0]
    if (selected) actions.importModel(selected)
    file.value = ''
  })
  const upload = button('上传', () => file.click())
  // 「透明」: first what sharing the screen means, then the share itself.
  const explain = make('div', 'floating-share')
  explain.hidden = true
  explain.setAttribute('role', 'dialog')
  explain.setAttribute('aria-label', '透明背景')
  const actionsRow = make('div')
  actionsRow.append(
    button('取消', () => (explain.hidden = true)),
    button(
      '共享屏幕',
      () => {
        explain.hidden = true
        actions.share()
      },
      'primary',
    ),
  )
  explain.append(
    make(
      'p',
      '',
      '透明背景要共享整个屏幕：页面能看到整个显示器（包括其他应用和通知），只在本机用来画悬浮窗的背景，不上传、不保存。',
    ),
    actionsRow,
  )
  const transparent = button('透明', () => (explain.hidden = false))
  toolbar.append(label, upload, transparent, file)
  // Stopping stays visible the whole time the screen is shared.
  const stop = button('停止共享', () => actions.stopSharing(), 'floating-stop')
  stop.hidden = true
  const status = make('p', 'floating-status')
  status.setAttribute('role', 'status')
  root.append(viewport, toolbar, explain, stop, status)
  return {
    root,
    viewport,
    models(models: AvatarModel[], modelId: string | null): void {
      select.replaceChildren()
      const fallback = make('option', '', '姓名首字')
      fallback.value = ''
      select.append(fallback)
      for (const model of models) {
        const option = make('option', '', model.name)
        option.value = model.id
        select.append(option)
      }
      select.value = modelId ?? ''
    },
    loaded(model: boolean): void {
      initial.hidden = model
    },
    status(message: string, error = false): void {
      status.textContent = message
      status.dataset.error = String(error)
    },
    selection(stateId: string | null, motionId: string | null): void {
      root.dataset.stateId = stateId ?? ''
      root.dataset.motionId = motionId ?? ''
    },
    /** Whether 「透明」 is offered (the browser can share the screen). */
    transparency(available: boolean): void {
      transparent.hidden = !available
    },
    sharing(active: boolean): void {
      stop.hidden = !active
      transparent.disabled = active
      root.toggleAttribute('data-sharing', active)
    },
  }
}
