// Backstage measurements from one frame: the model's framing and, for
// pictures, where the base meets the drawing.

export type Framing = 'full' | 'half'

/** RGBA pixels of the model's whole frame (its reported width × height). */
export interface Pixels {
  data: Uint8ClampedArray | Uint8Array
  width: number
  height: number
}

const OPAQUE = 32
/** The cut must span this share of the drawing's width. */
const BAND = 0.35
/** Rows at the bottom that count as touching the edge. */
const EDGE = 0.03

/** Fractions of the original frame, measured from its top left, before fitting. */
export interface BottomEdge {
  centerX: number
  width: number
  bottomY: number
  /**
   * Cut off at the bottom (`classifyFraming`): a half body. Only the
   * backstage size uses it; every picture still stands on its base. Missing
   * on edges measured before it was: measure again.
   */
  half?: boolean
}

/**
 * Where to support a picture. A sleeve can end a little below the hem, and
 * the gap between two shoes belongs inside the support. Measure substantial
 * opaque runs in a shallow band above the last one, ignoring narrow tips.
 */
export function measureBottomEdge({ data, width, height }: Pixels): BottomEdge | null {
  const runs: { left: number; right: number; y: number }[] = []
  let widest = 0
  for (let y = height - 1; y >= 0; y--) {
    let length = 0
    for (let x = 0; x <= width; x++) {
      if (x < width && data[(y * width + x) * 4 + 3]! > OPAQUE) {
        length++
      } else if (length) {
        runs.push({ left: x - length, right: x, y })
        widest = Math.max(widest, length)
        length = 0
      }
    }
  }
  if (!widest) return null

  // Skip isolated pixels and fine trailing lines, even below the feet.
  const minimum = Math.min(widest, Math.max(2, Math.ceil(widest * 0.08)))
  const lowest = runs.find(run => run.right - run.left >= minimum)!
  const top = lowest.y + 1 - Math.max(1, Math.round(height * EDGE))
  const band = runs.filter(run => run.y >= top && run.y <= lowest.y)
  // A thin sword beside a broad torso should not pull the base sideways.
  const longest = band.reduce((max, run) => Math.max(max, run.right - run.left), 0)
  const minSupport = Math.max(minimum, longest * 0.2)
  let left = width,
    right = 0,
    bottom = 0
  for (const run of band) {
    if (run.right - run.left < minSupport) continue
    left = Math.min(left, run.left)
    right = Math.max(right, run.right)
    bottom = Math.max(bottom, run.y + 1)
  }
  return {
    centerX: (left + right) / (2 * width),
    width: (right - left) / width,
    bottomY: bottom / height,
    half: classifyFraming({ data, width, height }) === 'half',
  }
}

/**
 * Half body: the drawing reaches the bottom edge of its frame and ends there
 * in a wide band of opaque pixels, as if cut straight across. Feet, or a
 * margin below them, make a whole body.
 */
export function classifyFraming({ data, width, height }: Pixels): Framing {
  const opaque = (x: number, y: number) => data[(y * width + x) * 4 + 3]! > OPAQUE
  let left = width,
    right = -1,
    bottom = -1
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (opaque(x, y)) {
        if (x < left) left = x
        if (x > right) right = x
        if (y > bottom) bottom = y
      }
  if (right < 0) return 'full'
  const edgeRows = Math.max(1, Math.round(height * EDGE))
  if (bottom < height - edgeRows) return 'full'
  const drawn = right - left + 1
  let widest = 0
  for (let y = height - edgeRows; y < height; y++) {
    let run = 0
    for (let x = 0; x < width; x++) {
      run = opaque(x, y) ? run + 1 : 0
      if (run > widest) widest = run
    }
  }
  return widest >= drawn * BAND ? 'half' : 'full'
}
