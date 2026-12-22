import { avatarFormats } from '../avatar/formats'
import { button, element } from '../ui/dom'
import { closeOverlay, openModal } from '../ui/overlay'
import type { AvatarLibrary, AvatarModel } from '../avatar/library'
import type { CharacterId } from '../types'

export function openAvatarImport(
  library: AvatarLibrary,
  characterId: CharacterId,
  name: string,
  onImported: (model: AvatarModel) => void,
): void {
  const form = element('form', 'avatar-import-form')
  const file = element('input')
  file.type = 'file'
  file.accept = avatarFormats.accept
  file.required = true
  file.setAttribute('aria-label', '模型文件')
  const assets = element('input')
  assets.type = 'file'
  assets.multiple = true
  assets.setAttribute('webkitdirectory', '')
  assets.setAttribute('aria-label', '配套文件夹')
  const entry = element('input')
  entry.placeholder = '多个模型时填写：folder/model.model3.json'
  entry.setAttribute('aria-label', '压缩包模型路径')
  const details = element('details')
  details.append(
    element('summary', '', '配套文件与选项'),
    element(
      'p',
      'muted',
      '独立 JSON 或 .save 如引用其他图片，请选择配套文件夹。',
    ),
    assets,
    entry,
  )
  const status = element(
    'p',
    'muted',
    '文件只保存在当前浏览器。ZIP / RAR、Live2D、PNGTuber 或静态图片。',
  )
  status.setAttribute('role', 'status')
  const submit = button('导入并使用', () => {}, 'primary')
  submit.type = 'submit'
  form.append(file, details, status, submit)
  form.onsubmit = async (event) => {
    event.preventDefault()
    const selected = file.files?.[0]
    if (!selected) return
    submit.disabled = true
    status.textContent = '正在准备模型…'
    try {
      const model = await library.import(characterId, selected, {
        assets: Array.from(assets.files ?? []),
        entry: entry.value.trim() || undefined,
        maxTextureSize: 2048,
        onProgress: (phase) => {
          status.textContent =
            (
              {
                'loading-runtime': '首次加载 Python 转换器…',
                'loading-converter': '加载转换模块…',
                converting: '转换模型…',
                'extracting-archive': '解压文件…',
                'preparing-model': '准备模型…',
                'resizing-textures': '处理纹理…',
              } as Record<string, string>
            )[phase] ?? phase
        },
      })
      closeOverlay()
      onImported(model)
    } catch (error) {
      status.textContent =
        error instanceof Error ? error.message : String(error)
      submit.disabled = false
    }
  }
  openModal(`为 ${name} 导入模型`, form)
}
