import type { Container, Ticker } from 'pixi.js'
import {
  browserInfo,
  createPip,
  isPipError,
  type Phase,
  type PipCode,
} from 'pipthrough'
import styles from './floating.css?inline'
import { transparencyHint } from './floating-hints'
import { avatarFormats } from '../avatar/formats'
import type { BottomEdge } from '../avatar/framing'
import type { AvatarLibrary, AvatarModel } from '../avatar/library'
import type { PoseLayout } from '../avatar/pose'
import type { AvatarScene } from '../avatar/scene'
import { CHIBI_KIND, chibiLookOf } from '../chibi/adapter'
import {
  marksOf,
  placeFigure,
  poseOf,
  silent,
  styleOf,
  update,
  type Body,
  type Can,
  type Context,
  type FigureEffect,
  type FigureEvent,
  type FigureState,
  type Picked,
  type Voice,
  type WalkArea,
} from '../figures'
import { BackgroundView } from '../image/backgrounds'
import { setOf, type BackgroundName, type SymbolName } from '../image/states'
import { SymbolView } from '../image/symbols'
import type { Quote } from '../quotes'
import { joinBreaks, lineLanguages } from '../text'
import type { Character, CharacterId, Languages } from '../types'

// The floating character (doc/FLOATING.md): dragged out of the reader, or
// dropped on the backstage's lantern, into an always-on-top Document
// Picture-in-Picture window. PipThrough (vendor/) opens and closes the
// window, moves our content into it and back, and can make its background
// the desktop behind it ("透明", which shares the screen). This file owns
// the content: the character's Pixi scene, the model menu and upload, with
// a selection of its own that never changes the reader's settings. One
// floating character at a time.
// The character lives by the backstage's rules (figures/): one state
// machine (`update`) for what it does on its own (it stands, sits, dozes,
// sleeps and hops, staying in place: it never walks) and what it does back
// when clicked (the reaction table: a face, a hop, a line, a motion).
// Drawing them for one figure in a small window is this file's (the
// veranda's is home/scene.ts): its pose each frame, the face's symbol and
// background beside it, a line's bubble.

export interface AvatarSelection {
  modelId: string | null
  stateId: string | null
  motionId: string | null
}
/**
 * Who floats: a character, or a group figure by its group's id (main.ts
 * `groupLook`), with the group's models, lines (its 台下 pool) and the
 * reaction table's rows for everyone.
 */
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

/** What the window needs from the site (main.ts): the backstage's lines. */
export interface FloatingActions {
  /** One of the character's off-stage lines, possibly waiting for its episode to load. */
  drawQuote(id: CharacterId): Promise<Quote | undefined>
  /** The languages a line shows in: the backstage's setting. */
  languages(): Languages
}

const WIDTH = 300
const HEIGHT = 360
/**
 * How the figure stands in the window: its standing drawing at most these
 * shares of the window, its feet `floor` px above the bottom; the room over
 * the head is for the toolbar and a line's bubble. A drawing wider than
 * `edge` of the window (lying down) shrinks to fit.
 */
const FIT = { width: 0.86, height: 0.74, floor: 8, edge: 0.96 } as const
/** A stride (two steps) is this share of the figure's drawn width, as on the veranda. */
const STRIDE = 0.4

// What a stop to transparency means, in the window's status line.
const REASONS: Partial<Record<PipCode, string>> = {
  DENIED: '没有共享屏幕',
  CAPTURE_FAILED: '共享屏幕失败',
  PLAYBACK_FAILED: '共享屏幕失败',
  MONITOR_REQUIRED: '透明需要共享整个屏幕，不是窗口或标签页',
  NOT_HIDDEN: '浏览器无法检测悬浮窗',
  SCALE_MISMATCH: '连接了多个显示器或缩放不是 100%，无法透明',
  GEOMETRY_CHANGED: '显示器或画面大小变了，已停止透明',
  CAPTURE_ENDED: '已停止共享屏幕',
  TIMEOUT: '检查时窗口一直在移动，已改回纯色背景',
  UNSUPPORTED: '此浏览器不支持共享屏幕',
}

const READY_HINT = '点击角色，看看反应'

