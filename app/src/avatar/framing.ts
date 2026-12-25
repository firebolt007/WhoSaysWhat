// Whether a model shows a whole body or is cut off at the bottom (a bust or
// a picture), read from one frame of its default pose. Backstage, a half
// body keeps behind an obstacle that hides the cut (CHARACTER_PAGE_V2 §3).
// A wrong guess only changes where the figure walks.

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
