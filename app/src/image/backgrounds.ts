import { BlurFilter, ColorMatrixFilter, Container, Graphics, Sprite, Texture } from 'pixi.js'
import type { BackgroundName } from './states'

// The states' backgrounds (効果背景; the engine's WhoSaysWhatDoc,
// "Psychological states for image avatars"), drawn by the app: ported from
// the approved states prototype's background.ts. One drawing for the stage,
// behind a character's slot, and for the backstage, a soft patch behind a
// figure whose face has a background (doc/BACKSTAGE_BEHAVIOUR.md §2.9).
// It is drawn around a reference figure as tall as the prototype's (440 px)
// and scaled to the real one, so its pieces keep their proportions at any
// size; a soft oval fades it out towards the edges, so two characters each
// keep their own.

/** The reference figure's height: the prototype's. */
const REFERENCE = 440
/** Reduced motion: drawn once, as it looks after this long. */
const SETTLED = 1.2

const clamp = (t: number) => Math.min(1, Math.max(0, t))
const ease = (t: number) => {
  const c = clamp(t)
  return c * c * (3 - 2 * c)
}
/** Stable pseudo-random value in 0..1 for a seed. */
const rand = (seed: number) => {
  const v = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return v - Math.floor(v)
}

let softTexture: Texture | undefined
/** Full strength in the middle, fading out to nothing at the edge. */
function soft(): Texture {
  if (softTexture) return softTexture
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const context = canvas.getContext('2d')!
  const gradient = context.createRadialGradient(128, 128, 30, 128, 128, 128)
  gradient.addColorStop(0, 'rgba(255,255,255,1)')
  gradient.addColorStop(0.62, 'rgba(255,255,255,0.9)')
  gradient.addColorStop(1, 'rgba(255,255,255,0)')
  context.fillStyle = gradient
  context.fillRect(0, 0, 256, 256)
  return (softTexture = Texture.from(canvas))
}

type Piece = Container & Record<string, number>

/**
 * A background around a figure. Its origin is the figure's centre; the
 * owner places it there and sets `size` to the figure's drawn size.
 * `texture`: the figure's picture, for the aura of its silhouette.
 */
export class BackgroundView extends Container {
  private kind: BackgroundName | null = null
  private time = 0
  private frame = 0
  private readonly inner = new Container()
  private readonly wash = new Graphics()
  private readonly aura?: Sprite
  private readonly auraColour = new ColorMatrixFilter()
  private readonly items = new Container()
  private readonly art = new Graphics()
  private readonly fogBlur = new BlurFilter({ strength: 18, quality: 3 })
  private readonly softMask = new Sprite(soft())
  /** The reference figure, centred on the origin. */
  private figure = { x: 0, y: 0, width: 1, height: REFERENCE }
  /** Reduced motion: a still background. */
  still = false

  constructor(private readonly texture?: Texture) {
    super()
    this.eventMode = 'none'
    if (texture) {
      // The figure's own silhouette, flat-coloured and blurred, just behind it.
      this.aura = new Sprite(texture)
      this.aura.anchor.set(0.5)
      this.aura.filters = [this.auraColour, new BlurFilter({ strength: 12, quality: 3 })]
      this.aura.visible = false
    }
    this.softMask.anchor.set(0.5)
    this.inner.addChild(this.wash, ...(this.aura ? [this.aura] : []), this.items, this.art, this.softMask)
    this.inner.mask = this.softMask
    this.addChild(this.inner)
    this.visible = false
  }

  get shown(): BackgroundName | null {
    return this.kind
  }

  /** The figure's drawn size, in its owner's pixels. */
  size(width: number, height: number): void {
    const referenceWidth = (REFERENCE * Math.max(1, width)) / Math.max(1, height)
    if (Math.abs(referenceWidth - this.figure.width) < 0.5 && this.inner.scale.x === height / REFERENCE) return
    this.figure = { x: -referenceWidth / 2, y: -REFERENCE / 2, width: referenceWidth, height: REFERENCE }
    this.inner.scale.set(Math.max(1, height) / REFERENCE)
    this.softMask.width = referenceWidth * 1.75
    this.softMask.height = REFERENCE * 1.6
    // Pieces placed around the figure are placed again.
    if (this.kind) this.build(this.kind)
  }

  set(name: BackgroundName | null): void {
    if (name === this.kind) return
    this.kind = name
    this.time = 0
    this.frame = 0
    this.visible = name !== null
    this.build(name)
  }