interface Session {
  window: Window
  character: FloatingCharacter
  appearance: AvatarSelection
  choices: Map<string, AvatarSelection>
  view: View
  scene?: AvatarScene
  revision: number
  loading: boolean
  /** The figure's body and voice layers (figures/machine.ts): only `dispatch` changes them. */
  state: FigureState
  voice: Voice
  /** The model's standing size as fitted, and the window size it was fitted to. */
  standing?: { width: number; height: number; edge?: BottomEdge | null; fitted: string }
  /** The chibi's body design; none for other models. */
  body?: Body
  /** The face's symbol beside the head and its background, once it has had one. */
  marks?: { symbol: SymbolView; background: BackgroundView }
  /** The pointer is on the figure: its own activities pause (as on the veranda). */
  held: boolean
  /** Only the latest line asked for may show. */
  pendingQuote?: Promise<Quote | undefined>
  reducedMotion: MediaQueryList
}

/** Where the figure stands: one point, centred above the bottom, so it never walks. */
function standAt({ width, height }: { width: number; height: number }): WalkArea {
  const x = width / 2
  const y = height - FIT.floor
  return { left: x, right: x, top: y, bottom: y }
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
    private actions: FloatingActions,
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
      click: () => this.click(),
      hold: (on) => this.hold(on),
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
        // Placed for the window asked for; the first frame moves it to the actual size.
        state: placeFigure(standAt({ width: WIDTH, height: HEIGHT }), Math.random),
        voice: silent(),
        held: false,
        reducedMotion: host.matchMedia('(prefers-reduced-motion: reduce)'),
      }
      this.session = session
      view.status('正在准备模型…')
      // The content is in the window now: the scene follows the window's
      // own animation frames, which keep running if the page is minimized.
      // Free placement, as on the veranda: this file sizes, places and poses the figure.
      const { AvatarScene } = await import('../avatar/scene')
      if (this.session !== session) return
      const scene = await AvatarScene.create(view.viewport, {
        capacity: 1,
        dimListeners: false,
        placement: 'free',
      })
      if (this.session !== session) {
        scene.dispose()
        return
      }
      session.scene = scene
      scene.ticker.add((ticker) => this.frame(session, ticker))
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
    const id = session.character.id
    const model = this.library.get(modelId)
    if (modelId && model?.characterId !== id)
      throw new Error('模型属于其他角色或已删除')
    const revision = ++session.revision
    const stale = () => this.session !== session || revision !== session.revision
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
    if (model) {
      const data = await this.library.package(model.id)
      if (stale()) return
      // A picture stands on its visible hem; a chibi moves as its body does.
      const edge =
        model.kind === 'image'
          ? await this.library.bottomEdgeOf(model, data)
          : undefined
      const look =
        model.kind === CHIBI_KIND ? await chibiLookOf(data) : undefined
      if (stale()) return
      await session.scene.setModel(id, data)
      if (stale()) return
      session.body = look && 'base' in look ? look.base : undefined
      session.standing = { width: 0, height: 0, edge, fitted: '' }
      this.fit(session)
      const choices = await avatarFormats.choices(data)
      const selection = {
        modelId: model.id,
        stateId: choices.expressions.some((item) => item.id === next.stateId)
          ? next.stateId
          : null,
        motionId: choices.motions.some((item) => item.id === next.motionId)
          ? next.motionId
          : null,
      }
      await session.scene.setState(id, selection.stateId)
      await session.scene.setMotion(id, selection.motionId)
      if (stale()) return
      session.appearance = selection
    } else {
      session.scene.removeAvatar(id)
      // The figure's layer went with the model, and the marks in it.
      for (const mark of session.marks
        ? [session.marks.symbol, session.marks.background]
        : [])
        if (!mark.destroyed) mark.destroy({ children: true })
      session.marks = undefined
      session.standing = undefined
      session.body = undefined
      session.appearance = { modelId: null, stateId: null, motionId: null }
    }
    session.loading = false
    this.publish(session)
    session.view.models(this.library.list(id), modelId)
    session.view.loaded(Boolean(model))
    session.view.status(model ? READY_HINT : '选择或上传此角色的模型')
  }
  /** A click on the character (or Enter): what it does back, by the reaction table. */
  click(): void {
    const session = this.session
    if (!session?.scene) return
    if (!session.loading) session.view.status('')
    this.dispatch(session, {
      type: 'click',
      can: this.canOf(session),
      character: session.character.id,
    })
  }
  /** The pointer comes onto the character (the reaction table's hover rows) or leaves it. */
  private hold(on: boolean): void {
    const session = this.session
    if (!session?.scene) return
    if (on && !session.held)
      this.dispatch(session, {
        type: 'hover',
        can: this.canOf(session),
        character: session.character.id,
      })
    session.held = on
  }
  /**
   * What the model shown can do now, for the reaction table (as on the
   * veranda): its own expressions and motions; a face shows beside any
   * model, none beside the name's initial. A click never switches models.
   */
  private canOf(session: Session): Can {
    const { scene, character, appearance } = session
    const choices = scene?.choices(character.id)
    return {
      expressions: choices?.expressions.map((option) => option.id) ?? [],
      picture: this.library.get(appearance.modelId)?.kind === 'image',
      motions: !!choices?.motions.length,
      switch: false,
      faces: scene?.has(character.id) ?? false,
    }
  }
  /** What the figure's rules need to know: it stands in one place, alone. */
  private context(session: Session): Context {
    return {
      area: standAt(session.scene?.size ?? { width: WIDTH, height: HEIGHT }),
      canWalk: false,
      canSpring: false,
      random: Math.random,
      still: session.reducedMotion.matches,
      held: session.held,
    }
  }
  /**
   * Pass an event to the figure's state machine, keep the new state and
   * carry out its effects. The only place the figure's state changes.
   */
  private dispatch(session: Session, event: FigureEvent): void {
    const next = update(
      { body: session.state, voice: session.voice },
      event,
      this.context(session),
    )
    session.state = next.body
    session.voice = next.voice
    for (const effect of next.effects) this.carryOut(session, effect)
  }
  private carryOut(session: Session, effect: FigureEffect): void {
    if (typeof effect === 'object') this.react(session, effect.react)
    else if (effect === 'hush') this.hush(session)
    else if (effect === 'resetFace') {
      // A passing expression is over: back to this window's own choice.
      const { scene, character, appearance } = session
      if (scene?.has(character.id))
        void scene.setState(character.id, appearance.stateId).catch(() => {})
    }
    // "poof" and "gone" follow an exit, which a floating figure never gets.
  }
  /**
   * A reaction, as it happened (the "react" effect): its line and the
   * model's own expression or motion are carried out here; its face, hop
   * and activity are already the figure's.
   */
  private react(session: Session, reaction: Picked): void {
    const { scene, character, view } = session
    const id = character.id
    view.reaction(reactionWords(reaction))
    session.pendingQuote = undefined
    const pick = <T>(items: readonly T[]) =>
      items[Math.floor(Math.random() * items.length)]!
    if (reaction.line) {
      const request = this.actions.drawQuote(id)
      session.pendingQuote = request
      void request
        .catch(() => undefined)
        .then((quote) => {
          if (this.session !== session || session.pendingQuote !== request)
            return
          session.pendingQuote = undefined
          this.say(session, quote ?? { ja: '……', zh: '' })
        })
    }
    if (!scene?.has(id)) return
    if (reaction.expression?.length) {
      void scene.setState(id, pick(reaction.expression)).catch(() => {})
      // A passing expression: the face layer resets it after a while (a
      // face word in the same reaction has already set that time).
      if (!reaction.face) this.dispatch(session, { type: 'express' })
    }
    if (reaction.motion) {
      const motions = scene.choices(id)?.motions ?? []
      if (motions.length) {
        const motionId = pick(motions).id
        const revision = session.revision
        scene
          .playMotion(id, motionId)
          .then(() => {
            if (this.session !== session || session.revision !== revision)
              return
            session.appearance = { ...session.appearance, motionId }
            this.publish(session)
          })
          .catch((error) => this.error(error))
      }
    }
  }
  /** A speech bubble, until the voice layer hushes it. */
  private say(session: Session, line: { ja: string; zh: string }): void {
    const text = session.view.say(line, this.actions.languages())
    session.scene?.speak(session.character.id, true)
    this.dispatch(session, { type: 'say', text })
  }
  /** The "hush" effect: the bubble goes, the avatar stops speaking. */
  private hush(session: Session): void {
    session.view.hush()
    session.scene?.speak(session.character.id, false)
  }
  /** The window's appearance changed: the state for main, the hook for tests. */
  private publish(session: Session): void {
    if (this.state.status === 'open')
      this.state = { ...this.state, appearance: session.appearance }
    session.view.selection(
      session.appearance.stateId,
      session.appearance.motionId,
    )
  }
  /** Every frame of the window: a new size first, then the figure's rules, then its pose. */
  private frame(session: Session, ticker: Ticker): void {
    if (this.session !== session) return
    const dt = Math.min(ticker.deltaMS, 100)
    this.fit(session)
    this.dispatch(session, { type: 'tick', dt })
    this.draw(session, dt)
  }
  /** Size the model to the window: once loaded, and whenever the window changes size. */
  private fit(session: Session): void {
    const { scene, character, standing } = session
    const drawing = scene?.drawing(character.id)
    if (!scene || !drawing || !standing) return
    const size = scene.size
    const fitted = `${size.width}x${size.height}`
    if (standing.fitted === fitted) return
    const bottom = standing.edge?.bottomY ?? 1
    const scale = Math.min(
      (size.width * FIT.width) / drawing.width,
      (size.height * FIT.height) / (drawing.height * bottom),
    )
    const height = drawing.height * scale * bottom
    scene.fit(character.id, scale, height)
    session.standing = {
      width: drawing.width * scale,
      height,
      edge: standing.edge,
      fitted,
    }
    // Its place moves with the window's bottom.
    this.dispatch(session, { type: 'resize' })
  }
  /** Draw the figure as its state says: its pose, its place, its face's marks. */
  private draw(session: Session, dt: number): void {
    const { scene, character, standing, state, voice } = session
    const id = character.id
    const figure = scene?.figure(id)
    if (!scene || !figure || !standing?.width) return
    const pose = poseOf(
      state,
      voice,
      {
        stride: standing.width * STRIDE,
        height: standing.height,
        caps: scene.capabilities(id),
        canWalk: false,
        styles: styleOf({ body: session.body, characterId: id }),
      },
      session.reducedMotion.matches,
    )
    const layout = scene.pose(id, pose, character.color)
    const width = layout?.width ?? standing.width
    figure.scale.set(Math.min(1, (scene.size.width * FIT.edge) / width))
    figure.position.set(state.x, state.y)
    this.drawMarks(
      session,
      figure,
      marksOf(pose.face, voice, setOf(id)),
      pose.lift,
      layout,
    )
    session.marks?.symbol.update(dt)
    session.marks?.background.update(dt)
    session.view.activity(state.activity)
  }
  /**
   * A face's symbol beside the head and its background behind the model
   * (design §2.9), as on the veranda (home/scene.ts `drawMarks`): in the
   * figure's layer, kept above the model when the model is replaced.
   */
  private drawMarks(
    session: Session,
    figure: Container,
    { symbol, background }: { symbol?: SymbolName; background?: BackgroundName },
    lift: number,
    layout?: PoseLayout,
  ): void {
    const standing = session.standing!
    let marks = session.marks
    if (!marks && !symbol && !background) return
    if (!marks || marks.symbol.destroyed) {
      marks = { symbol: new SymbolView(), background: new BackgroundView() }
      session.marks = marks
    }
    const still = session.reducedMotion.matches
    if (figure.children.at(-1) !== marks.symbol) figure.addChild(marks.symbol)
    if (figure.children[0] !== marks.background)
      figure.addChildAt(marks.background, 0)
    const { width, height } = layout ?? standing
    const headX = layout?.headX ?? 0
    const facing = headX ? Math.sign(headX) : session.state.facing
    const size = Math.min(standing.width, standing.height) * 0.21
    marks.symbol.still = still
    marks.symbol.set(symbol ?? null)
    marks.symbol.scale.set(size / 100)
    marks.symbol.position.set(
      headX || facing * width * 0.32,
      -height - lift - size * 0.3,
    )
    marks.background.still = still
    marks.background.set(background ?? null)
    marks.background.size(width, height)
    marks.background.position.set(0, -height / 2)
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
    else if (phase === 'plain' && reason) {
      if (REASONS[reason])
        session.view.status(REASONS[reason]!, reason !== 'CAPTURE_ENDED')
      // What the visitor could change in this browser (floating-hints.ts).
      const hint = transparencyHint(reason, browserInfo())
      if (hint) session.view.hint(hint)
    }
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
      session.pendingQuote = undefined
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

/**
 * A reaction in words, for the test hook `data-reaction` (as on the
 * veranda): its parts in a fixed order, for example "line hop".
 */
function reactionWords(reaction: Picked): string {
  return [
    reaction.line && 'line',
    reaction.expression && 'expression',
    reaction.motion && 'motion',
    reaction.face && `face:${reaction.face}`,
    reaction.flourish,
    reaction.activity && `activity:${reaction.activity}`,
  ]
    .filter(Boolean)
    .join(' ')
}

type View = ReturnType<typeof createView>

/** The window's content, built on the page and moved into the window. */
function createView(
  character: FloatingCharacter,
  actions: {
    selectModel(id: string | null): void
    click(): void
    hold(on: boolean): void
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
  viewport.setAttribute('aria-label', character.name)
  viewport.addEventListener('click', () => actions.click())
  viewport.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      actions.click()
    }
  })
  // Under the pointer, the figure pauses what it does on its own.
  viewport.addEventListener('pointerenter', () => actions.hold(true))
  viewport.addEventListener('pointerleave', () => actions.hold(false))
  const initial = make('span', 'floating-initial', character.name[0]!)
  viewport.append(initial)
  // A line: Japanese above the smaller translation, as on the veranda.
  const bubble = make('div', 'floating-bubble')
  bubble.hidden = true
  // Lines said here, announced to screen readers.
  const spoken = make('p', 'floating-spoken')
  spoken.setAttribute('aria-live', 'polite')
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
      '透明背景要共享整个屏幕：只在本地操作，安心哦～',
    ),
    actionsRow,
  )
  const transparent = button('透明', () => (explain.hidden = false))
  // After 「透明」 fell back to the solid background: what this browser could
  // change (floating-hints.ts), until dismissed or the next share.
  const hint = make('div', 'floating-share floating-hint')
  hint.hidden = true
  hint.setAttribute('role', 'dialog')
  hint.setAttribute('aria-label', '透明设置提示')
  const hintText = make('p')
  const hintRow = make('div')
  hintRow.append(button('知道了', () => (hint.hidden = true), 'primary'))
  hint.append(hintText, hintRow)
  toolbar.append(label, upload, transparent, file)
  // Stopping stays visible the whole time the screen is shared.
  const stop = button('停止共享', () => actions.stopSharing(), 'floating-stop')
  stop.hidden = true
  const status = make('p', 'floating-status')
  status.setAttribute('role', 'status')
  root.append(viewport, bubble, toolbar, explain, hint, stop, status, spoken)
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
    /** The line's bubble (home/scene.ts `writeBubble`); its main text, for its time on screen. */
    say(line: { ja: string; zh: string }, languages: Languages): string {
      const visible = lineLanguages(line, languages)
      const primary = visible.ja && line.ja.trim() ? 'ja' : 'zh'
      const text = joinBreaks(line[primary], primary)
      const main = make('span', '', text)
      main.lang = primary === 'ja' ? 'ja' : 'zh-Hans'
      bubble.replaceChildren(main)
      if (primary === 'ja' && visible.zh && line.zh.trim()) {
        const translation = make('small', '', joinBreaks(line.zh, 'zh'))
        translation.lang = 'zh-Hans'
        bubble.append(translation)
      }
      bubble.hidden = false
      spoken.textContent = `${character.name}：${text}`
      return text
    },
    hush(): void {
      bubble.hidden = true
      bubble.replaceChildren()
    },
    /** For tests: what the last click (or hover) led to, and what the figure does. */
    reaction(words: string): void {
      root.dataset.reaction = words
    },
    activity(name: string): void {
      if (root.dataset.activity !== name) root.dataset.activity = name
    },
    /** Whether 「透明」 is offered (the browser can share the screen). */
    transparency(available: boolean): void {
      transparent.hidden = !available
    },
    hint(text: string): void {
      hintText.textContent = text
      hint.hidden = false
    },
    sharing(active: boolean): void {
      if (active) hint.hidden = true
      stop.hidden = !active
      transparent.disabled = active
      root.toggleAttribute('data-sharing', active)
    },
  }
}
