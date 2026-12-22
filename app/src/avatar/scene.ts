// Register mesh rendering before Application.init; model adapters are loaded lazily.
import 'pixi.js/mesh'
import { Application, Container, extensions } from 'pixi.js'
import type {
  AvatarChoices,
  AvatarInstance,
} from 'untitled-pixi-live2d-engine/avatar'
import type { ModelPackage } from 'untitled-pixi-live2d-engine/import'
import { avatarFormats } from './formats'

interface Instance {
  avatar: AvatarInstance
  root: Container
  stateId: string | null
  motionId: string | null
  choices: AvatarChoices
  commands: Promise<void>
  dispose(): void
}
export interface Transform {
  x?: number
  y?: number
  scale?: number
  rotation?: number
  zIndex?: number
}
let enginePromise:
  Promise<typeof import('untitled-pixi-live2d-engine')> | undefined
async function engine(): Promise<typeof import('untitled-pixi-live2d-engine')> {
  return (enginePromise ??= (async () => {
    const base = new URL('./avatar-runtime/cubism/', document.baseURI)
    for (const name of ['live2d.min.js', 'live2dcubismcore.js']) {
      await new Promise<void>((resolve, reject) => {
        const script = document.createElement('script')
        script.src = new URL(name, base).href
        script.onload = () => resolve()
        script.onerror = () => reject(new Error(`Could not load ${name}`))
        document.head.append(script)
      })
    }
    const module = await import('untitled-pixi-live2d-engine')
    extensions.add(module.Live2DPlugin)
    module.configureCubismSDK({ memorySizeMB: 64 })
    return module
  })().catch((error) => {
    enginePromise = undefined
    throw error
  }))
}

export interface SceneOptions {
  /** Models shown at once: two on the reader's stage, more backstage. */
  capacity: number
  /** Darken a slot that is not speaking (the reader's listener). */
  dimListeners: boolean
}

