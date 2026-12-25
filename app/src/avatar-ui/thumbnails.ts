import { element } from '../ui/dom'
import type { AvatarModel } from '../avatar/library'

export function thumbnail(
  model: AvatarModel | undefined,
  initial: string,
): HTMLElement {
  const face = element('span', `avatar-thumbnail ${model?.kind ?? 'initial'}`)
  if (model) face.dataset.modelId = model.id
  if (model?.thumbnail) {
    const image = element('img')
    image.src = model.thumbnail
    image.alt = ''
    image.loading = 'lazy'
    face.append(image)
  } else
    // A chibi's picture is still being drawn: its owner's initial meanwhile.
    face.textContent =
      model && model.kind !== 'chibi'
        ? ({ live2d: '◉', pngtuber: '▧', image: '▣' }[model.kind] ?? '◈')
        : initial
  return face
}
