import { test, expect, type Page } from '@playwright/test'
import { statesIn } from '../../src/image/states'
import type {
  AvatarContext,
  AvatarService,
  ModelInfo,
} from '../../src/avatar'
declare global {
  interface Window {
    avatars: AvatarService
  }
}
const lineA = { uuid: 'same-uuid', characterId: 'A' },
  lineB = { uuid: 'b-line', characterId: 'B' }
const context = (
  collectorId = 'favorites',
  characterId = 'A',
): AvatarContext => ({
  collectorId,
  line: characterId === 'A' ? lineA : lineB,
  visibleLines: [lineA, lineB],
})
async function start(page: Page): Promise<void> {
  await page.route('**/avatar-test.html', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><div id="host" style="width:900px;height:400px"></div><input id="file" type="file">',
    }),
  )
  await page.goto('/avatar-test.html')
  await page.evaluate(async () => {
    const path = '/src/avatar/index.ts'
    const { createAvatars } = await import(path)
    window.avatars = await createAvatars({
      host: document.querySelector('#host')!,
    })
  })
}
async function useContext(
  page: Page,
  collector = 'favorites',
  character = 'A',
): Promise<void> {
  await page.evaluate(
    (value) => window.avatars.setContext(value),
    context(collector, character),
  )
}
async function upload(
  page: Page,
  characterId: string,
  path: string,
): Promise<ModelInfo> {
  await page.locator('#file').setInputFiles(path)
  return page.evaluate(
    async (id) =>
      window.avatars.importModel(
        id,
        (document.querySelector('#file') as HTMLInputElement).files![0]!,
        { maxTextureSize: 1024 },
      ),
    characterId,
  )
}
const select = (page: Page, id: string | null) =>
  page.evaluate((value) => window.avatars.selectModel(value), id)
const snapshot = (page: Page) =>
  page.evaluate(() => window.avatars.getSnapshot())
const png = 'untitled-pixi-live2d-engine/pngtuber/tests/fixtures/layered-package.zip'
const image =
  'app/public/models/layered-demo/layers/67f7b418c23281a77805e39e.png'
async function alpha(page: Page): Promise<number> {
  return page.locator('canvas').evaluate((canvas) => {
    const gl = (canvas as HTMLCanvasElement).getContext('webgl2')!
    const pixels = new Uint8Array(canvas.width * canvas.height * 4)
    gl.readPixels(
      0,
      0,
      canvas.width,
      canvas.height,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      pixels,
    )
    let left = 0,
      right = 0
    for (let i = 3; i < pixels.length; i += 4)
      if (pixels[i]! > 0) {
        if (((i - 3) / 4) % canvas.width < canvas.width / 2) left++
        else right++
      }
    return Math.min(left, right)
  })
}