  private build(name: BackgroundName | null): void {
    this.items.removeChildren().forEach((child) => child.destroy())
    this.items.filters = name === 'haze' ? [this.fogBlur] : null
    this.wash.clear()
    this.art.clear()
    if (this.aura) this.aura.visible = name === 'aura'
    if (name === 'flowers') this.buildFlowers()
    if (name === 'bubbles') this.buildBubbles()
    if (name === 'sparkles') this.buildSparkles()
    if (name === 'haze') this.buildFog()
    if (name === 'aura')
      // flat blue-violet, keeping the picture's alpha
      this.auraColour.matrix = [0, 0, 0, 0, 0.29, 0, 0, 0, 0, 0.36, 0, 0, 0, 0, 0.77, 0, 0, 0, 1, 0]
    this.update(0)
  }

  /** The area the soft oval covers, in reference pixels. */
  private get area() {
    const width = this.figure.width * 1.75
    const height = this.figure.height * 1.6
    return { x: -width / 2, y: -height / 2, width, height }
  }

  update(deltaMS: number): void {
    if (!this.kind) return
    const t = this.still ? SETTLED : (this.time += deltaMS / 1000)
    this.frame++
    this.wash.clear()
    this.art.clear()
    const f = this.figure
    const area = this.area
    const fill = (colour: number, alpha: number) =>
      this.wash.rect(area.x, area.y, area.width, area.height).fill({ color: colour, alpha })
    switch (this.kind) {
      case 'flowers': {
        fill(0xfff1f6, 0.5)
        this.items.children.forEach((child, i) => {
          const flower = child as Piece
          const local = t - flower.delay!
          const grow =
            local <= 0 ? 0 : local < 0.18 ? (local / 0.18) * 1.3 : local < 0.3 ? 1.3 - ((local - 0.18) / 0.12) * 0.3 : 1
          flower.scale.set(flower.size! * grow)
          flower.rotation = t * (0.3 + 0.15 * i) * (i % 2 ? 1 : -1)
          flower.pivot.set(Math.sin(t * 1.3 + i * 2) * 3, Math.sin(t * 1.9 + i) * 5)
        })
        break
      }
      case 'focusLines': {
        fill(0xffffff, 0.9)
        // Lines snap in from outside and flicker (a new set every 3 frames), like hand-drawn 集中線.
        const seed = this.still ? 0 : Math.floor(this.frame / 3)
        const reach = Math.max(f.width, f.height)
        const inner = reach * (0.42 + 0.6 * (1 - ease(t / 0.12)))
        this.drawFocusLines(seed, inner, 0x262b36, 0.55, 80)
        break
      }
      case 'lightning': {
        const dark = ease(t / 0.18)
        fill(0x252c3b, 0.88 * dark)
        if (t < 0.16) fill(0xffffff, 0.95 * (1 - t / 0.16)) // white flash
        const on = t < 0.06 || (t > 0.11 && t < 0.2) || t > 0.26 // the bolt flickers, then stays
        if (on) {
          this.drawBolt(0.2, 0.08, 0.36, 0.92, 7)
          this.drawBolt(0.82, 0.04, 0.66, 0.84, 11)
        }
        break
      }
      case 'heat': {
        fill(0x6e1218, 0.52 + 0.14 * Math.sin(t * 7))
        // Heat rising: wavy strokes drifting upward.
        for (let i = 0; i < 9; i++) {
          const x0 = f.x + (i / 8) * f.width * 1.1 - f.width * 0.05
          const span = f.height * 0.6
          const y0 = f.y + f.height - ((t * 70 + rand(i) * span) % span) - span * 0.2
          this.art.moveTo(x0, y0)
          for (let k = 1; k <= 6; k++) this.art.lineTo(x0 + Math.sin(k * 1.3 + t * 6 + i) * 6, y0 - k * 12)
        }
        this.art.stroke({ color: 0xff6a3d, width: 3, alpha: 0.4, cap: 'round' })
        break
      }
      case 'haze': {
        fill(0xf2f2f2, 0.6)
        this.items.children.forEach((child, i) => {
          const blob = child as Piece
          blob.position.set(blob.baseX! + Math.sin(t * 0.35 + i * 1.7) * 26, blob.baseY! + Math.cos(t * 0.27 + i) * 12)
        })
        break
      }
      case 'pale':
        fill(0xe8ecf2, 0.95)
        break
      case 'coldLines': {
        fill(0xdce8f6, 0.8)
        // Thin, wavy, trembling cold lines.
        for (let i = 0; i < 28; i++) {
          const x = f.x - f.width * 0.2 + (i / 27) * f.width * 1.4 + Math.sin(t * 38 + i * 2.1) * 1.2
          const top = f.y - 20 + rand(i) * 40
          const bottom = f.y + f.height * (0.55 + rand(i + 50) * 0.4)
          this.art.moveTo(x, top)
          for (let y = top; y <= bottom; y += 14) this.art.lineTo(x + Math.sin(y * 0.05 + i) * 3, y)
        }
        this.art.stroke({ color: 0x5c90d6, width: 1.5, alpha: 0.5 })
        break
      }
      case 'gloomLines': {
        fill(0x8995aa, 0.55 * ease(t / 0.8))
        // Straight dark-blue lines hanging from the top, strongest at the top and fading down.
        const top = f.y - f.height * 0.1
        for (let i = 0; i < 34; i++) {
          const x = f.x - f.width * 0.25 + (i / 33) * f.width * 1.5 + (rand(i) - 0.5) * 6
          const length = f.height * (0.35 + rand(i + 9) * 0.35) * ease(t / 0.5)
          for (let k = 0; k < 6; k++) {
            this.art.moveTo(x, top + (length * k) / 6).lineTo(x, top + (length * (k + 1)) / 6)
            this.art.stroke({ color: 0x24375f, width: 2, alpha: 0.6 * (1 - k / 6) })
          }
        }
        break
      }
      case 'bubbles': {
        fill(0xffe6ef, 0.55)
        this.items.children.forEach((child, i) => {
          const bubble = child as Piece
          const span = f.height * 1.2
          const travelled = (t * bubble.speed! + bubble.phase! * span) % span
          bubble.position.set(bubble.baseX! + Math.sin(t * 1.2 + i) * 8, f.y + f.height * 1.05 - travelled)
          bubble.alpha = Math.min(1, travelled / 40) * Math.min(1, (span - travelled) / 60)
        })
        break
      }
      case 'grey':
        fill(0xcfcfcf, 0.78)
        break
      case 'sparkles': {
        fill(0xfff6da, 0.55)
        this.items.children.forEach((child, i) => {
          const star = child as Piece
          const twinkle = this.still ? 0.8 : Math.max(0, Math.sin(t * 2.6 + star.phase!)) ** 2
          star.scale.set(star.size! * twinkle)
          star.rotation = 0.3 * Math.sin(t + i)
        })
        break
      }
      case 'aura': {
        fill(0xe9ecf6, 0.55)
        this.drawFocusLines(7, Math.max(f.width, f.height) * 0.5, 0x1d2747, 0.42, 64) // steady, darker, no flicker
        if (this.aura) {
          const pulse = 0.5 + 0.5 * Math.sin(t * 3)
          this.aura.alpha = ease(t / 0.6) * (0.5 + 0.25 * pulse)
          this.aura.scale.set((f.width / this.aura.texture.width) * (1.05 + 0.025 * pulse))
        }
        break
      }
    }
  }

