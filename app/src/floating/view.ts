import styles from './style.css?inline'
import { avatarFormats } from '../avatar/formats'
import type { AvatarModel } from '../avatar/library'
import type { FloatingCharacter } from './types'

/** DOM scoped to the PiP document; reader overlays and global selectors stay on the page. */
export function createFloatingView(
  document: Document,
  character: FloatingCharacter,
  actions: {
    selectModel(id: string | null): void
    react(): void
    importModel(file: File): void
  },
) {
  document.title = character.name
  document.documentElement.lang = 'zh-CN'
  const style = document.createElement('style')
  style.textContent = styles
  const theme = document.createElement('meta')
  theme.name = 'theme-color'
  theme.content = '#f1edf5'
  document.head.append(style, theme)
  const root = document.createElement('main')
  root.className = 'floating-avatar'
  root.style.setProperty('--character', character.color)
  const viewport = document.createElement('div')
  viewport.className = 'floating-viewport'
  viewport.tabIndex = 0
  viewport.setAttribute('role', 'button')
  viewport.setAttribute('aria-label', `${character.name}：随机表情或动作`)
  viewport.addEventListener('click', () => actions.react())
  viewport.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      actions.react()
    }
  })
  const initial = document.createElement('span')
  initial.className = 'floating-initial'
  initial.textContent = character.name[0]!
  viewport.append(initial)
  const toolbar = document.createElement('div')
  toolbar.className = 'floating-tools'
  const label = document.createElement('label')
  label.append('模型')
  const select = document.createElement('select')
  select.setAttribute('aria-label', `${character.name} 的悬浮模型`)
  select.addEventListener('change', () =>
    actions.selectModel(select.value || null),
  )
  label.append(select)
  const file = document.createElement('input')
  file.type = 'file'
  file.accept = avatarFormats.accept
  file.hidden = true
  file.setAttribute('aria-label', '上传悬浮模型')
  file.addEventListener('change', () => {
    const selected = file.files?.[0]
    if (selected) actions.importModel(selected)
    file.value = ''
  })
  const upload = document.createElement('button')
  upload.type = 'button'
  upload.textContent = '上传'
  upload.addEventListener('click', () => file.click())
  toolbar.append(label, upload, file)
  const status = document.createElement('p')
  status.className = 'floating-status'
  status.setAttribute('role', 'status')
  root.append(viewport, toolbar, status)
  document.body.append(root)
  return {
    root,
    viewport,
    models(models: AvatarModel[], modelId: string | null): void {
      select.replaceChildren()
      const fallback = document.createElement('option')
      fallback.value = ''
      fallback.textContent = '姓名首字'
      select.append(fallback)
      for (const model of models) {
        const option = document.createElement('option')
        option.value = model.id
        option.textContent = model.name
        select.append(option)
      }
      select.value = modelId ?? ''
    },
    loaded(model: boolean): void {
      initial.hidden = model
    },
    status(message: string, error = false): void {
      status.textContent = message
      status.dataset.error = String(error)
    },
    selection(stateId: string | null, motionId: string | null): void {
      root.dataset.stateId = stateId ?? ''
      root.dataset.motionId = motionId ?? ''
    },
    destroy(): void {
      root.remove()
      style.remove()
      theme.remove()
    },
  }
}
