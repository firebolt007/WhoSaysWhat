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

/** Centre-to-centre distances along the arcs, px (prototype/pickers/radial.ts). */
const PITCH = { inner: 46, outer: 39 }
/** The arcs' spans, degrees: models; one row of options, or each of two. */
const SPAN = { models: 144, options: 148, half: 68 }

/**
 * The stage's arcs (UI_IMPLEMENTATION_V2 "Model and expression arcs"): the
 * inner one holds the models, then 「沿用」 and 「管理模型」; the outer one the
 * expressions of the model shown, and its motions on a second arc. A row
 * longer than its arc scrolls one item at a time, with ‹ and › at its ends,
 * the wheel or a trackpad, wrapping round. A transient view: hovering never
 * writes collection data.
 */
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
  content.classList.toggle('reverse', right)
  // The line's model shows its options at once.
  let explored = context.read().model?.id
  let disposed = false
  let centerX = 0,
    centerY = 0,
    radius = 164,
    inner = 112
  let closeTimer: ReturnType<typeof setTimeout> | undefined
  // Pending hover previews of a model (cancelled by a click or by closing).
  const pending = new Set<() => void>()
  const stopExploring = () => pending.forEach((cancel) => cancel())
  let keyboard = false
  /** Where each row's window starts. */
  const offsets = { model: 0, state: 0, motion: 0 }
  const position = () => {
    const trigger = refreshPopoverAnchor()
    if (!trigger || !content.parentElement) return
    const rect = trigger.getBoundingClientRect()
    const width = Math.min(420, innerWidth - 16)
    // Outer arc 164px, inner 112px, smaller when the window is.
    radius = Math.min(164, (innerWidth - 68) / 2, (innerHeight - 88) / 2)
    inner = radius - 52
    const height = radius * 2 + 72
    const left = Math.max(
      8,
      Math.min(
        rect.x + rect.width / 2 - (right ? width - 68 : 68),
        innerWidth - width - 8,
      ),
    )
    // On a phone the arcs stay above the dialogue box.
    const narrow = innerWidth <= 660
    const dialogue = narrow
      ? document.querySelector('.dialogue-box')?.getBoundingClientRect().top
      : undefined
    const top = Math.max(
      8,
      Math.min(
        rect.y + rect.height / 2 - height / 2,
        innerHeight - height - 8,
        (dialogue ?? Infinity) - height,
      ),
    )
    // The arcs open a little beside the portrait, towards the stage.
    const shift = narrow ? 0 : Math.min(44, rect.width * 0.14) * (right ? -1 : 1)
    centerX = Math.max(
      right ? radius + 24 : 28,
      Math.min(
        rect.x + rect.width / 2 - left + shift,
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
    content.style.setProperty('--inner-radius', `${inner}px`)
    content.style.setProperty('--outer-radius', `${radius}px`)
  }
  const place = (pick: HTMLElement, angle: number, outer: boolean) => {
    pick.style.setProperty('--angle', `${angle}deg`)
    pick.style.setProperty('--direction', right ? '-1' : '1')
    pick.classList.add('avatar-ring-item', outer ? 'outer' : 'inner')
  }
  const bubble = (
    label: string,
    icon: HTMLElement,
    action: () => void,
    tip = label,
  ) => {
    const pick = button('', action, 'avatar-choice', label)
    pick.removeAttribute('title')
    pick.append(icon, element('small', '', tip))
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
      const selected = kind
        ? model &&
          (kind === 'state' ? saved.stateId : saved.motionId) ===
            (pick.dataset.choiceId || null)
        : model && saved.source === 'line'
      pick.setAttribute('aria-pressed', String(selected))
    }
  }

  /**
   * One row on an arc, centred on `middle` (degrees) within `span`: as many
   * items as fit at the row's pitch, then `fixed` (they never scroll). A
   * longer row shows a window with ‹ and › at its ends; each step moves it
   * one item, wrapping round, and the choice in use starts in view. The
   * items keep their elements while the window moves.
   */
  const wheel = (
    host: HTMLElement,
    kind: keyof typeof offsets,
    items: HTMLButtonElement[],
    middle: number,
    span: number,
    fixed: HTMLButtonElement[] = [],
  ) => {
    const outer = kind !== 'model'
    const label = { state: '表情', motion: '动作', model: '模型' }[kind]
    const distance = outer ? radius : inner
    const pitch = outer ? PITCH.outer : PITCH.inner
    const step =
      (2 * Math.asin(Math.min(0.96, pitch / (2 * distance))) * 180) / Math.PI
    const slots = Math.max(3, 1 + Math.floor(span / step) - fixed.length)
    const scrollable = items.length > slots
    const count = scrollable ? slots - 2 : items.length
    const size = count + (scrollable ? 2 : 0) + fixed.length
    const start = middle - (step * (size - 1)) / 2
    const angleAt = (slot: number) => start + step * slot
    const arc = element('div', `avatar-ring-arc ${kind}`)
    arc.setAttribute('role', 'group')
    arc.setAttribute('aria-label', label)
    host.append(arc)
    const n = items.length
    if (scrollable) {
      const saved = context.read()
      const active = items.findIndex((pick) =>
        outer
          ? (pick.dataset.choiceId || null) ===
            (kind === 'state' ? saved.stateId : saved.motionId)
          : saved.source === 'line' && pick.dataset.modelId === saved.model?.id,
      )
      offsets[kind] %= n
      const shown = (active - offsets[kind] + n) % n
      if (active >= 0 && shown >= count) offsets[kind] = (active - count + 1 + n) % n
    }
    /** The two end controls: their chevrons follow the arc. */
    const arrow = (delta: -1 | 1) => {
      const icon = element('span', 'arc-arrow')
      icon.setAttribute('aria-hidden', 'true')
      const pick = bubble(
        `${delta < 0 ? '上一个' : '下一个'}${label}`,
        icon,
        () => advance(delta),
      )
      pick.classList.add('stepper')
      const angle = angleAt(delta < 0 ? 0 : count + 1)
      place(pick, angle, outer)
      icon.style.transform = `rotate(${angle * (right ? -1 : 1) + 90 + (delta < 0 ? 180 : 0)}deg)`
      return pick
    }
    const previous = scrollable ? arrow(-1) : undefined
    const next = scrollable ? arrow(1) : undefined
    if (previous) arc.append(previous)
    let visible: HTMLButtonElement[] = []
    const paint = (direction = 0) => {
      const before = visible
      visible = Array.from(
        { length: count },
        (_, i) => items[(i + offsets[kind]) % n]!,
      )
      for (const pick of before) if (!visible.includes(pick)) pick.remove()
      const entering = visible.filter((pick) => !before.includes(pick))
      // In tab order with the rest: new items join at the end they come in.
      if (direction < 0 && previous) previous.after(...entering)
      else if (next) next.before(...entering)
      else arc.append(...entering)
      visible.forEach((pick, index) =>
        place(pick, angleAt(index + (scrollable ? 1 : 0)), outer),
      )
      markSelections()
    }
    const advance = (delta: number) => {
      stopExploring()
      offsets[kind] = (offsets[kind] + delta + n) % n
      paint(delta)
    }
    if (next) arc.append(next)
    paint()
    fixed.forEach((pick, i) => {
      place(pick, angleAt(count + (scrollable ? 2 : 0) + i), outer)
      arc.append(pick)
    })
    if (scrollable) {
      // A trackpad sends many small deltas: one step at most every 155ms.
      let last = -Infinity
      arc.addEventListener(
        'wheel',
        (event) => {
          if (event.ctrlKey) return
          event.preventDefault()
          const amount =
            Math.abs(event.deltaY) >= Math.abs(event.deltaX)
              ? event.deltaY
              : event.deltaX
          if (!amount || event.timeStamp - last < 155) return
          last = event.timeStamp
          advance(Math.sign(amount))
        },
        { passive: false },
      )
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
      const name = kind === 'state' ? '表情' : '动作'
      const items = [
        { id: null, label: '默认', emoji: '◌' },
        ...(kind === 'state' ? model.states : model.motions),
      ].map((option) => {
        const choice =
          kind === 'state' ? { stateId: option.id } : { motionId: option.id }
        const pick = bubble(
          `${name}：${option.emoji} ${option.label}`,
          element('span', 'avatar-state-icon', option.emoji),
          () => save(model.id, choice),
          option.label,
        )
        pick.classList.add(kind)
        pick.dataset.modelId = model.id
        pick.dataset.channel = kind
        pick.dataset.choiceId = option.id ?? ''
        pick.onpointerenter = pick.onfocus = () =>
          context.preview(model.id, choice)
        return pick
      })
      // One row centred; two split above and below the middle.
      const middle = groups.length === 1 ? 0 : group === 0 ? -44 : 44
      wheel(options, kind, items, middle, groups.length === 1 ? SPAN.options : SPAN.half)
    })
  }
  const explore = async (model: AvatarModel, preview = true) => {
    stopExploring()
    if (explored !== model.id) {
      explored = model.id
      offsets.state = offsets.motion = 0
    }
    if (preview) context.preview(model.id)
    drawOptions()
    try {
      await library.package(model.id)
      if (!disposed && explored === model.id) drawOptions()
    } catch (error) {
      if (!disposed && explored === model.id) notify(String(error))
    }
  }
  /** After a save: the options of the model the line now shows. */
  const showSaved = () => {
    const current = context.read().model
    if (current) void explore(current, false)
    else {
      explored = undefined
      drawOptions()
    }
  }
  const drawModels = () => {
    // Old orbs are gone: forget their pending previews.
    stopExploring()
    pending.clear()
    models.replaceChildren()
    const picks = library.list(context.characterId).map((model) => {
      const pick = bubble(model.name, thumbnail(model, context.name[0]!), () => {
        save(model.id)
        showSaved()
      })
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
      return pick
    })
    const inherit = bubble(
      inheritLabel(context.read()),
      element('span', 'avatar-state-icon', '↶'),
      () => {
        save(null)
        showSaved()
      },
    )
    inherit.dataset.inherit = 'true'
    const gear = bubble('管理模型', element('span', 'avatar-state-icon', '⚙'), manage)
    gear.classList.add('manage')
    wheel(models, 'model', picks, 0, SPAN.models, [inherit, gear])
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
  showSaved()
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
