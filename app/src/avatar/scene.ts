import { Application, Container, extensions, Sprite, Texture } from 'pixi.js'
import type { Live2DModel } from 'untitled-pixi-live2d-engine'
import { PNGTuberModel } from 'untitled-pixi-live2d-engine/pngtuber'
import { toBrowserFiles } from 'untitled-pixi-live2d-engine/import'
import type { ModelPackage } from 'untitled-pixi-live2d-engine/import'

type ModelObject = Live2DModel | PNGTuberModel | Sprite
interface Instance {
  model: ModelObject
  root: Container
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
  private constructor(private host: HTMLElement) {
    this.observer = new ResizeObserver(() => this.resize())
  }
  static async create(host: HTMLElement): Promise<AvatarScene> {
    await engine()
    const scene = new AvatarScene(host)
    await scene.app.init({
      width: Math.max(1, host.clientWidth),
      height: Math.max(1, host.clientHeight),
      preference: 'webgl',
      preserveDrawingBuffer: true,
      backgroundAlpha: 0,
      autoDensity: true,
      resolution: Math.min(devicePixelRatio, 2),
    })
    scene.app.stage.sortableChildren = true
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
      const slotWidth = this.app.screen.width / count
      instance.root.position.set(
        slotWidth * (index + 0.5),
        this.app.screen.height * 0.95,
      )
      const factor =
        Math.min(
          slotWidth / Math.max(1, instance.width),
          this.app.screen.height / Math.max(1, instance.height),
        ) * 0.9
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
        root.destroy()
      },
    })
    this.layout(this.order)
  }

  async setEmotion(id: string, emotion: string | null): Promise<void> {
    const instance = this.instances.get(id)
    if (!instance) throw new Error('Avatar is not displayed')
    if (
      emotion !== null &&
      !instance.package.emotions.some((option) => option.id === emotion)
    )
      throw new Error('Expression is unavailable')
    if (instance.model instanceof PNGTuberModel)
      instance.model.setState(emotion)
    else if (instance.package.kind === 'live2d') {
      const model = instance.model as Live2DModel
      if (emotion === null)
        model.internalModel.motionManager.expressionManager?.resetExpression()
      else await model.expression(emotion)
    } else if (emotion !== null)
      throw new Error('Static images do not have expressions')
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
    this.app.destroy(true)
  }
}