  private drawFocusLines(seed: number, inner: number, colour: number, alpha: number, count: number): void {
    const outer = Math.hypot(this.area.width, this.area.height)
    for (let i = 0; i < count; i++) {
      const angle = rand(seed * 101 + i) * Math.PI * 2
      const reach = inner * (1 + rand(seed * 37 + i) * 0.45)
      const width = 2 + rand(seed * 53 + i) * 6
      const spread = width / outer
      this.art
        .moveTo(Math.cos(angle) * reach, Math.sin(angle) * reach)
        .lineTo(Math.cos(angle - spread) * outer, Math.sin(angle - spread) * outer)
        .lineTo(Math.cos(angle + spread) * outer, Math.sin(angle + spread) * outer)
        .closePath()
    }
    this.art.fill({ color: colour, alpha })
  }

  /**
   * A jagged lightning bolt between two points given as shares of the
   * prototype's stage around the figure (480 × 560 around 360 × 440), so it
   * stays near the figure and out of a neighbour's slot.
   */
  private drawBolt(x0: number, y0: number, x1: number, y1: number, seed: number): void {
    const f = this.figure
    const x = f.x - f.width / 6
    const y = f.y - (f.height * 3) / 22
    const width = (f.width * 4) / 3
    const height = (f.height * 14) / 11
    const points: number[] = []
    const steps = 6
    for (let k = 0; k <= steps; k++) {
      const p = k / steps
      const jag = k === 0 || k === steps ? 0 : (k % 2 ? 1 : -1) * (14 + rand(seed + k) * 14)
      points.push(x + width * (x0 + (x1 - x0) * p) + jag, y + height * (y0 + (y1 - y0) * p))
    }
    // a thick pale core with a glow
    this.art.poly(points, false).stroke({ color: 0xfff6c8, width: 16, alpha: 0.25, join: 'miter' })
    this.art.poly(points, false).stroke({ color: 0xffffff, width: 6, alpha: 0.95, join: 'miter' })
  }