test('one Pixi canvas renders PNGTuber and image; snapshots are scoped to collector, line and owner', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await start(page)
  await useContext(page)
  const first = await upload(page, 'A', png),
    second = await upload(page, 'A', png),
    still = await upload(page, 'B', image)
  expect(second.name).not.toBe(first.name)
  await select(page, first.id)
  await page.evaluate(() => window.avatars.setEmotion('state:1'))
  await select(page, second.id)
  expect((await snapshot(page)).avatars[0]!.emotionId).toBeNull()
  await select(page, first.id)
  expect((await snapshot(page)).avatars[0]!.emotionId).toBe('state:1')
  await useContext(page, 'favorites', 'B')
  await select(page, still.id)
  expect((await snapshot(page)).avatars.map((item) => item.status)).toEqual([
    'ready',
    'ready',
  ])
  expect(await page.locator('canvas').count()).toBe(1)
  await expect.poll(() => alpha(page)).toBeGreaterThan(1000)
  // An image's expressions are its owner's states; a demo character gets
  // the usercustomed set.
  expect(
    (await snapshot(page)).models.find((item) => item.id === still.id)!
      .emotions,
  ).toEqual(
    statesIn('usercustomed').map(([id, state]) => ({
      id,
      label: state.label,
      emoji: state.icon,
    })),
  )
  await useContext(page, 'other', 'A')
  expect((await snapshot(page)).avatars[0]!.modelId).toBeNull()
  await select(page, second.id)
  await useContext(page, 'favorites', 'A')
  expect((await snapshot(page)).avatars[0]!.modelId).toBe(first.id)
  const invalid = await page.evaluate(async (id) => {
    try {
      await window.avatars.selectModel(id)
      return false
    } catch {
      return true
    }
  }, still.id)
  expect(invalid).toBe(true)
  const third = await page.evaluate(async () => {
    try {
      await window.avatars.setContext({
        collectorId: 'x',
        line: { uuid: '1', characterId: 'A' },
        visibleLines: [
          { uuid: '1', characterId: 'A' },
          { uuid: '2', characterId: 'B' },
          { uuid: '3', characterId: 'C' },
        ],
      })
      return false
    } catch {
      return true
    }
  })
  expect(third).toBe(true)
  await page.screenshot({ path: '/tmp/pixi-avatar-mixed.png' })
  await page.evaluate(() => window.avatars.dispose())
  await start(page)
  await useContext(page, 'favorites', 'A')
  expect((await snapshot(page)).avatars[0]!.emotionId).toBe('state:1')
  await useContext(page, 'duplicate', 'A')
  await select(page, first.id)
  await page.evaluate(() => window.avatars.setEmotion('state:1'))
  await page.evaluate((value) => window.avatars.setContext(value), {
    collectorId: 'favorites',
    line: { uuid: 'another-line', characterId: 'A' },
  })
  expect((await snapshot(page)).avatars[0]!.modelId).toBeNull()
  await select(page, second.id)
  await useContext(page, 'favorites', 'A')
  expect((await snapshot(page)).avatars[0]!.modelId).toBe(first.id)
  await page.evaluate((id) => window.avatars.deleteModel(id), first.id)
  expect((await snapshot(page)).avatars[0]!.modelId).toBeNull()
  await useContext(page, 'duplicate', 'A')
  expect((await snapshot(page)).avatars[0]!.modelId).toBeNull()
  const removed = await page.evaluate(async (id) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('whosayswhat.avatar')
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    const tx = db.transaction(['models', 'packages', 'appearances'])
    const values = await Promise.all(
      ['models', 'packages'].map(
        (name) =>
          new Promise<unknown>((resolve) => {
            const req = tx.objectStore(name).get(id)
            req.onsuccess = () => resolve(req.result)
          }),
      ),
    )
    db.close()
    return values.every((value) => value === undefined)
  }, first.id)
  expect(removed).toBe(true)
  await useContext(page, 'other', 'A')
  expect((await snapshot(page)).avatars[0]!.modelId).toBe(second.id)
  expect(errors).toEqual([])
})

test('PNGTuber state and physics remain independent between two instances; RAR import works', async ({
  page,
}) => {
  await start(page)
  await useContext(page)
  const a = await upload(page, 'A', png)
  const b = await upload(
    page,
    'B',
    'untitled-pixi-live2d-engine/pngtuber/tests/fixtures/layered-package.rar',
  )
  await select(page, a.id)
  await page.evaluate(() => window.avatars.setEmotion('state:1'))
  await useContext(page, 'favorites', 'B')
  await select(page, b.id)
  expect((await snapshot(page)).avatars.map((item) => item.emotionId)).toEqual([
    'state:1',
    null,
  ])
  await expect.poll(() => alpha(page)).toBeGreaterThan(1000)
  expect(await page.locator('canvas').count()).toBe(1)
  await page.evaluate(() => window.avatars.setEmotion('state:1'))
  await useContext(page, 'favorites', 'A')
  await page.evaluate(() => window.avatars.setEmotion(null))
  expect((await snapshot(page)).avatars.map((item) => item.emotionId)).toEqual([
    null,
    'state:1',
  ])
})

