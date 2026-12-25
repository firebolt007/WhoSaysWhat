import { Container, Graphics, Sprite, Text, type Texture } from 'pixi.js'
import { heartbeat, nagBeat } from 'untitled-pixi-live2d-engine/image'
import type { SymbolName } from './states'

// The states' symbols (漫符; the engine's WhoSaysWhatDoc, "Psychological
// states for image avatars"), drawn by the app: ported from the approved
// states prototype's markers.ts. One drawing for the stage, where a symbol
// sits inside the picture, and for the backstage, where a figure's face
// shows it beside the head (doc/BACKSTAGE_BEHAVIOUR.md §2.9). A symbol is
// drawn in a 100-unit box around its origin; its owner places and scales it.
// The heart pops on the engine's heartbeat and the nagging scribble on its
// beats (each counted from when the symbol was set).

const ink = 0x1d2433
const clamp = (t: number) => Math.min(1, Math.max(0, t))
const ease = (t: number) => {
  const c = clamp(t)
  return c * c * (3 - 2 * c)
}
/** Pops in: grows past its size, then settles, in 0.3 s. */
const pop = (t: number) => (t >= 0.3 ? 1 : t < 0.18 ? (t / 0.18) * 1.3 : 1.3 - ((t - 0.18) / 0.12) * 0.3)
/** Stable pseudo-random value in 0..1 for a seed. */
const rand = (seed: number) => {
  const v = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return v - Math.floor(v)
}
const glyph = (text: string, size: number, fill = ink) =>
  new Text({
    text,
    anchor: 0.5,
    style: { fontFamily: 'Georgia, serif', fontWeight: '900', fontSize: size, fill },
  })
/** With reduced motion a symbol is drawn once, as it looks once it has settled. */
const SETTLED = 0.6

/** Every symbol but `shockLines`, which covers the figure itself (`ShockLines`). */
export class SymbolView extends Container {
  private kind: SymbolName | null = null
  private time = 0
  private lastBeat = -2
  private readonly body = new Container()
  /** Reduced motion: a still symbol. */
  still = false

  constructor() {
    super()
    this.eventMode = 'none'
    this.addChild(this.body)
  }

  get shown(): SymbolName | null {
    return this.kind
  }

  set(name: SymbolName | null): void {
    if (name === this.kind) return
    this.kind = name === 'shockLines' ? null : name
    this.time = 0
    this.lastBeat = -2
    this.body.removeChildren().forEach((child) => child.destroy())
    switch (this.kind) {
      case 'exclaim':
        this.body.addChild(glyph('!', 120))
        break
      case 'question':
        this.body.addChild(glyph('?', 110))
        break
      case 'dots':
        for (let i = 0; i < 3; i++) this.body.addChild(Object.assign(glyph('•', 60), { x: (i - 1) * 34 }))
        break
      case 'heart':
        this.body.addChild(glyph('♥', 110, 0xe8506b))
        break
      case 'vein': {
        const g = new Graphics()
        for (const r of [0, 90, 180, 270]) {
          const a = (r * Math.PI) / 180
          const c = Math.cos(a)
          const s = Math.sin(a)
          const p = (x: number, y: number) => [(x * c - y * s) * 1.2, (x * s + y * c) * 1.2] as const
          g.moveTo(...p(10, -38)).quadraticCurveTo(...p(10, -10), ...p(38, -10))
        }
        g.stroke({ color: 0xd8333a, width: 10, cap: 'round', join: 'round' })
        this.body.addChild(g)
        break
      }
      case 'scribble': {
        // A speech bubble pointing at the head, with a scribble in it: talking on and on.
        const bubble = new Graphics()
          .moveTo(-30, 18)
          .lineTo(-58, 50)
          .lineTo(-8, 28)
          .fill(0xffffff)
          .stroke({ color: ink, width: 5, join: 'round' })
        bubble.ellipse(0, 0, 50, 34).fill(0xffffff).stroke({ color: ink, width: 5 })
        bubble.moveTo(-30, 18).lineTo(-8, 28).lineTo(-20, 10).fill(0xffffff)
        this.body.addChild(bubble, new Graphics())
        break
      }
      case 'zzz':
        // Three Zs drifting up and away, small to large.
        for (let i = 0; i < 3; i++) this.body.addChild(glyph('Z', 46 + i * 14))
        break
      case 'glint': {
        // A four-point glint that flashes now and then.
        const g = new Graphics()
        const r = 40
        const n = 8
        g.moveTo(0, -r).lineTo(n, -n).lineTo(r, 0).lineTo(n, n).lineTo(0, r).lineTo(-n, n).lineTo(-r, 0).lineTo(-n, -n).closePath()
        g.fill(0xfff3b0).stroke({ color: 0xe0a800, width: 3 })
        this.body.addChild(g)
        break
      }
      case 'sigh': {
        // A puff of breath (はぁ) drifting out of the head area and fading, now and then.
        const puff = new Graphics()
        for (const [x, y, r] of [
          [0, 0, 18],
          [20, -6, 15],
          [36, 2, 12],
        ] as const)
          puff.circle(x, y, r)
        puff.fill(0xf4f6f9).stroke({ color: 0x8c97a8, width: 3 })
        this.body.addChild(puff)
        break
      }
    }
    this.update(0)
  }

