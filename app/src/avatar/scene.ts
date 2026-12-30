// Register mesh and graphics rendering before Application.init (an image's
// effects need both); model adapters are loaded lazily.
// backstage canvas place avatar in 'free' placement
// stage mode place avatar in 'slots' placement
import 'pixi.js/mesh'
import 'pixi.js/graphics'
import {
  Application,
  Color,
  ColorMatrixFilter,
  Container,
  defaultFilterVert,
  extensions,
  Filter,
  type Ticker,
} from 'pixi.js'
import type {
  AvatarChoices,
  AvatarInstance,
} from 'untitled-pixi-live2d-engine/avatar'
import type { ModelPackage } from 'untitled-pixi-live2d-engine/import'
import { hasStateLayers } from '../image/adapter'
import { BackgroundView } from '../image/backgrounds'
import type { BackgroundName } from '../image/states'
import { avatarFormats } from './formats'
import { isPoseable, type Capabilities, type Pose, type PoseLayout } from './pose'

/** How far a listener is dimmed: to brightness .63 and saturation .7. */
const DIM = { brightness: 0.37, saturation: 0.3 } as const

interface Instance {
  avatar: AvatarInstance
  root: Container
  /** Only a picture on a base pivots independently of its root. */
  hasBase?: boolean
  silhouette?: { color: string; filter: Filter }
  /** The visible drawing at scale 1, measured when the model was created. */
  drawing: Drawing
  stateId: string | null
  motionId: string | null
  choices: AvatarChoices
  commands: Promise<void>
  dispose(): void
}
// Filter only the model. Its base and the floor shadow are siblings. Pixi
// may lend a texture larger than the drawing, so normalise to the used frame.
const silhouetteFragment = `
  in vec2 vTextureCoord;
  out vec4 finalColor;
  uniform sampler2D uTexture;
  uniform highp vec4 uInputSize;
  uniform highp vec4 uOutputFrame;
  uniform vec3 uColor;
  void main() {
    float alpha = texture(uTexture, vTextureCoord).a;
    float y = vTextureCoord.y * uInputSize.y / uOutputFrame.w;
    vec3 top = mix(uColor, vec3(1.0, 0.977, 0.93), 0.18);
    vec3 ink = vec3(0.141, 0.286, 0.333);
    vec3 color = mix(top, ink, smoothstep(0.0, 1.0, y));
    finalColor = vec4(color * alpha, alpha);
  }
`