test('raw conversion is lazy and stored packages reopen without Python', async ({
  page,
}) => {
  test.setTimeout(180000)
  test.skip(process.env.AVATAR_PYODIDE !== '1', 'Downloads Python/Pillow')
  const requests: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/pyodide/')) requests.push(request.url())
  })
  await start(page)
  await useContext(page)
  expect(requests).toEqual([])
  await page.locator('#file').setInputFiles({
    name: 'broken.pngRemix',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('bad'),
  })
  const rejected = await page.evaluate(async () => {
    try {
      await window.avatars.importModel(
        'A',
        (document.querySelector('#file') as HTMLInputElement).files![0]!,
      )
      return false
    } catch {
      return true
    }
  })
  expect(rejected).toBe(true)
  const model = await upload(
    page,
    'A',
    process.env.AVATAR_REMIX ?? 'untitled-pixi-live2d-engine/pngtuber/tests/fixtures/layered-demo.pngRemix',
  )
  const emotion = model.emotions[0]?.id ?? null
  await select(page, model.id)
  await page.evaluate((id) => window.avatars.setEmotion(id), emotion)
  expect(requests.length).toBeGreaterThan(0)
  await page.evaluate(() => window.avatars.dispose())
  requests.length = 0
  await start(page)
  await useContext(page)
  expect((await snapshot(page)).avatars[0]!.emotionId).toBe(emotion)
  expect(requests).toEqual([])
  const plus = await upload(
    page,
    'A',
    'untitled-pixi-live2d-engine/pngtuber/tests/fixtures/layered-demo.save',
  )
  await select(page, plus.id)
  expect((await snapshot(page)).avatars[0]!.status).toBe('ready')
  // Use the fixture bytes from Node, since tests/ is not a public website folder.
  const plusSource = JSON.parse(
    await (
      await import('node:fs/promises')
    ).readFile('untitled-pixi-live2d-engine/pngtuber/tests/fixtures/layered-demo.save', 'utf8'),
  ) as Record<string, unknown>
  const external = await page.evaluate(async (data) => {
    const layer = (
      data as Record<string, { imageData?: string; path?: string }>
    )['0']!
    const bytes = Uint8Array.from(atob(layer.imageData!), (char) =>
      char.charCodeAt(0),
    )
    delete layer.imageData
    layer.path = 'art/body.png'
    const entry = new File([JSON.stringify({ '0': layer })], 'external.save')
    const companion = new File([entry], 'external.save')
    const image = new File([bytes], 'body.png')
    Object.defineProperty(companion, 'webkitRelativePath', {
      value: 'Hero/external.save',
    })
    Object.defineProperty(image, 'webkitRelativePath', {
      value: 'Hero/art/body.png',
    })
    const result = await window.avatars.importModel('A', entry, {
      assets: [companion, image],
    })
    await window.avatars.selectModel(result.id)
    return window.avatars.getSnapshot().avatars[0]!.status
  }, plusSource)
  expect(external).toBe('ready')
})

test('real Live2D upload renders beside PNGTuber in one context and restores expressions', async ({
  page,
}) => {
  test.setTimeout(120000)
  test.skip(!process.env.AVATAR_LIVE2D, 'Requires a local test model archive')
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await start(page)
  await useContext(page)
  const live = await upload(page, 'A', process.env.AVATAR_LIVE2D!)
  const layered = await upload(page, 'B', png)
  await select(page, live.id)
  expect(live.emotions.length).toBeGreaterThan(0)
  await page.evaluate(
    (id) => window.avatars.setEmotion(id),
    live.emotions[0]!.id,
  )
  await useContext(page, 'favorites', 'B')
  await select(page, layered.id)
  expect((await snapshot(page)).avatars.map((item) => item.status)).toEqual([
    'ready',
    'ready',
  ])
  await expect.poll(() => alpha(page)).toBeGreaterThan(1000)
  expect(await page.locator('canvas').count()).toBe(1)
  await page.screenshot({ path: '/tmp/pixi-avatar-live2d.png' })
  await page.evaluate(() => window.avatars.dispose())
  await start(page)
  await useContext(page)
  expect((await snapshot(page)).avatars[0]!.emotionId).toBe(
    live.emotions[0]!.id,
  )
  await page.evaluate(() => window.avatars.setEmotion(null))
  expect(errors).toEqual([])
})

