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

/** A model tile: its picture and name. */
function tile(
  label: string,
  icon: HTMLElement,
  selected: boolean,
  action: () => void,
): HTMLButtonElement {
  const pick = button('', action, 'avatar-choice', label)
  pick.setAttribute('aria-pressed', String(selected))
  pick.append(icon, element('small', '', label))
  return pick
}
/** An expression or motion: its emoji, its name in the tip. */
function option(
  label: string,
  emoji: string,
  selected: boolean,
  action: () => void,
): HTMLButtonElement {
  const pick = button('', action, 'avatar-choice', `${emoji} ${label}`)
  pick.removeAttribute('title')
  pick.dataset.tip = label
  pick.setAttribute('aria-pressed', String(selected))
  pick.append(element('span', 'avatar-state-icon', emoji))
  return pick
}

/** What the choices need to know; without `preview` hovering does nothing. */
export type AppearanceChoiceContext = Pick<
  AvatarPickerContext,
  'name' | 'characterId' | 'read' | 'select'
> &
  Partial<Pick<AvatarPickerContext, 'preview' | 'clearPreview'>>

/**
 * A line's choices as they stand now: the character's models and 「沿用」,
 * then the shown model's 表情 and 动作. Shared by the reader's picker below
 * and a group script's editor (home/script-editor.ts), which put them in
 * their own place and draw them again after a choice. `kinds` leaves out
 * expressions or motions; `tiles` go after 「沿用」.
 */
export function appearanceChoices(
  library: AvatarLibrary,
  context: AppearanceChoiceContext,
  {
    kinds = ['state', 'motion'],
    tiles = [],
  }: { kinds?: readonly ('state' | 'motion')[]; tiles?: HTMLElement[] } = {},
): HTMLElement[] {
  const appearance = context.read(),
    model = appearance.model
  const list = element('div', 'avatar-model-options')
  for (const entry of library.list(context.characterId))
    list.append(
      tile(
        entry.name,
        thumbnail(entry, context.name[0]!),
        // An inherited model is shown by 「沿用」, not by its tile.
        model?.id === entry.id && appearance.source === 'line',
        () => context.select(entry.id),
      ),
    )
  list.append(
    tile(
      inheritLabel(appearance),
      element('span', 'avatar-thumbnail', '↶'),
      appearance.source !== 'line',
      () => context.select(null),
    ),
    ...tiles,
  )
  const rows: HTMLElement[] = [list]
  for (const kind of kinds) {
    const available = model ? (kind === 'state' ? model.states : model.motions) : []
    if (!model || !available.length) continue
    const row = element('div', `avatar-${kind}-options`)
    const selected = kind === 'state' ? appearance.stateId : appearance.motionId
    for (const item of [{ id: null, label: '默认', emoji: '◌' }, ...available]) {
      const choice = kind === 'state' ? { stateId: item.id } : { motionId: item.id }
      const pick = option(item.label, item.emoji, selected === item.id, () =>
        context.select(model.id, choice),
      )
      // Hover and focus preview on the stage; a click saves.
      if (context.preview) {
        const preview = () => context.preview!(model.id, choice)
        pick.onpointerenter = preview
        pick.onfocus = preview
        pick.onpointerleave = () => context.clearPreview?.()
        pick.onblur = () => context.clearPreview?.()
      }
      row.append(pick)
    }
    rows.push(row)
  }
  return rows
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
  const choices: AppearanceChoiceContext = {
    ...context,
    select: (modelId, choice) => {
      context.select(modelId, choice)
      draw()
    },
  }
  const draw = (): void => {
    const appearance = context.read(),
      model = appearance.model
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
    content.append(
      ...appearanceChoices(library, choices, {
        tiles: [
          tile(
            '上传模型',
            element('span', 'avatar-thumbnail upload', '＋'),
            false,
            () =>
              openAvatarImport(library, context.characterId, context.name, (model) =>
                context.select(model.id),
              ),
          ),
        ],
      }),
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
  // A line's avatar in the reader: hang from it and follow it.
  if (anchor.dataset.uiKey?.startsWith('line-avatar:')) followAnchor(panel)
}
