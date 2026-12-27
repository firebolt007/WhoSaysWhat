import { button, element } from '../ui/dom'
import {
  closeOverlay,
  followAnchor,
  notify,
  openPopover,
  refreshPopoverAnchor,
} from '../ui/overlay'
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
  remove(modelId: string): Promise<void>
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

/**
 * DOM-only controls. All edits pass through the reader's collection commands.
 * The list picker (UI_IMPLEMENTATION_V2 "Avatar and model"): the models, then
 * 「沿用」 and 「上传模型」; under them the model's 表情 and 动作 as emoji,
 * named in a tip on hover or focus. In the reader it hangs from the line's
 * avatar and follows it (ui/overlay.ts `followAnchor`).
 */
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
  const change = (operation: () => void): void => {
    operation()
    draw()
  }
  /** A model tile: its picture and name. */
  const tile = (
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
  /** An expression or motion: its emoji, its name in the tip. */
  const option = (
    label: string,
    emoji: string,
    selected: boolean,
    action: () => void,
  ): HTMLButtonElement => {
    const pick = button('', action, 'avatar-choice', `${emoji} ${label}`)
    pick.removeAttribute('title')
    pick.dataset.tip = label
    pick.setAttribute('aria-pressed', String(selected))
    pick.append(element('span', 'avatar-state-icon', emoji))
    return pick
  }
  const draw = (): void => {
    const appearance = context.read(),
      model = appearance.model
    const models = library.list(context.characterId)
    if (model && requestedModel !== model.id) {
      requestedModel = model.id
      void library.package(model.id).catch((error) => {
        if (!disposed) notify(String(error))
      })
    }
    content.replaceChildren()
    // A line's own model this browser does not have (a backup from another).
    if (appearance.missingModel)
      content.append(
        element('p', 'avatar-missing', '部分模型不可用：本句的模型不在这个浏览器里'),
      )
    const list = element('div', 'avatar-model-options')
    for (const entry of models)
      list.append(
        tile(
          entry.name,
          thumbnail(entry, context.name[0]!),
          // An inherited model is shown by 「沿用」, not by its tile.
          model?.id === entry.id && appearance.source === 'line',
          () => change(() => context.select(entry.id)),
        ),
      )
    list.append(
      tile(
        inheritLabel(appearance),
        element('span', 'avatar-thumbnail', '↶'),
        appearance.source !== 'line',
        () => change(() => context.select(null)),
      ),
      tile(
        '上传模型',
        element('span', 'avatar-thumbnail upload', '＋'),
        false,
        () =>
          openAvatarImport(library, context.characterId, context.name, (model) =>
            context.select(model.id),
          ),
      ),
    )
    content.append(list)
    for (const kind of ['state', 'motion'] as const) {
      const available = model ? (kind === 'state' ? model.states : model.motions) : []
      if (!model || !available.length) continue
      const row = element('div', `avatar-${kind}-options`)
      const selected = kind === 'state' ? appearance.stateId : appearance.motionId
      for (const item of [{ id: null, label: '默认', emoji: '◌' }, ...available]) {
        const choice = kind === 'state' ? { stateId: item.id } : { motionId: item.id }
        const preview = () => context.preview(model.id, choice)
        const pick = option(item.label, item.emoji, selected === item.id, () =>
          change(() => context.select(model.id, choice)),
        )
        // Hover and focus preview on the stage; a click saves.
        pick.onpointerenter = preview
        pick.onfocus = preview
        pick.onpointerleave = () => context.clearPreview()
        pick.onblur = () => context.clearPreview()
        row.append(pick)
      }
      content.append(row)
    }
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
  // A line's avatar in the reader: hang from it and follow it.
  if (anchor.dataset.uiKey?.startsWith('line-avatar:')) followAnchor(panel)
}