test('failed Live2D uploads release file URLs and keep the previous rendered model', async ({
  page,
}) => {
  await page.route('**/avatar-test-engine.js', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `export {FileLoader} from '/@fs${process.cwd()}/untitled-pixi-live2d-engine/dist/index.es.js'`,
    }),
  )
  await start(page)
  await useContext(page)
  const good = await upload(page, 'A', png)
  await select(page, good.id)
  const result = await page.evaluate(async () => {
    const data = new File(
      [
        JSON.stringify({
          Version: 3,
          FileReferences: { Moc: 'bad.moc3', Textures: [] },
        }),
      ],
      'bad.model3.json',
    )
    const model = await window.avatars.importModel('A', data, {
      assets: [new File(['invalid moc data'], 'bad.moc3')],
    })
    let rejected = false
    try {
      await window.avatars.selectModel(model.id)
    } catch {
      rejected = true
    }
    // Live2D Core is lazy; importing its module is valid after the first attempt.
    const endpoint = '/avatar-test-engine.js'
    const module = await import(endpoint)
    const before = Object.keys(module.FileLoader.filesMap).length
    try {
      await window.avatars.selectModel(model.id)
    } catch {
      /* Retry must release its URLs too. */
    }
    return {
      rejected,
      before,
      after: Object.keys(module.FileLoader.filesMap).length,
      snapshot: window.avatars.getSnapshot(),
    }
  })
  expect(result.rejected).toBe(true)
  expect(result.before).toBe(0)
  expect(result.after).toBe(result.before)
  expect(result.snapshot.avatars[0]!.status).toBe('error')
  expect(await page.locator('canvas').count()).toBe(1)
  await select(page, good.id)
  expect((await snapshot(page)).avatars[0]!.status).toBe('ready')
})

test('preview explains expressions and saving, and restores the active context and selected expression after reload', async ({
  page,
}) => {
  await page.goto('/avatar-preview.html')
  await expect(page.locator('#status')).toHaveText('Ready')
  await expect(page.locator('#save-status')).toHaveText(
    'No saved appearance for this line yet',
  )
  await page.locator('#model-file').setInputFiles(png)
  await page.locator('#import').click()
  await expect(page.locator('#import-status')).toHaveAttribute(
    'data-state',
    'ready',
  )
  await page.locator('#emotions').selectOption('state:1')
  await expect(page.locator('#save-status')).toHaveText('Saved in this browser')
  const model = await page.locator('#models').inputValue()
  await page.locator('#verify-save').click()
  await expect(page.locator('#emotions')).toHaveValue('state:1')
  await expect(page.locator('#models')).toHaveValue(model)
  await expect(page.locator('#save-status')).toHaveText(
    'Restored from this browser',
  )
  await page.locator('#collector').fill('study')
  await page.locator('#open').click()
  await expect(page.locator('#save-status')).toHaveText(
    'No saved appearance for this line yet',
  )
  await expect(page.locator('#models')).toHaveValue('')
  await page.locator('#collector').fill('favorites')
  await page.locator('#open').click()
  await expect(page.locator('#models')).toHaveValue(model)
  await expect(page.locator('#emotions')).toHaveValue('state:1')
  await page.locator('#active').selectOption('B')
  await expect(page.locator('#editing-context')).toContainText('Editing B')
  await page.locator('#model-file').setInputFiles(image)
  await page.locator('#import').click()
  await expect(page.locator('#import-status')).toHaveAttribute(
    'data-state',
    'ready',
  )
  // An image offers its owner's states; a demo character gets usercustomed.
  await expect(page.locator('#emotions')).toBeEnabled()
  await page.locator('#emotions').selectOption('happy')
  await expect(page.locator('#save-status')).toHaveText('Saved in this browser')
  await page.locator('#verify-save').click()
  await expect(page.locator('#active')).toHaveValue('B')
  await expect(page.locator('#emotions')).toHaveValue('happy')
  await expect(page.locator('#save-status')).toHaveText(
    'Restored from this browser',
  )
})

