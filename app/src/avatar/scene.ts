import {
  Application,
  Container,
  extensions,
  Graphics,
  Sprite,
  Texture,
} from 'pixi.js'
import type { Live2DModel } from 'untitled-pixi-live2d-engine'
import { PNGTuberModel } from 'untitled-pixi-live2d-engine/pngtuber'
import { toBrowserFiles } from 'untitled-pixi-live2d-engine/import'
import type { ModelPackage } from 'untitled-pixi-live2d-engine/import'

type ModelObject = Live2DModel | PNGTuberModel | Sprite
interface Instance {
  model: ModelObject
  root: Container
  clip?: Graphics
  package: ModelPackage
  width: number
  height: number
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

/** Pixi scene only. Collection/line identities belong to the controller. */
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
    for (const { model, package: data } of this.instances.values()) {
      if (data.kind !== 'image')
        (model as Live2DModel | PNGTuberModel).focus(x, y)
    }
  }
  trackPointer(event: PointerEvent): void {
    this.onPointerMove(event)
  }
  resetPointer(): void {
    this.clearFocus()
  }
  private clearFocus = (): void => {
    for (const { model, package: data } of this.instances.values()) {
      if (model instanceof PNGTuberModel) model.clearFocus()
      else if (data.kind === 'live2d')
        (model as Live2DModel).internalModel.focusController.focus(0, 0)
    }
  }
  setMouseTracking(enabled: boolean): void {
    this.mouseTracking = enabled
    if (!enabled) this.clearFocus()
  }
  supportsMouseTracking(id: string): boolean {
    const instance = this.instances.get(id)
    return instance?.model instanceof PNGTuberModel
      ? instance.model.supportsMouseTracking
      : instance?.package.kind === 'live2d'
  }
  private revisions = new Map<string, number>()
  private order: string[] = []
  private slots = new Map<
    string,
    { x: number; y: number; width: number; height: number; speaking: boolean }
  >()
  private elapsed = 0
  private animate = (): void => {
    if (
      this.host.ownerDocument.defaultView?.matchMedia(
        '(prefers-reduced-motion: reduce)',
      ).matches
    )
      return
    this.elapsed += this.app.ticker.deltaMS
    for (const [id, instance] of this.instances) {
      const slot = this.slots.get(id)
      if (slot && instance.package.kind === 'image')
        instance.root.y =
          slot.y + slot.height + Math.sin(this.elapsed / 700) * 2
    }
  }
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
    const model = this.instances.get(id)?.model
    if (model instanceof PNGTuberModel) model.setSpeaking(slot.speaking)
  }
  async snapshot(id: string): Promise<Blob> {
    const instance = this.instances.get(id)
    if (!instance) throw new Error('Avatar is not displayed')
    const bounds = instance.root.getLocalBounds()
    const alpha = instance.root.alpha
    instance.root.alpha = 1
    let data: string
    try {
      data = await this.app.renderer.extract.base64({
        target: instance.root,
        resolution: Math.min(1, 128 / Math.max(bounds.width, bounds.height, 1)),
      })
    } finally {
      instance.root.alpha = alpha
    }
    return (await fetch(data)).blob()
  }
  pause(): void {
    this.app.stop()
  }
  resume(): void {
    this.app.start()
  }
  private constructor(private host: HTMLElement) {
    this.observer = new ResizeObserver(() => this.resize())
  }
  static async create(host: HTMLElement): Promise<AvatarScene> {
    const scene = new AvatarScene(host)
    await scene.app.init({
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
    scene.app.ticker.add(scene.animate)
    host.append(scene.app.canvas)
    scene.observer.observe(host)
    scene.app.canvas.addEventListener('pointermove', scene.onPointerMove)
    scene.app.canvas.addEventListener('pointerleave', scene.clearFocus)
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
        slot ? slot.y + slot.height : this.app.screen.height * 0.95,
      )
      const factor =
        slot && instance.package.kind === 'image'
          ? Math.max(
              slotWidth / Math.max(1, instance.width),
              slotHeight / Math.max(1, instance.height),
            )
          : Math.min(
              slotWidth / Math.max(1, instance.width),
              slotHeight / Math.max(1, instance.height),
            ) * 0.9
      instance.root.alpha = slot && !slot.speaking ? 0.4 : 1
      instance.root.scale.set(1)
      if (slot && instance.package.kind !== 'live2d') {
        if (!instance.clip) {
          instance.clip = new Graphics()
          instance.root.addChild(instance.clip)
          instance.model.mask = instance.clip
        }
        instance.clip
          .clear()
          .roundRect(
            -slotWidth / 2,
            -slotHeight,
            slotWidth,
            slotHeight,
            instance.package.kind === 'image' ? slotWidth / 2 : 28,
          )
          .fill(0xffffff)
      }
      instance.model.scale.set(factor)
      instance.model.position.set(
        (-instance.width * factor) / 2,
        -instance.height * factor,
      )
    }
  }

  async setModel(id: string, modelPackage: ModelPackage): Promise<void> {
    if (this.disposed) throw new Error('Scene has been disposed')
    if (!this.instances.has(id) && this.instances.size >= 2)
      throw new Error('At most two avatars can be displayed')
    const revision = (this.revisions.get(id) ?? 0) + 1
    this.revisions.set(id, revision)
    let model: ModelObject
    let release: () => void
    if (modelPackage.kind === 'live2d') {
      const module = await engine()
      model = await module.Live2DModel.from(toBrowserFiles(modelPackage), {
        ticker: this.app.ticker,
        autoFocus: false,
        textureOptions: { lod: 'single-auto' },
      })
      const live2d = model as Live2DModel
      release = () =>
        live2d.destroy({ children: true, texture: true, baseTexture: true })
    } else if (modelPackage.kind === 'pngtuber') {
      model = await PNGTuberModel.from(modelPackage, {
        ticker: this.app.ticker,
      })
      release = () => model.destroy()
    } else {
      const blob = modelPackage.files.find(
        (file) => file.path === modelPackage.entry,
      )?.blob
      if (!blob) throw new Error('Image package is missing its entry')
      const url = URL.createObjectURL(blob)
      const image = new Image()
      try {
        image.src = url
        await image.decode()
      } finally {
        URL.revokeObjectURL(url)
      }
      const texture = Texture.from(image)
      model = new Sprite(texture)
      release = () => {
        model.destroy()
        texture.destroy(true)
        image.src = ''
      }
    }
    if (this.disposed || this.revisions.get(id) !== revision) {
      release()
      return
    }
    const root = new Container()
    const width =
      model instanceof PNGTuberModel ? model.modelWidth : model.width
    const height =
      model instanceof PNGTuberModel ? model.modelHeight : model.height
    root.addChild(model)
    this.instances.get(id)?.dispose()
    this.app.stage.addChild(root)
    this.instances.set(id, {
      model,
      root,
      width,
      height,
      package: modelPackage,
      dispose: () => {
        release()
        root.destroy({ children: true })
      },
    })
    this.layout(this.order)
  }

  async setState(id: string, stateId: string | null): Promise<void> {
    const instance = this.instances.get(id)
    if (!instance) throw new Error('Avatar is not displayed')
    if (
      stateId !== null &&
      !instance.package.emotions.some((option) => option.id === stateId)
    )
      throw new Error('Expression is unavailable')
    if (instance.model instanceof PNGTuberModel)
      instance.model.setState(stateId)
    else if (instance.package.kind === 'live2d') {
      const model = instance.model as Live2DModel
      if (stateId === null)
        model.internalModel.motionManager.expressionManager?.resetExpression()
      else await model.expression(stateId)
    } else if (stateId !== null)
      throw new Error('Static images do not have expressions')
  }
  /** Compatibility for the standalone preview's earlier API. */
  setEmotion(id: string, stateId: string | null): Promise<void> {
    return this.setState(id, stateId)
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
    this.observer.disconnect()
    this.app.canvas.removeEventListener('pointermove', this.onPointerMove)
    this.app.canvas.removeEventListener('pointerleave', this.clearFocus)
    this.instances.forEach((instance) => instance.dispose())
    this.instances.clear()
    this.app.ticker.remove(this.animate)
    this.app.destroy(true)
  }
}
