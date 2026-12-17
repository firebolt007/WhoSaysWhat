import { element } from '../dom'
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
    face.textContent = model
      ? ({ live2d: '◉', pngtuber: '▧', image: '▣' }[model.kind] ?? '◈')
      : initial
  return face
}