/** Pixi scene only. Collection/line identities belong to its owner (AvatarStage, FloatingAvatarController or the preview's AvatarController). */
export class AvatarScene {
  private app = new Application()
  private instances = new Map<string, Instance>()
  private observer: ResizeObserver
  private disposed = false
  mouseTracking = true
  private onPointerMove = (event: PointerEvent): void => {
    if (!this.mouseTracking) return
    const bounds = this.app.canvas.getBoundingClientRect()
    const x =
      ((event.clientX - bounds.left) / bounds.width) * this.app.screen.width
    const y =
      ((event.clientY - bounds.top) / bounds.height) * this.app.screen.height
    for (const { avatar } of this.instances.values()) avatar.focus?.(x, y)
  }
  trackPointer(event: PointerEvent): void {
    this.onPointerMove(event)
  }
  resetPointer(): void {
    this.clearFocus()
  }
  private clearFocus = (): void => {
    for (const { avatar } of this.instances.values()) avatar.clearFocus?.()
  }
  setMouseTracking(enabled: boolean): void {
    this.mouseTracking = enabled
    if (!enabled) this.clearFocus()
  }
  supportsMouseTracking(id: string): boolean {
    return this.instances.get(id)?.avatar.supportsMouseTracking ?? false
  }
  private revisions = new Map<string, number>()
  private order: string[] = []
  private slots = new Map<
    string,
    { x: number; y: number; width: number; height: number; speaking: boolean }
  >()
  setSlot(
    id: string,
    slot: {
      x: number
      y: number
      width: number
      height: number
      speaking: boolean
    },
  ): void {
    this.slots.set(id, slot)
    this.layout(this.order)
    this.instances.get(id)?.avatar.setSpeaking?.(slot.speaking)
  }
  async snapshot(id: string): Promise<Blob> {
    const instance = this.instances.get(id)
    if (!instance) throw new Error('Avatar is not displayed')
    const bounds = instance.root.getLocalBounds()
    // A thumbnail is taken at full brightness, even of a listener.
    const tint = instance.root.tint
    instance.root.tint = 0xffffff
    let data: string
    try {
      data = await this.app.renderer.extract.base64({
        target: instance.root,
        resolution: Math.min(1, 128 / Math.max(bounds.width, bounds.height, 1)),
      })
    } finally {
      instance.root.tint = tint
    }
    return (await fetch(data)).blob()
  }
  private frame: number | undefined
  private get viewWindow(): Window {
    return this.host.ownerDocument.defaultView!
  }
  private tick = (): void => {
    this.app.ticker.update(performance.now())
    this.frame = this.viewWindow.requestAnimationFrame(this.tick)
  }
  pause(): void {
    this.app.stop()
    if (this.frame !== undefined)
      this.viewWindow.cancelAnimationFrame(this.frame)
    this.frame = undefined
  }
  resume(): void {
    if (this.disposed) return
    if (this.viewWindow === window) this.app.start()
    else if (this.frame === undefined) {
      this.app.stop()
      this.app.ticker.lastTime = performance.now()
      this.frame = this.viewWindow.requestAnimationFrame(this.tick)
    }
  }
  // Listener dimming (FRONTEND_DESIGN_V2 §3.6): both portraits stay on stage;
  // one that does not speak is darkened, easing over a few frames.
  private brightness = new Map<string, number>()
  private ease = (): void => {
    for (const [id, instance] of this.instances) {
      const slot = this.slots.get(id)
      const target = this.options.dimListeners && slot && !slot.speaking ? 0.45 : 1
      const now = this.brightness.get(id) ?? target
      const next =
        this.reducedMotion.matches || Math.abs(target - now) < 0.01
          ? target
          : now + (target - now) * 0.18
      this.brightness.set(id, next)
      const channel = Math.round(next * 255)
      instance.root.tint = (channel << 16) | (channel << 8) | channel
    }
  }
  private reducedMotion: MediaQueryList
  private onReducedMotion = (): void => {
    for (const { avatar } of this.instances.values())
      avatar.setReducedMotion?.(this.reducedMotion.matches)
  }
  private constructor(
    private host: HTMLElement,
    private options: SceneOptions,
  ) {
    this.reducedMotion = host.ownerDocument.defaultView!.matchMedia(
      '(prefers-reduced-motion: reduce)',
    )
    this.reducedMotion.addEventListener('change', this.onReducedMotion)
    this.observer = new ResizeObserver(() => this.resize())
  }
  static async create(
    host: HTMLElement,
    options: Partial<SceneOptions> = {},
  ): Promise<AvatarScene> {
    const scene = new AvatarScene(host, {
      capacity: 2,
      dimListeners: true,
      ...options,
    })
    await scene.app.init({
      autoStart: false,
      width: Math.max(1, host.clientWidth),
      height: Math.max(1, host.clientHeight),
      canvas: host.ownerDocument.createElement('canvas'),
      preference: 'webgl',
      preserveDrawingBuffer: true,
      backgroundAlpha: 0,
      autoDensity: true,
      resolution: Math.min(
        host.ownerDocument.defaultView?.devicePixelRatio ?? 1,
        2,
      ),
    })
    scene.app.stage.sortableChildren = true
    scene.app.ticker.add(scene.ease)
    if (scene.viewWindow !== window) scene.app.stage.eventMode = 'none'
    host.append(scene.app.canvas)
    scene.observer.observe(host)
    scene.app.canvas.addEventListener('pointermove', scene.onPointerMove)
    scene.app.canvas.addEventListener('pointerleave', scene.clearFocus)
    scene.resume()
    return scene
  }
  private resize(): void {
    if (!this.disposed) {
      this.app.renderer.resize(
        Math.max(1, this.host.clientWidth),
        Math.max(1, this.host.clientHeight),
      )
      this.layout(this.order)
    }
  }
  layout(ids: readonly string[]): void {
    this.order = [...ids]
    const count = Math.max(1, this.order.length || this.instances.size)
    for (const [id, instance] of this.instances) {
      const { view: model, width, height } = instance.avatar
      const index = Math.max(
        0,
        this.order.length
          ? this.order.indexOf(id)
          : [...this.instances.keys()].indexOf(id),
      )
      const slot = this.slots.get(id)
      const slotWidth = slot?.width ?? this.app.screen.width / count
      const slotHeight = slot?.height ?? this.app.screen.height
      instance.root.position.set(
        slot ? slot.x + slot.width / 2 : slotWidth * (index + 0.5),
        slot ? slot.y + slot.height : this.app.screen.height,
      )
      // Fit stable model dimensions, so animation never changes the framing.
      const factor =
        Math.min(
          slotWidth / Math.max(1, width),
          slotHeight / Math.max(1, height),
        ) * (slot ? 0.96 : 0.9)
      instance.root.visible = true
      instance.root.scale.set(1)
      model.scale.set(factor)
      model.position.set((-width * factor) / 2, -height * factor)
    }
  }

