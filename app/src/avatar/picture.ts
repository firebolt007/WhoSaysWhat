import {
  autoDetectRenderer,
  Container,
  Rectangle,
  Ticker,
  type Renderer,
} from 'pixi.js'
import { avatarFormats } from './formats'
import { classifyFraming, type Framing } from './framing'
// scene.ts registers mesh rendering and loads the Live2D runtime.
import { engine } from './scene'
import type { ModelPackage } from './types'

// Pictures of models for page elements, drawn off screen in one small hidden
// renderer shared by every model and the chibi (a page may hold only a few
// WebGL canvases). A model is drawn once in its default pose: at import, or
// when the library finds a model without its picture.

const THUMBNAIL = 128
/** The frame read for framing is scaled down to this size. */
const MASK = 96
/** Frames to let a model settle (physics, first animation frames). */
const SETTLE = 12

let shared: Promise<Renderer> | undefined
export function pictureRenderer(): Promise<Renderer> {
  return (shared ??= autoDetectRenderer({
    width: THUMBNAIL,
    height: THUMBNAIL,
    backgroundAlpha: 0,
    preference: 'webgl',
  }).catch((error) => {
    shared = undefined
    throw error
  }))
}

/** Export a container, cropped to its drawing, as a small PNG data URL. */
export async function thumbnailOf(target: Container): Promise<string> {
  const renderer = await pictureRenderer()
  const bounds = target.getLocalBounds()
  return renderer.extract.base64({
    target,
    resolution: Math.min(
      1,
      THUMBNAIL / Math.max(bounds.width, bounds.height, 1),
    ),
  })
}

/** A model's thumbnail and framing, from one frame of its default pose. */
export async function drawModel(
  data: ModelPackage,
): Promise<{ thumbnail: Blob; framing: Framing }> {
  const renderer = await pictureRenderer()
  const ticker = new Ticker()
  ticker.autoStart = false
  ticker.stop()
  const avatar = await avatarFormats.create(data, {
    ticker,
    loadLive2D: engine,
  })
  const root = new Container()
  root.addChild(avatar.view)
  try {
    let time = performance.now()
    ticker.lastTime = time
    for (let i = 0; i < SETTLE; i++) ticker.update((time += 1000 / 60))
    const thumbnail = await (await fetch(await thumbnailOf(root))).blob()
    // The whole frame, so a cut at its bottom edge can be seen.
    const { pixels, width, height } = renderer.extract.pixels({
      target: root,
      frame: new Rectangle(0, 0, avatar.width, avatar.height),
      resolution: Math.min(1, MASK / Math.max(avatar.width, avatar.height, 1)),
    })
    return {
      thumbnail,
      framing: classifyFraming({ data: pixels, width, height }),
    }
  } finally {
    root.removeChild(avatar.view)
    avatar.destroy()
    root.destroy()
    ticker.destroy()
  }
}