// Supplied artwork stays outside the repository. These checks use the real browser converter.
test('supplied LongCat follows canvas pointer input and supplied inm uses correctly cropped mouth/hair geometry', async ({
  page,
}) => {
  test.setTimeout(180000)
  test.skip(
    !process.env.AVATAR_LONGCAT || !process.env.AVATAR_INM,
    'Requires local user-supplied files',
  )
  await start(page)
  await useContext(page)
  const cat = await upload(page, 'A', process.env.AVATAR_LONGCAT!)
  await select(page, cat.id)
  expect(cat.emotions).toEqual([])
  expect((await snapshot(page)).avatars[0]!.supportsMouseTracking).toBe(true)
  const freezeAndAdvance = async () =>
    page.evaluate(() => {
      const scene = (
        window.avatars as unknown as {
          scene: {
            app: { ticker: { stop(): void }; render(): void }
            instances: Map<
              string,
              { model: { update(ms: number): void; children: { x: number }[] } }
            >
          }
        }
      ).scene
      scene.app.ticker.stop()
      const model = scene.instances.get('A')!.model
      for (let i = 0; i < 240; i++) model.update(16)
      scene.app.render()
      return model.children[0]!.x
    })
  await freezeAndAdvance()
  const box = (await page.locator('canvas').boundingBox())!
  await page.mouse.move(box.x + 2, box.y + box.height / 2)
  const left = await freezeAndAdvance()
  await page.mouse.move(box.x + box.width - 2, box.y + box.height / 2)
  const right = await freezeAndAdvance()
  expect(right - left).toBeGreaterThan(50)
  await page.evaluate(() => window.avatars.setMouseTracking(false))
  const neutral = await freezeAndAdvance()
  await page.mouse.move(box.x + 2, box.y + box.height / 2)
  expect(await freezeAndAdvance()).toBeCloseTo(neutral, 1)
  await page.evaluate(() => window.avatars.setMouseTracking(true))
  const inm = await upload(page, 'B', process.env.AVATAR_INM!)
  await useContext(page, 'favorites', 'B')
  await select(page, inm.id)
  expect(inm.emotions).toHaveLength(8)
  const atlas = await page.evaluate(() => {
    const scene = (
      window.avatars as unknown as {
        scene: {
          app: { render(): void }
          instances: Map<
            string,
            {
              model: {
                metadata: {
                  nodes: unknown[]
                  layers: {
                    name: string
                    image_width: number
                    sprite_type: string
                  }[]
                }
                sprites: {
                  visible: boolean
                  texture: { frame: { width: number } }
                }[]
              }
            }
          >
        }
      }
    ).scene
    const model = scene.instances.get('B')!.model
    const index = model.metadata.layers.findIndex(
      (layer) => layer.name === '嘴1',
    )
    scene.app.render()
    return {
      nodes: model.metadata.nodes.length,
      appendages: model.metadata.layers.filter(
        (layer) => layer.sprite_type === 'WiggleApp',
      ).length,
      width: model.sprites[index]!.texture.frame.width,
      expected: Math.floor(model.metadata.layers[index]!.image_width / 14),
    }
  })
  expect(atlas.nodes).toBeGreaterThan(49)
  expect(atlas.appendages).toBe(9)
  expect(atlas.width).toBe(atlas.expected)
  await page.evaluate(() => window.avatars.setEmotion('state:1'))
  await page
    .locator('canvas')
    .screenshot({ path: '/tmp/avatar-supplied-models-fixed.png' })
  await page.evaluate(() => window.avatars.dispose())
  await start(page)
  await useContext(page, 'favorites', 'B')
  expect((await snapshot(page)).avatars.map((item) => item.modelId)).toEqual([
    cat.id,
    inm.id,
  ])
  expect((await snapshot(page)).avatars[1]!.emotionId).toBe('state:1')
})