  async setModel(id: string, modelPackage: ModelPackage): Promise<void> {
    if (this.disposed) throw new Error('Scene has been disposed')
    if (!this.instances.has(id) && this.instances.size >= this.options.capacity)
      throw new Error(`At most ${this.options.capacity} avatars can be displayed`)
    const revision = (this.revisions.get(id) ?? 0) + 1
    this.revisions.set(id, revision)
    const choices = await avatarFormats.choices(modelPackage)
    const avatar = await avatarFormats.create(modelPackage, {
      ticker: this.app.ticker,
      loadLive2D: engine,
    })
    // Live2D's Automator starts its supplied ticker when attaching a model.
    // In a foreign document, only that window's frame callback drives the ticker.
    if (this.viewWindow !== window) this.app.stop()
    avatar.setReducedMotion?.(this.reducedMotion.matches)
    const model = avatar.view
    const release = () => avatar.destroy()
    if (this.disposed || this.revisions.get(id) !== revision) {
      release()
      return
    }
    const root = new Container()
    root.addChild(model)
    this.instances.get(id)?.dispose()
    this.app.stage.addChild(root)
    this.instances.set(id, {
      avatar,
      root,
      stateId: null,
      motionId: null,
      choices,
      commands: Promise.resolve(),
      dispose: () => {
        release()
        root.destroy({ children: true })
      },
    })
    this.layout(this.order)
  }

  private select(
    id: string,
    channel: 'stateId' | 'motionId',
    value: string | null,
    replay = false,
  ): Promise<void> {
    const instance = this.instances.get(id)
    if (!instance) return Promise.reject(new Error('Avatar is not displayed'))
    // Serialize preview/apply/reset so a slow load cannot undo a later selection.
    const command = instance.commands
      .catch(() => {})
      .then(async () => {
        if (
          this.instances.get(id) !== instance ||
          (!replay && instance[channel] === value)
        )
          return
        const choices =
          channel === 'stateId'
            ? instance.choices.expressions
            : instance.choices.motions
        if (value !== null && !choices.some((option) => option.id === value))
          throw new Error('Avatar choice is unavailable')
        if (channel === 'stateId') await instance.avatar.setExpression?.(value)
        else await instance.avatar.setMotion?.(value)
        instance[channel] = value
      })
    instance.commands = command
    return command
  }
  setState(id: string, stateId: string | null): Promise<void> {
    return this.select(id, 'stateId', stateId)
  }
  setMotion(id: string, motionId: string | null): Promise<void> {
    return this.select(id, 'motionId', motionId)
  }

  playMotion(id: string, motionId: string): Promise<void> {
    return this.select(id, 'motionId', motionId, true)
  }
  setTransform(id: string, transform: Transform): void {
    const root = this.instances.get(id)?.root
    if (!root) throw new Error('Avatar is not displayed')
    if (transform.x !== undefined) root.x = transform.x
    if (transform.y !== undefined) root.y = transform.y
    if (transform.scale !== undefined) root.scale.set(transform.scale)
    if (transform.rotation !== undefined) root.rotation = transform.rotation
    if (transform.zIndex !== undefined) root.zIndex = transform.zIndex
  }
  removeAvatar(id: string): void {
    this.revisions.set(id, (this.revisions.get(id) ?? 0) + 1)
    this.instances.get(id)?.dispose()
    this.instances.delete(id)
    this.slots.delete(id)
  }
  has(id: string): boolean {
    return this.instances.has(id)
  }
  dispose(): void {
    this.disposed = true
    this.pause()
    this.observer.disconnect()
    this.reducedMotion.removeEventListener('change', this.onReducedMotion)
    this.app.canvas.removeEventListener('pointermove', this.onPointerMove)
    this.app.canvas.removeEventListener('pointerleave', this.clearFocus)
    this.instances.forEach((instance) => instance.dispose())
    this.instances.clear()
    // Other scenes may still use Pixi global pools (e.g. the reader while PiP closes).
    this.app.destroy({ removeView: true, releaseGlobalResources: false })
  }
}
