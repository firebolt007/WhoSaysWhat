import { button, element } from '../dom'
import {
  closeOverlay,
  notify,
  openPopover,
  refreshPopoverAnchor,
} from '../overlay'
import type { AvatarLibrary } from '../avatar/library'
import type { ResolvedAppearance } from '../avatar/appearance'
import type { CharacterId } from '../types'
import { thumbnail } from './thumbnails'
import { openAvatarImport } from './import'
import { openAvatarRing } from './radial'

export interface AvatarChoice {
  stateId?: string | null
  motionId?: string | null
}
export interface AvatarPickerContext {
  name: string
  characterId: CharacterId
  side?: 'left' | 'right'
  read(): ResolvedAppearance
  select(modelId: string | null, choice?: AvatarChoice): void
  preview(modelId: string, choice?: AvatarChoice): void
  clearPreview(): void
  bulk(scope: 'episode' | 'collection', modelId: string): Promise<void>
  remove(modelId: string): Promise<void>
  defaultModel?: boolean
  original?: boolean
}
const sources = {
  line: '本句设置',
  previous: '沿用上一句',
  character: '角色默认',
  initial: '姓名首字',
}
/**
 * 「沿用」 names the model a line carries on when it has none of its own, for
 * example 「沿用 · 立绘0」 (FRONTEND_DESIGN_V2 §3.5).
 */
export function inheritLabel(appearance: ResolvedAppearance): string {
  return appearance.source === 'line'
    ? '沿用'
    : `沿用 · ${appearance.model?.name ?? '姓名首字'}`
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
  if (rings)
    return openAvatarRing(anchor, library, context, () => {
      const trigger = refreshPopoverAnchor() ?? anchor
      closeOverlay()
      openAvatarPicker(trigger, library, context)
    })
  const content = element('div', 'avatar-picker')
  let requestedModel: string | undefined
  let disposed = false
  const hint = element('p', 'avatar-picker-hint')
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
    if (model && requestedModel !== model.id) {
      requestedModel = model.id
      void library.package(model.id).catch((error) => {
        if (!disposed) hint.textContent = String(error)
      })
    }
    content.replaceChildren()
    hint.textContent = context.defaultModel
      ? `${context.name} 的头像 · 也是逐句模式的默认模型`
      : `模型：${appearanceLabel(appearance)}`
    content.append(hint)
    const modelItems: HTMLElement[] = []
    modelItems.push(
      item(
        context.defaultModel ? '网站默认' : inheritLabel(appearance),
        element('span', 'avatar-thumbnail', '↶'),
        // For a character's default, 'line' marks the user's own choice.
        appearance.source !== 'line',
        () => change(() => context.select(null)),
      ),
    )
    for (const entry of models)
      modelItems.push(
        item(
          entry.name,
          thumbnail(entry, context.name[0]!),
          // An inherited model is shown by 「沿用」, not by its tile.
          model?.id === entry.id &&
            (context.defaultModel || appearance.source === 'line'),
          () => {
            change(() => context.select(entry.id))
          },
        ),
      )
    const upload = item(
      '上传模型',
      element('span', 'avatar-thumbnail upload', '＋'),
      false,
      () => {
        openAvatarImport(library, context.characterId, context.name, (model) =>
          context.select(model.id),
        )
      },
    )
    modelItems.push(upload)
    const options = (kind: 'state' | 'motion'): HTMLElement[] => {
      if (context.defaultModel || !model) return []
      const available = kind === 'state' ? model.states : model.motions
      if (!available.length) return []
      return [{ id: null, label: '默认', emoji: '◌' }, ...available].map(
        (option) => {
          const selected =
            kind === 'state' ? appearance.stateId : appearance.motionId
          const choice =
            kind === 'state' ? { stateId: option.id } : { motionId: option.id }
          const preview = () => context.preview(model.id, choice)
          const pick = item(
            `${option.emoji} ${option.label}`,
            element('span', 'avatar-state-icon', option.emoji),
            selected === option.id,
            () => change(() => context.select(model.id, choice)),
          )
          pick.onpointerenter = () => {
            preview()
            hint.textContent = `${model.name} · ${option.label}`
          }
          pick.onfocus = preview
          pick.onpointerleave = () => context.clearPreview()
          pick.onblur = () => context.clearPreview()
          return pick
        },
      )
    }
    const stateItems = options('state'),
      motionItems = options('motion')
    content.append(element('small', 'muted', '模型'))
    const list = element('div', 'avatar-model-options')
    list.append(...modelItems)
    content.append(list)
    if (!context.defaultModel) {
      if (stateItems.length) {
        content.append(element('small', 'muted', '状态 / 表情'))
        const states = element('div', 'avatar-state-options')
        states.append(...stateItems)
        content.append(states)
      }
      if (motionItems.length) {
        content.append(element('small', 'muted', '动作'))
        const motions = element('div', 'avatar-motion-options')
        motions.append(...motionItems)
        content.append(motions)
      }
    }
    if (!context.defaultModel) {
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
    }
    if (!context.defaultModel && !model?.states.length)
      content.append(
        element(
          'small',
          'muted',
          model?.kind === 'image'
            ? '图片没有表情；可在动作中选择精灵动画'
            : model
              ? '此模型没有额外可选状态'
              : '先选择或上传模型',
        ),
      )
    if (!context.defaultModel && model?.motions.length)
      content.append(
        element('small', 'muted', '悬停预览，点击保存；默认恢复模型设置。'),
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
  panel.classList.add('avatar-model-popover')
}
