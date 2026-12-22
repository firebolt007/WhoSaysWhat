import { button, element } from '../ui/dom'
import {
  closeOverlay,
  notify,
  openPopover,
  refreshPopoverAnchor,
} from '../ui/overlay'
import type { AvatarLibrary, AvatarModel } from '../avatar/library'
import type { AvatarPickerContext, AvatarChoice } from './picker'
import { inheritLabel } from './picker'
import { thumbnail } from './thumbnails'
import { hoverIntent } from '../ui/gestures'

/** A transient radial view; hovering never writes collection data. */
export function openAvatarRing(
  anchor: HTMLElement,
  library: AvatarLibrary,
  context: AvatarPickerContext,
  manage: () => void,
): void {
  const content = element('div', 'avatar-rings')
  content.style.setProperty(
    '--character',
    getComputedStyle(anchor).getPropertyValue('--character'),
  )
  const models = element('div', 'avatar-ring-models')
  const options = element('div', 'avatar-ring-options')
  content.append(models, options)
  const right = context.side === 'right'
  let page = 0,
    explored: string | undefined,
    disposed = false
  let centerX = 0,
    centerY = 0,
    radius = 140
  let closeTimer: ReturnType<typeof setTimeout> | undefined
  // Pending hover previews of a model (cancelled by a click or by closing).
  const pending = new Set<() => void>()
  const stopExploring = () => pending.forEach((cancel) => cancel())
  let keyboard = false
  const pages = { state: 0, motion: 0 }
  const position = () => {
    const trigger = refreshPopoverAnchor()
    if (!trigger || !content.parentElement) return
    const rect = trigger.getBoundingClientRect()
    const width = Math.min(420, innerWidth - 16)
    // Outer arc 149px, inner 96px (UI_IMPLEMENTATION_V2 "Model and
    // expression arcs"), smaller when the window is.
    radius = Math.min(149, (width - 72) / 2, (innerHeight - 88) / 2)
    const height = radius * 2 + 72
    const left = Math.max(
      8,
      Math.min(
        rect.x + rect.width / 2 - (right ? width - 68 : 68),
        innerWidth - width - 8,
      ),
    )
    const top = Math.max(
      8,
      Math.min(rect.y + rect.height / 2 - height / 2, innerHeight - height - 8),
    )
    centerX = Math.max(
      right ? radius + 24 : 28,
      Math.min(
        rect.x + rect.width / 2 - left,
        right ? width - 28 : width - radius - 24,
      ),
    )
    centerY = height / 2
    Object.assign(content.parentElement.style, {
      left: `${left}px`,
      top: `${top}px`,
      width: `${width}px`,
      height: `${height}px`,
    })
    content.style.setProperty('--ring-x', `${centerX}px`)
    content.style.setProperty('--ring-y', `${centerY}px`)
    content.style.setProperty('--inner-radius', `${(radius * 96) / 149}px`)
    content.style.setProperty('--outer-radius', `${radius}px`)
  }
  const place = (pick: HTMLElement, angle: number, outer: boolean) => {
    pick.style.setProperty('--angle', `${angle}deg`)
    pick.style.setProperty('--direction', right ? '-1' : '1')
    pick.classList.add('avatar-ring-item', outer ? 'outer' : 'inner')
  }
  const bubble = (label: string, icon: HTMLElement, action: () => void) => {
    const pick = button('', action, 'avatar-choice', label)
    pick.removeAttribute('title')
    pick.append(icon, element('small', '', label))
    return pick
  }
  const save = (modelId: string | null, choice?: AvatarChoice) => {
    context.select(modelId, choice)
    context.clearPreview()
    position()
    markSelections()
  }
  const markSelections = () => {
    const saved = context.read()
    // 「沿用」 is marked, and names the model, when the line has none of its own.
    const inherit = content.querySelector<HTMLButtonElement>('button[data-inherit]')
    if (inherit) {
      const label = inheritLabel(saved)
      inherit.setAttribute('aria-label', label)
      inherit.querySelector('small')!.textContent = label
      inherit.setAttribute('aria-pressed', String(saved.source !== 'line'))
    }
    for (const pick of content.querySelectorAll<HTMLButtonElement>(
      'button[data-model-id]',
    )) {
      const model = saved.model?.id === pick.dataset.modelId
      const kind = pick.dataset.channel
      const selected =
        model &&
        (kind ? true : saved.source === 'line') &&
        (!kind ||
          (kind === 'state' ? saved.stateId : saved.motionId) ===
            (pick.dataset.choiceId || null))
      pick.setAttribute('aria-pressed', String(selected))
    }
  }
  const drawOptions = () => {
    options.replaceChildren()
    const model = library.get(explored)
    if (!model) return
    const groups = (['state', 'motion'] as const).filter(
      (kind) => (kind === 'state' ? model.states : model.motions).length,
    )
    groups.forEach((kind, group) => {
      const choices = [
        { id: null, label: '默认', emoji: '◌' },
        ...(kind === 'state' ? model.states : model.motions),
      ]
      const total = Math.ceil(choices.length / 4)
      pages[kind] %= total
      const visible = choices.slice(pages[kind] * 4, pages[kind] * 4 + 4)
      const arc = element('div', `avatar-ring-arc ${kind}`)
      arc.setAttribute('role', 'group')
      arc.setAttribute('aria-label', kind === 'state' ? '表情' : '动作')
      const start = groups.length === 1 ? -85 : group === 0 ? -100 : 12
      const end = groups.length === 1 ? 85 : group === 0 ? -12 : 100
      const count = visible.length + (total > 1 ? 1 : 0)
      visible.forEach((option, index) => {
        const choice =
          kind === 'state' ? { stateId: option.id } : { motionId: option.id }
        const pick = bubble(
          `${kind === 'state' ? '表情' : '动作'}：${option.emoji} ${option.label}`,
          element('span', 'avatar-state-icon', option.emoji),
          () => save(model.id, choice),
        )
        pick.classList.add(kind)
        pick.dataset.modelId = model.id
        pick.dataset.channel = kind
        pick.dataset.choiceId = option.id ?? ''
        pick.onpointerenter = pick.onfocus = () =>
          context.preview(model.id, choice)
        place(
          pick,
          count === 1
            ? (start + end) / 2
            : start + (index * (end - start)) / (count - 1),
          true,
        )
        arc.append(pick)
      })
      if (total > 1) {
        const next = bubble(
          `更多${kind === 'state' ? '表情' : '动作'}`,
          element('span', 'avatar-state-icon', '›'),
          () => {
            pages[kind]++
            drawOptions()
          },
        )
        place(next, end, true)
        arc.append(next)
      }
      options.append(arc)
    })
    markSelections()
  }
  const explore = async (model: AvatarModel) => {
    stopExploring()
    if (explored !== model.id) {
      explored = model.id
      pages.state = pages.motion = 0
      options.replaceChildren()
    }
    context.preview(model.id)
    drawOptions()
    try {
      await library.package(model.id)
      if (!disposed && explored === model.id) drawOptions()
    } catch (error) {
      if (!disposed && explored === model.id) notify(String(error))
    }
  }
  const drawModels = () => {
    models.replaceChildren()
    const entries = library.list(context.characterId)
    const total = Math.max(1, Math.ceil(entries.length / 3))
    page %= total
    const inherit = bubble(
      inheritLabel(context.read()),
      element('span', 'avatar-state-icon', '↶'),
      () => {
        save(null)
        explored = undefined
        drawOptions()
      },
    )
    inherit.dataset.inherit = 'true'
    // Old orbs are gone: forget their pending previews.
    stopExploring()
    pending.clear()
    const picks = [inherit]
    for (const model of entries.slice(page * 3, page * 3 + 3)) {
      const pick = bubble(
        model.name,
        thumbnail(model, context.name[0]!),
        () => {
          save(model.id)
          void explore(model)
        },
      )
      pick.classList.add('model')
      pick.dataset.modelId = model.id
      // Resting on a model for 140ms previews its expressions and motions.
      pending.add(
        hoverIntent(pick, 140, () => {
          if (!disposed) void explore(model)
        }),
      )
      pick.onfocus = () => {
        if (keyboard) void explore(model)
      }
      picks.push(pick)
    }
    picks.push(
      bubble('管理模型', element('span', 'avatar-state-icon', '⚙'), manage),
    )
    if (total > 1)
      picks.push(
        bubble('更多模型', element('span', 'avatar-state-icon', '›'), () => {
          page++
          drawModels()
        }),
      )
    picks.forEach((pick, index) => {
      place(
        pick,
        picks.length === 1 ? 0 : -95 + (index * 190) / (picks.length - 1),
        false,
      )
      models.append(pick)
    })
    markSelections()
  }
  const cancelClose = () => {
    clearTimeout(closeTimer)
    closeTimer = undefined
  }
  const closeSoon = () => {
    if (closeTimer || (keyboard && content.contains(document.activeElement)))
      return
    closeTimer = setTimeout(() => closeOverlay(), 220)
  }
  const move = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse') return
    if (event.movementX || event.movementY) keyboard = false
    const trigger = refreshPopoverAnchor()
    const panel = content.parentElement
    if (!trigger || !panel) return
    const a = trigger.getBoundingClientRect(),
      p = panel.getBoundingClientRect()
    const insideAvatar =
      event.clientX >= a.left &&
      event.clientX <= a.right &&
      event.clientY >= a.top &&
      event.clientY <= a.bottom
    const insideRing =
      Math.hypot(
        event.clientX - p.left - centerX,
        event.clientY - p.top - centerY,
      ) <=
      radius + 32
    if (insideAvatar || insideRing || panel.contains(event.target as Node))
      cancelClose()
    else closeSoon()
  }
  const leaveDocument = (event: PointerEvent) => {
    if (event.pointerType === 'mouse') closeSoon()
  }
  const pointer = () => {
    keyboard = false
  }
  const key = (event: KeyboardEvent) => {
    if (event.key === 'Tab') {
      keyboard = true
      cancelClose()
    }
  }
  const focusOut = () => {
    if (keyboard) queueMicrotask(closeSoon)
  }
  let unsubscribe = () => {}
  openPopover(anchor, content, () => {
    disposed = true
    cancelClose()
    stopExploring()
    unsubscribe()
    document.removeEventListener('pointermove', move)
    document.removeEventListener('pointerleave', leaveDocument)
    document.removeEventListener('pointerdown', pointer)
    document.removeEventListener('keydown', key)
    content.removeEventListener('focusout', focusOut)
    window.removeEventListener('resize', redraw)
    window.removeEventListener('scroll', position, true)
    context.clearPreview()
  })
  const panel = content.parentElement
  if (!panel) return
  panel.classList.add('avatar-ring-popover')
  const redraw = () => {
    position()
    drawModels()
    drawOptions()
  }
  position()
  drawModels()
  unsubscribe = library.subscribe((change) => {
    if (change !== 'states') drawModels()
    drawOptions()
  })
  document.addEventListener('pointermove', move)
  document.addEventListener('pointerleave', leaveDocument)
  document.addEventListener('pointerdown', pointer)
  document.addEventListener('keydown', key)
  content.addEventListener('focusout', focusOut)
  window.addEventListener('resize', redraw)
  window.addEventListener('scroll', position, true)
}