  private buildFlowers(): void {
    const f = this.figure
    // A few small pink blossoms at hand-picked, uneven spots (angle in turns, distance, delay, size).
    const spots = [
      [0.08, 0.95, 0.0, 0.75],
      [0.31, 1.08, 0.35, 0.55],
      [0.47, 0.82, 0.15, 0.65],
      [0.66, 1.02, 0.5, 0.6],
      [0.86, 0.9, 0.25, 0.7],
    ] as const
    for (const [turn, distance, delay, size] of spots) {
      const angle = -Math.PI / 2 + turn * Math.PI * 2
      const flower = new Graphics()
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2
        flower.circle(Math.cos(a) * 11, Math.sin(a) * 11, 9)
      }
      flower.fill(0xf7a8c4).stroke({ color: 0xc77a96, width: 2 })
      flower.circle(0, 0, 5).fill(0xfff2b3)
      flower.position.set(
        Math.cos(angle) * f.width * 0.56 * distance,
        Math.sin(angle) * f.height * 0.52 * distance,
      )
      Object.assign(flower, { delay, size: size * 1.15 })
      this.items.addChild(flower)
    }
  }

  private buildBubbles(): void {
    const f = this.figure
    for (let i = 0; i < 11; i++) {
      const radius = 7 + rand(i + 3) * 11
      const bubble = new Graphics()
        .circle(0, 0, radius)
        .fill({ color: 0xffc4da, alpha: 0.28 })
        .stroke({ color: 0xf28fb5, width: 1.5, alpha: 0.7 })
      bubble.arc(0, 0, radius * 0.65, -2.5, -1.6).stroke({ color: 0xffffff, width: 2, alpha: 0.9 })
      Object.assign(bubble, {
        baseX: f.x - f.width * 0.15 + rand(i + 20) * f.width * 1.3,
        speed: 18 + rand(i + 40) * 22,
        phase: rand(i + 60),
      })
      this.items.addChild(bubble)
    }
  }

  private buildSparkles(): void {
    const f = this.figure
    for (let i = 0; i < 12; i++) {
      const star = new Graphics()
      const r = 18
      const n = 4
      star.moveTo(0, -r).lineTo(n, -n).lineTo(r, 0).lineTo(n, n).lineTo(0, r).lineTo(-n, n).lineTo(-r, 0).lineTo(-n, -n).closePath()
      star.fill(0xffe27a).stroke({ color: 0xffffff, width: 1.5 })
      // around the figure, not on it: an oval ring with some spread
      const angle = rand(i + 5) * Math.PI * 2
      const distance = 0.62 + rand(i + 15) * 0.35
      star.position.set(
        Math.cos(angle) * f.width * 0.55 * distance,
        Math.sin(angle) * f.height * 0.5 * distance,
      )
      Object.assign(star, { phase: rand(i + 25) * Math.PI * 2, size: 0.7 + rand(i + 35) * 0.8 })
      this.items.addChild(star)
    }
  }

  private buildFog(): void {
    const f = this.figure
    for (let i = 0; i < 6; i++) {
      const blob = new Graphics().circle(0, 0, 40 + rand(i + 2) * 45).fill({ color: 0xa9adb5, alpha: 0.4 })
      const angle = rand(i + 8) * Math.PI * 2
      Object.assign(blob, {
        baseX: Math.cos(angle) * f.width * 0.45,
        baseY: Math.sin(angle) * f.height * 0.4 - f.height * 0.1,
      })
      this.items.addChild(blob)
    }
  }
}
