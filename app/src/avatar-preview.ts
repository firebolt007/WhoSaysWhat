import { createAvatars } from './avatar'
import type {
  AvatarContext,
  AvatarService,
  AvatarSnapshot,
  ModelInfo,
} from './avatar'
const query = <T extends HTMLElement>(id: string): T =>
  document.querySelector<T>(`#${id}`)!
const collector = query<HTMLInputElement>('collector'),
  active = query<HTMLSelectElement>('active')
const lineA = query<HTMLInputElement>('line-a'),
  lineB = query<HTMLInputElement>('line-b')
const models = query<HTMLSelectElement>('models'),
  emotions = query<HTMLSelectElement>('emotions')
const file = query<HTMLInputElement>('model-file'),
  assets = query<HTMLInputElement>('model-assets')
const status = query<HTMLElement>('status'),
  appearance = query<HTMLElement>('appearance-status')
const importStatus = query<HTMLElement>('import-status'),
  remove = query<HTMLButtonElement>('delete')
const mouse = query<HTMLInputElement>('mouse-tracking'),
  save = query<HTMLElement>('save-status')
let service: AvatarService
let saving = false,
  importing = false,
  origin: 'loaded' | 'changed' = 'loaded'
const params = new URL(location.href).searchParams
for (const [key, input] of [
  ['collector', collector],
  ['active', active],
  ['lineA', lineA],
  ['lineB', lineB],
] as const) {
  const value = params.get(key)
  if (value && (key !== 'active' || value === 'A' || value === 'B'))
    input.value = value
}
const context = (): AvatarContext => {
  const lines = [
    { uuid: lineA.value.trim(), characterId: 'A' },
    { uuid: lineB.value.trim(), characterId: 'B' },
  ]
  if (!collector.value.trim() || lines.some((line) => !line.uuid))
    throw new Error('Enter a collection and both line UUIDs.')
  return {
    collectorId: collector.value.trim(),
    line: lines.find((line) => line.characterId === active.value)!,
    visibleLines: lines,
  }
}
function option(value: string, label: string): HTMLOptionElement {
  const element = document.createElement('option')
  element.value = value
  element.textContent = label
  return element
}
function emotionLabel(model: ModelInfo | undefined, id: string | null): string {
  if (model?.kind === 'image') return 'No expressions'
  if (!id)
    return model?.kind === 'pngtuber' ? 'Default / state 1' : 'Default / reset'
  const label = model?.emotions.find((item) => item.id === id)?.label ?? id
  return /^\d+$/.test(label) ? `State ${label}` : label
}
function update(snapshot: AvatarSnapshot): void {
  const ctx = snapshot.context,
    character = ctx?.line.characterId
  const avatar = snapshot.avatars.find((item) => item.characterId === character)
  const library = snapshot.models.filter(
    (model) => model.characterId === character,
  )
  const model = library.find((item) => item.id === avatar?.modelId)
  const ready = avatar?.status === 'ready'
  query('editing-context').textContent = ctx
    ? `Editing ${character} · ${ctx.collectorId} · ${ctx.line.uuid}`
    : 'Choose a collection and line'
  query('appearance-title').textContent =
    `Choose ${character ?? 'character'}'s appearance`
  query('import-title').textContent =
    `Import a model for ${character ?? 'character'}`
  query('import').textContent = importing
    ? 'Importing…'
    : `Import and select for ${character ?? 'character'}`
  query<HTMLButtonElement>('import').disabled = !ctx || importing
  models.replaceChildren(
    option('', 'No model'),
    ...library.map((item) => option(item.id, `${item.name} (${item.kind})`)),
  )
  models.value = avatar?.modelId ?? ''
  models.disabled = !ctx || saving
  emotions.replaceChildren(
    option('', emotionLabel(model, null)),
    ...(model?.emotions ?? []).map((item) =>
      option(item.id, emotionLabel(model, item.id)),
    ),
  )
  emotions.value = avatar?.emotionId ?? ''
  emotions.disabled = !ready || !model?.emotions.length || saving
  query('emotion-help').textContent = !model
    ? 'Select or import a model first.'
    : model.kind === 'image'
      ? 'Static images do not have expressions.'
      : model.emotions.length
        ? 'Choose a source expression or state. Numbered states are kept as numbered states; their emotion is not guessed.'
        : model.kind === 'pngtuber'
          ? 'This model contains one source state. There are no additional expressions to choose.'
          : 'This model declares no selectable expressions.'
  query('movement-info').textContent = !ready
    ? ''
    : model?.kind === 'image'
      ? 'This is a static image; it does not follow the mouse.'
      : avatar.supportsMouseTracking
        ? 'This character supports mouse movement. Move inside the scene with Mouse tracking enabled.'
        : 'This model’s current state defines no supported mouse movement. Automatic animation can still play.'
  remove.disabled = !model || saving
  query<HTMLButtonElement>('verify-save').disabled = !avatar?.saved || saving
  save.dataset.state = saving ? 'saving' : avatar?.saved ? 'saved' : 'empty'
  save.textContent = saving
    ? 'Saving…'
    : avatar?.saved
      ? origin === 'loaded'
        ? 'Restored from this browser'
        : 'Saved in this browser'
      : 'No saved appearance for this line yet'
  appearance.textContent =
    avatar?.error ??
    (avatar?.status === 'loading'
      ? 'Loading selected model…'
      : ctx
        ? `${ctx.collectorId} → ${character} / ${ctx.line.uuid} → ${model?.name ?? 'No model'} → ${model ? emotionLabel(model, avatar?.emotionId ?? null) : '—'}`
        : '')
  mouse.checked = snapshot.mouseTracking
  const visible = snapshot.avatars.filter((item) => item.status === 'ready')
  query('scene-empty').hidden = visible.length > 0
  const loading = snapshot.avatars.some((item) => item.status === 'loading')
  const failed = snapshot.avatars.some((item) => item.status === 'error')
  query('scene-empty').querySelector('strong')!.textContent = loading
    ? 'Loading selected models…'
    : failed
      ? 'A model could not load'
      : 'No models selected'
  query('scene-empty').querySelector('span')!.textContent = loading
    ? 'Mouse controls become available when loading finishes.'
    : failed
      ? 'Read the message below, then select or re-import a model.'
      : 'Import a model below, or select one from the model list.'

  query('mouse-help').textContent = !snapshot.mouseTracking
    ? 'Mouse tracking is off. Expressions and automatic animations still work.'
    : visible.some((item) => item.supportsMouseTracking)
      ? 'Mouse tracking is on: move inside the scene. Both supported characters respond; clicks do not choose expressions.'
      : visible.length
        ? 'These models have no mouse-controlled movement in their current states. Choose expressions below.'
        : 'Import a model to try its movement and expressions.'
  query('avatar-cards').replaceChildren(
    ...snapshot.avatars.map((item) => {
      const info = snapshot.models.find(
        (candidate) => candidate.id === item.modelId,
      )
      const card = document.createElement('div')
      card.className = 'avatar-card'
      card.dataset.active = String(item.characterId === character)
      const title = document.createElement('strong')
      title.textContent = `${item.characterId}${item.characterId === character ? ' · editing' : ''}`
      const name = document.createElement('p')
      name.textContent = info
        ? `${info.name} · ${emotionLabel(info, item.emotionId)}`
        : 'No model selected'
      const state = document.createElement('small')
      state.textContent = `${item.status} · ${item.saved ? 'saved locally' : 'no saved choice'} · ${item.uuid}`
      card.append(title, name, state)
      return card
    }),
  )
  query('model-notes').hidden = !model?.warnings.length
  query('model-warnings').replaceChildren(
    ...(model?.warnings ?? []).map((warning) => {
      const li = document.createElement('li')
      li.textContent = warning
      return li
    }),
  )
  const canvas = query('avatar-host').querySelector('canvas')
  if (canvas) canvas.dataset.avatarCount = String(visible.length)
}
async function run(
  operation: () => Promise<unknown>,
  persist = false,
): Promise<void> {
  if (persist) {
    saving = true
    origin = 'changed'
    update(service.getSnapshot())
  }
  try {
    await operation()
    status.textContent = 'Ready'
    status.dataset.state = 'ready'
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : String(error)
    status.dataset.state = 'error'
  } finally {
    saving = false
    if (service) update(service.getSnapshot())
  }
}
async function openContext(): Promise<void> {
  const next = context()
  origin = 'loaded'
  await service.setContext(next)
  const url = new URL(location.href)
  for (const [key, value] of Object.entries({
    collector: next.collectorId,
    active: next.line.characterId,
    lineA: next.visibleLines![0]!.uuid,
    lineB: next.visibleLines![1]!.uuid,
  }))
    url.searchParams.set(key, value)
  history.replaceState(null, '', url)
}
query('open').onclick = () => void run(openContext)
for (const input of [collector, active, lineA, lineB])
  input.onchange = () => {
    if (service) void run(openContext)
  }