  update(deltaMS: number): void {
    if (!this.kind) return
    const t = this.still ? SETTLED : (this.time += deltaMS / 1000)
    const b = this.body
    b.alpha = Math.min(1, t / 0.12)
    b.scale.set(pop(t))
    b.rotation = 0
    b.position.set(0, 0)
    switch (this.kind) {
      case 'exclaim':
        b.position.x = t < 0.4 ? Math.sin(t * 70) * 6 * (1 - t / 0.4) : 0
        b.rotation = 0.12
        break
      case 'question':
        b.rotation = Math.sin(t * 2.4) * 0.22
        break
      case 'vein':
        b.scale.set(pop(t) * (1 + 0.14 * Math.max(0, Math.sin(t * 9))))
        break
      case 'heart': {
        const beat = heartbeat(t)
        b.scale.set(pop(t) * 0.7 * (1 + 0.6 * beat), pop(t) * 0.7 * (1 + 0.75 * beat))
        b.position.set(-14 * beat, -10 * beat)
        b.rotation = -0.15 * beat
        break
      }
      case 'dots':
        // The dots appear one by one, then start again.
        b.scale.set(1)
        b.children.forEach((dot, i) => (dot.alpha = this.still || (t * 1.6) % 4 > i + 1 ? 1 : 0))
        break
      case 'scribble': {
        const { swell, beat } = nagBeat(t)
        b.scale.set(pop(t) * (1 + 0.16 * Math.max(0, swell / 0.45)))
        b.rotation = -0.06 + 0.05 * Math.max(0, swell / 0.45)
        const word = this.still ? 0 : beat
        if (word !== this.lastBeat && word >= 0) {
          this.lastBeat = word
          const scribble = b.children[1] as Graphics
          scribble.clear()
          const seed = word * 1.37
          for (let i = 0; i <= 26; i++) {
            const a = i * 0.95 + seed
            const x = -30 + i * 2.3 + Math.cos(a) * 7
            const y = Math.sin(a) * (8 + 3 * Math.sin(seed + i * 0.4)) + Math.sin(i * 0.5 + seed) * 3
            if (i === 0) scribble.moveTo(x, y)
            else scribble.lineTo(x, y)
          }
          scribble.stroke({ color: ink, width: 3.5, cap: 'round', join: 'round' })
        }
        break
      }
      case 'zzz':
        b.scale.set(1)
        b.children.forEach((z, i) => {
          // Each Z rises, grows a little and fades, in turn; still: one Z.
          const p = this.still ? 0.35 : (t * 0.45 + i / 3) % 1
          z.position.set(-20 + p * 60 + i * 8, 20 - p * 90)
          z.alpha = this.still ? (i === 0 ? 1 : 0) : Math.sin(p * Math.PI)
          z.rotation = -0.2 + 0.15 * Math.sin(t * 1.5 + i)
        })
        break
      case 'glint': {
        b.scale.set(1)
        // Flash for 0.4 s every 2.2 s; still: shown.
        const p = this.still ? 0.5 : (t % 2.2) / 0.4
        const g = b.children[0]!
        g.scale.set(p < 1 ? Math.sin(p * Math.PI) * 1.2 : 0)
        g.rotation = p < 1 ? p * 1.2 : 0
        break
      }
      case 'sigh': {
        b.scale.set(1)
        // Breathe out for 1.4 s every 2.6 s; still: halfway out.
        const p = this.still ? 0.4 : (t % 2.6) / 1.4
        const puff = b.children[0]!
        puff.visible = p < 1
        puff.scale.set(0.4 + 0.7 * ease(p))
        puff.position.set(-30 - 50 * ease(p), 70 + 25 * ease(p))
        puff.alpha = p < 0.2 ? p / 0.2 : 1 - ease((p - 0.4) / 0.6)
        break
      }
    }
  }
}

/**
 * ガーン (`shockLines`): dark vertical lines over the top of the figure,
 * clipped to its silhouette when its picture is known; drawn in the
 * picture's own pixels, at its origin.
 */
export class ShockLines extends Container {
  private readonly lines = new Graphics()
  private time = 0
  still = false

  constructor(width: number, height: number, texture?: Texture) {
    super()
    this.eventMode = 'none'
    const count = 46
    for (let i = 0; i < count; i++) {
      const x = (i / (count - 1)) * width + (rand(i) - 0.5) * (width / count)
      const length = height * (0.3 + rand(i + 40) * 0.14)
      for (let k = 0; k < 6; k++) {
        this.lines.moveTo(x, (length * k) / 6).lineTo(x, (length * (k + 1)) / 6)
        this.lines.stroke({ color: 0x1f3266, width: width / 190, alpha: 0.7 * (1 - k / 6) })
      }
    }
    this.addChild(this.lines)
    if (texture) {
      // The figure's own alpha as the clip.
      const shape = new Sprite(texture)
      shape.width = width
      shape.height = height
      this.addChild(shape)
      this.lines.mask = shape
    }
    this.update(0)
  }

  /** The lines draw down quickly, then stay. */
  update(deltaMS: number): void {
    this.time += deltaMS / 1000
    this.lines.scale.set(1, this.still ? 1 : ease(this.time / 0.25))
  }
}