function silhouette(instance: Instance, color?: string) {
  const previous = instance.silhouette
  if (previous?.color === color) return
  const { view } = instance.avatar
  const filters = (view.filters ?? []).filter(f => f !== previous?.filter)
  previous?.filter.destroy()
  instance.silhouette = undefined
  if (color) {
    const filter = Filter.from({
      gl: { vertex: defaultFilterVert, fragment: silhouetteFragment },
      resolution: 'inherit',
      clipToViewport: false,
      resources: {
        silhouetteUniforms: {
          uColor: { type: 'vec3<f32>', value: new Color(color).toRgbArray() },
        },
      },
    })
    instance.silhouette = { color, filter }
    filters.push(filter)
  }
  view.filters = filters.length ? filters : null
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
export async function engine(): Promise<typeof import('untitled-pixi-live2d-engine')> {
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
  /**
   * 'slots': the scene fits each model into its slot (the reader's stage).
   * 'free': the owner places each figure (backstage): a figure layer that
   * survives model switches holds the model layer, which `fit` and `pose`
   * size and move.
   */
  placement: 'slots' | 'free'
}
/** A model's visible drawing, in its own coordinates at scale 1. */
export interface Drawing {
  x: number
  y: number
  width: number
  height: number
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
  // Listener dimming (FRONTEND_DESIGN_V2 §3.6, UI_IMPLEMENTATION_V2 "Playback
  // controls"): both portraits stay on stage at full opacity; one that does
  // not speak is set to brightness(.63) saturate(.7), easing over a few frames.
  private dimming = new Map<string, number>()
  private dimFilters = new Map<string, ColorMatrixFilter>()
  private ease = (): void => {
    for (const [id, instance] of this.instances) {
      const slot = this.slots.get(id)
      const target = this.options.dimListeners && slot && !slot.speaking ? 1 : 0
      const now = this.dimming.get(id) ?? target
      const next =
        this.reducedMotion.matches || Math.abs(target - now) < 0.01
          ? target
          : now + (target - now) * 0.18
      if (next === now && this.dimming.has(id)) continue
      this.dimming.set(id, next)
      if (next === 0) {
        instance.root.filters = null
        continue
      }
      let filter = this.dimFilters.get(id)
      if (!filter) {
        filter = new ColorMatrixFilter()
        this.dimFilters.set(id, filter)
      }
      filter.reset()
      filter.brightness(1 - DIM.brightness * next, false)
      filter.saturate(-DIM.saturation * next, true)
      instance.root.filters = [filter]
    }
  }
  // The stage's backgrounds (the engine's WhoSaysWhatDoc, "Psychological
  // states for image avatars"): each picture's expression background, behind
  // its slot and under every model, fading out around it (image/backgrounds.ts).
  private backgroundLayer = new Container()
  private backgrounds = new Map<string, BackgroundView>()
  private drawBackgrounds = (ticker: Ticker): void => {
    for (const [id, instance] of this.instances) {
      const { avatar, root } = instance
      const name = hasStateLayers(avatar) ? avatar.background : undefined
      let view = this.backgrounds.get(id)
      if (!name && !view) continue
      if (!view) {
        view = new BackgroundView(hasStateLayers(avatar) ? avatar.picture : undefined)
        this.backgrounds.set(id, view)
        this.backgroundLayer.addChild(view)
      }
      const factor = avatar.view.scale.x
      view.still = this.reducedMotion.matches
      view.set(name ?? null)
      view.size(avatar.width * factor, avatar.height * factor)
      view.position.set(root.x, root.y - (avatar.height * factor) / 2)
      view.visible = !!name && root.visible
      view.update(ticker.deltaMS)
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
      placement: 'slots',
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
    if (scene.options.placement === 'slots') {
      scene.backgroundLayer.zIndex = -100000
      scene.app.stage.addChild(scene.backgroundLayer)
      scene.app.ticker.add(scene.drawBackgrounds)
    }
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
    if (this.options.placement === 'free') return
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
    const bounds = model.getLocalBounds()
    const drawing = {
      x: bounds.x,
      y: bounds.y,
      width: Math.max(1, bounds.width),
      height: Math.max(1, bounds.height),
    }
    const root = new Container()
    root.addChild(model)
    // The old model's background holds its picture, which goes with it.
    this.dropBackground(id)
    this.instances.get(id)?.dispose()
    if (this.options.placement === 'free') {
      // Hidden until the owner fits it, so it never flashes at full size.
      root.visible = false
      let figure = this.figures.get(id)
      if (!figure) {
        figure = new Container()
        this.figures.set(id, figure)
        this.app.stage.addChild(figure)
      }
      figure.addChild(root)
    } else this.app.stage.addChild(root)
    // A new root starts undimmed; the next frame dims it if it listens.
    this.dimming.delete(id)
    const instance: Instance = {
      avatar,
      root,
      drawing,
      stateId: null,
      motionId: null,
      choices,
      commands: Promise.resolve(),
      dispose: () => {
        silhouette(instance)
        release()
        root.destroy({ children: true })
      },
    }
    this.instances.set(id, instance)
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
  private dropBackground(id: string): void {
    this.backgrounds.get(id)?.destroy({ children: true })
    this.backgrounds.delete(id)
  }
  removeAvatar(id: string): void {
    this.revisions.set(id, (this.revisions.get(id) ?? 0) + 1)
    this.dropBackground(id)
    this.instances.get(id)?.dispose()
    this.instances.delete(id)
    this.slots.delete(id)
    this.dimming.delete(id)
    this.dimFilters.get(id)?.destroy()
    this.dimFilters.delete(id)
    this.figures.get(id)?.destroy({ children: true })
    this.figures.delete(id)
  }

  // Free placement (backstage): the owner sizes and moves each figure.
  private figures = new Map<string, Container>()
  /** The scene's root, for things drawn around the figures. */
  get stage(): Container {
    return this.app.stage
  }
  get ticker(): Ticker {
    return this.app.ticker
  }
  get size(): { width: number; height: number } {
    return { width: this.app.screen.width, height: this.app.screen.height }
  }
  /** A figure's outer layer: position and depth, shadow; kept across switches. */
  figure(id: string): Container | undefined {
    return this.figures.get(id)
  }
  drawing(id: string): Drawing | undefined {
    return this.instances.get(id)?.drawing
  }
  /** The expressions and motions a figure's model offers. */
  choices(id: string): AvatarChoices | undefined {
    return this.instances.get(id)?.choices
  }
  /**
   * The background of the expression a figure's picture shows now, for the
   * owner to draw (on the reader's stage the scene draws it itself).
   */
  background(id: string): BackgroundName | undefined {
    const avatar = this.instances.get(id)?.avatar
    return avatar && hasStateLayers(avatar) ? avatar.background : undefined
  }
  /** Mouth and bounce while a figure says a line. */
  speak(id: string, speaking: boolean): void {
    this.instances.get(id)?.avatar.setSpeaking?.(speaking)
  }
  /** Fit to the floor. Optional layers share the model's pose and lifetime. */
  fit(
    id: string,
    scale: number,
    height: number,
    base?: { back: Container; front: Container; imageY: number },
  ): void {
    const instance = this.instances.get(id)
    if (!instance) return
    const { drawing, root } = instance
    const view = instance.avatar.view
    if (base && base.back.parent !== root) {
      root.addChildAt(base.back, 0)
      root.addChild(base.front)
    }
    // Pivot at the visible hem, even with transparent padding below it.
    // Removing the base restores the original view on the same frame.
    if (base || instance.hasBase) {
      view.pivot.y = base && scale > 0 ? drawing.y + (height + base.imageY) / scale : 0
      view.skew.x = 0
      instance.hasBase = !!base
    }
    view.scale.set(scale)
    view.position.set(
      -(drawing.x + drawing.width / 2) * scale,
      base ? base.imageY : -drawing.y * scale - height,
    )
    instance.root.visible = true
  }
  /**
   * A figure's pose this frame (avatar/pose.ts). The outer layer, the same
   * for every model, moves the model layer as one piece about the feet:
   * lift, lean, squash (the width keeps the volume), facing, fade. A model
   * with an inner layer then moves its own parts.
   */
  pose(id: string, pose: Pose, color = '#2f556b'): PoseLayout | undefined {
    const instance = this.instances.get(id)
    if (!instance) return
    const { root, avatar } = instance
    root.y = -pose.lift
    root.rotation = pose.lean
    root.scale.set(pose.flip * (2 - pose.squash), pose.squash)
    root.alpha = pose.fade
    if (instance.hasBase) {
      // Skew the vertical axis only, keeping the whole hem horizontal.
      // Undo the parent's mirror so a screen-right push always goes right.
      const { view } = avatar
      view.skew.x = -(pose.spring?.lean ?? 0) * pose.flip
      view.scale.y = view.scale.x * (1 + (pose.spring?.stretch ?? 0))
    }
    silhouette(instance, pose.view === 'back' ? color : undefined)
    if (!isPoseable(avatar)) return
    const layout = avatar.setPose(pose)
    if (!layout) return
    const sx = avatar.view.scale.x * root.scale.x
    const sy = avatar.view.scale.y * root.scale.y
    return {
      width: layout.width * Math.abs(sx),
      height: layout.height * sy,
      headX: layout.headX * sx,
      ...(layout.desk && { desk: { ...layout.desk, edge: layout.desk.edge * sy } }),
    }
  }
  /** What a figure's model can show (its inner layer); none without one. */
  capabilities(id: string): Capabilities | undefined {
    const avatar = this.instances.get(id)?.avatar
    if (!avatar || !isPoseable(avatar)) return undefined
    return { poses: avatar.poses, views: avatar.views, faces: avatar.faces }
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