models.onchange = () => {
  const value = models.value || null
  void run(() => service.selectModel(value), true)
}
emotions.onchange = () => {
  const value = emotions.value || null
  void run(() => service.setEmotion(value), true)
}
mouse.onchange = () => service.setMouseTracking(mouse.checked)
query('verify-save').onclick = () => location.reload()
remove.onclick = () =>
  void run(async () => {
    if (
      confirm(
        'Delete this model and its appearance references in all collections?',
      )
    )
      await service.deleteModel(models.value)
  }, true)
const progressLabels: Record<string, string> = {
  'loading-runtime': 'Preparing converter for the first import…',
  'loading-converter': 'Loading model converter…',
  converting: 'Converting model layers and animation settings…',
  'extracting-archive': 'Unpacking model files…',
  'preparing-model': 'Preparing model…',
  'resizing-textures': 'Resizing Live2D textures…',
}
query('import').onclick = () =>
  void run(async () => {
    const selected = file.files?.[0]
    if (!selected) throw new Error('Choose a model file first')
    const captured = service.getSnapshot().context
    if (!captured) throw new Error('Choose a context first')
    importing = true
    importStatus.dataset.state = 'loading'
    update(service.getSnapshot())
    try {
      const model = await service.importModel(
        captured.line.characterId,
        selected,
        {
          assets: Array.from(assets.files ?? []),
          entry: query<HTMLInputElement>('entry').value.trim() || undefined,
          maxTextureSize:
            Number(query<HTMLSelectElement>('texture-size').value) || undefined,
          onProgress: (phase) => {
            importStatus.textContent = progressLabels[phase] ?? phase
          },
        },
      )
      const current = service.getSnapshot().context
      if (
        current?.collectorId === captured.collectorId &&
        current.line.uuid === captured.line.uuid &&
        current.line.characterId === captured.line.characterId
      ) {
        origin = 'changed'
        await service.selectModel(model.id)
      }
      importStatus.textContent = `Imported ${model.name} for ${captured.line.characterId}. Model files are stored in this browser.`
      importStatus.dataset.state = 'ready'
      file.value = ''
    } catch (error) {
      importStatus.dataset.state = 'error'
      importStatus.textContent =
        error instanceof Error ? error.message : String(error)
      throw error
    } finally {
      importing = false
      update(service.getSnapshot())
    }
  })
void run(async () => {
  service = await createAvatars({ host: query('avatar-host') })
  service.subscribe(update)
  await openContext()
  query<HTMLButtonElement>('open').disabled = false
  mouse.disabled = false
})
addEventListener('pagehide', (event) => {
  if (!event.persisted) service?.dispose()
})
