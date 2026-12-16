import { button, element } from '../dom'
import {
  closeOverlay,
  notify,
  openPopover,
  refreshPopoverAnchor,
} from '../overlay'
import type { AvatarLibrary } from '../avatar/library'
import type { ResolvedAppearance } from '../avatar/appearance'
import { thumbnail } from './thumbnails'
import { openAvatarImport } from './import'

export interface AvatarPickerContext {
  name: string
  characterId: string
  side?: 'left' | 'right'
  read(): ResolvedAppearance
  selectModel(id: string | null): void
  selectState(id: string | null): void
  preview(id: string | null): void
  clearPreview(): void
  bulk(scope: 'episode' | 'collection', modelId: string): Promise<void>
  remove(modelId: string): Promise<void>
  defaultModel?: boolean
  original?: boolean
}
const sources = {
  line: '本句设置',
  previous: '沿用上一句',
  collection: '台词集默认',
  site: '网站默认',
  initial: '姓名首字',
}
export function appearanceLabel(appearance: ResolvedAppearance): string {
  return `${appearance.model?.name ?? '姓名首字'} · ${sources[appearance.source]}${appearance.missingModel ? '（部分模型不可用）' : ''}`
}

/** DOM-only controls. All edits pass through the reader's collection commands. */
export function openAvatarPicker(
  anchor: HTMLElement,
  library: AvatarLibrary,
  context: AvatarPickerContext,
  rings = false,
): void {
  const content = element('div', rings ? 'avatar-rings' : 'avatar-picker')
  content.dataset.side = context.side ?? 'left'
  let modelPage = 0,
    statePage = 0
  let disposed = false
  const hint = element('p', 'avatar-picker-hint')
  const position = (): void => {
    const panel = content.parentElement
    if (!panel) return
    const currentAnchor = refreshPopoverAnchor()
    if (!currentAnchor || !rings) return
    const rect = currentAnchor.getBoundingClientRect()
    const width = Math.min(390, innerWidth - 16)
    panel.style.width = `${width}px`
    panel.style.left = `${Math.max(8, Math.min(rect.left + rect.width / 2 - width * (context.side === 'right' ? 0.76 : 0.24), innerWidth - width - 8))}px`
    panel.style.top = `${Math.max(8, rect.top + rect.height / 2 - 225)}px`
  }
  const change = (operation: () => void): void => {
    operation()
    draw()
  }
  const item = (
    label: string,
    icon: HTMLElement,
    selected: boolean,
    action: () => void,
  ): HTMLButtonElement => {
    const pick = button('', action, 'avatar-choice', label)
    pick.setAttribute('aria-pressed', String(selected))
    pick.append(icon, element('small', '', label))
    return pick
  }
  const draw = (): void => {
    const appearance = context.read(),
      model = appearance.model
    const models = library.list(context.characterId)
    content.replaceChildren()
    hint.textContent = rings
      ? `${model?.name ?? context.name} · ${model?.states.length ? '选状态，点空白处完成' : '没有可选状态，点空白处完成'}`
      : context.defaultModel
        ? `${context.name} 的头像 · 也是逐句模式的默认模型`
        : `模型：${appearanceLabel(appearance)}`
    content.append(hint)
    const modelItems: HTMLElement[] = []
    modelItems.push(
      item(
        context.defaultModel ? '网站默认' : '沿用',
        element('span', 'avatar-thumbnail', '↶'),
        context.defaultModel
          ? appearance.source !== 'collection'
          : appearance.source !== 'line',
        () => change(() => context.selectModel(null)),
      ),
    )
    for (const entry of models)
      modelItems.push(
        item(
          entry.name,
          thumbnail(entry, context.name[0]!),
          model?.id === entry.id,
          () => {
            statePage = 0
            change(() => context.selectModel(entry.id))
          },
        ),
      )
    const upload = item(
      '上传模型',
      element('span', 'avatar-thumbnail upload', '＋'),
      false,
      () => {
        openAvatarImport(library, context.characterId, context.name, (model) =>
          context.selectModel(model.id),
        )
      },
    )
    modelItems.push(upload)
    const stateItems: HTMLElement[] = []
    if (!context.defaultModel && model?.states.length) {
      const states = [{ id: null, label: '默认', emoji: '◌' }, ...model.states]
      for (const state of states) {
        const pick = item(
          `${state.emoji} ${state.label}`,
          element('span', 'avatar-state-icon', state.emoji),
          appearance.stateId === state.id,
          () => change(() => context.selectState(state.id)),
        )
        pick.onpointerenter = () => {
          context.preview(state.id)
          hint.textContent = `${model.name} · ${state.label}`
        }
        pick.onfocus = () => context.preview(state.id)
        pick.onpointerleave = () => context.clearPreview()
        pick.onblur = () => context.clearPreview()
        stateItems.push(pick)
      }
    }
    if (rings) {
      const bulk = element('div', 'avatar-bulk')
      for (const [scope, label] of [
        ['episode', '应用到本集'],
        [
          'collection',
          context.original ? '应用到整部原作' : '应用到整个台词集',
        ],
      ] as const) {
        const apply = button(
          label,
          () => {
            if (model)
              void context
                .bulk(scope, model.id)
                .catch((error) => notify(String(error)))
          },
          'outlined',
        )
        apply.disabled = !model
        bulk.append(apply)
      }
      content.append(bulk)
      const surface = element('div', 'avatar-ring-surface')
      const page = (
        items: HTMLElement[],
        kind: 'model' | 'state',
        radius: number,
        current: number,
      ): void => {
        const pages = Math.ceil(items.length / 5)
        const visible = items.slice(current * 5, current * 5 + 5)
        visible.forEach((pick, index) => {
          const angle =
            ((-54 +
              (index - (visible.length - 1) / 2) *
                (kind === 'model' ? 34 : 23)) *
              Math.PI) /
            180
          pick.classList.add('avatar-ring-item', kind)
          const right = context.side === 'right'
          const x = Math.cos(angle) * radius * (right ? -1 : 1)
          const y = Math.sin(angle) * radius
          pick.style.left = `calc(${right ? '76%' : '24%'} + ${x}px)`
          pick.style.top = `${165 + y}px`
          surface.append(pick)
        })
        if (pages > 1) {
          const nav = element('div', `avatar-ring-pages ${kind}`)
          nav.append(
            button(
              `‹ ${kind === 'model' ? '模型' : '状态'} ${current + 1}/${pages} ›`,
              () => {
                if (kind === 'model') modelPage = (modelPage + 1) % pages
                else statePage = (statePage + 1) % pages
                draw()
              },
              'text-button',
            ),
          )
          content.append(nav)
        }
      }
      const radius =
        (refreshPopoverAnchor() ?? anchor).getBoundingClientRect().width / 2 +
        34
      page(modelItems, 'model', radius, modelPage)
      if (stateItems.length > 1)
        page(stateItems, 'state', radius + 56, statePage)
      content.append(surface)
    } else {
      content.append(element('small', 'muted', '模型'))
      const list = element('div', 'avatar-model-options')
      list.append(...modelItems)
      content.append(list)
      if (!context.defaultModel) {
        content.append(element('small', 'muted', '状态'))
        const states = element('div', 'avatar-state-options')
        states.append(...stateItems)
        content.append(states)
      }
    }
    if (!context.defaultModel && !model?.states.length)
      content.append(
        element(
          'small',
          'muted',
          model?.kind === 'image'
            ? '静态图片，没有可选状态'
            : model
              ? '此模型没有额外可选状态'
              : '先选择或上传模型',
        ),
      )
    if (model?.warnings.length) {
      const notes = element('details', 'avatar-compatibility')
      notes.append(element('summary', '', '模型兼容说明'))
      for (const warning of model.warnings)
        notes.append(element('p', 'muted', warning))
      content.append(notes)
    }
    if (model?.source === 'local')
      content.append(
        button(
          '删除此模型',
          () => {
            if (
              confirm(
                `删除「${model.name}」及所有台词集中的引用？模型文件无法撤销删除。`,
              )
            )
              void context
                .remove(model.id)
                .then(() => {
                  if (!disposed) draw()
                })
                .catch((error) => notify(String(error)))
          },
          'text-button danger',
        ),
      )
    position()
  }
  draw()
  let unsubscribe = () => {}
  openPopover(anchor, content, () => {
    unsubscribe()
    disposed = true
    context.clearPreview()
  })
  const panel = content.parentElement
  if (!panel) return // Clicking the current trigger toggles the existing picker closed.
  unsubscribe = library.subscribe(() => draw())
  panel.classList.add(rings ? 'avatar-ring-popover' : 'avatar-model-popover')
  position()
}
