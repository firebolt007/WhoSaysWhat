import { readFile } from 'node:fs/promises'
import { test, expect } from '@playwright/test'

test('built preview imports an archive, converts in Python and restores state under a Pages prefix', async ({
  page,
}) => {
  test.setTimeout(180000)
  const errors: string[] = []
  const failed: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('response', (response) => {
    if (response.status() >= 400) failed.push(response.url())
  })
  await page.goto('/WhoSaysWhat/avatar-preview.html')
  await expect(page.locator('#status')).toHaveText('Ready')
  await page
    .locator('#model-file')
    .setInputFiles('untitled-pixi-live2d-engine/pngtuber/tests/fixtures/layered-package.rar')
  await page.locator('#import').click()
  await expect(page.locator('#import-status')).toHaveAttribute(
    'data-state',
    'ready',
  )
  await expect(page.locator('#avatar-host canvas')).toHaveAttribute(
    'data-avatar-count',
    '1',
  )
  await page.locator('#emotions').selectOption('state:1')
  await page.reload()
  await expect(page.locator('#emotions')).toHaveValue('state:1')
  await page.locator('#active').selectOption('B')
  await page.locator('#open').click()
  await page
    .locator('#model-file')
    .setInputFiles('untitled-pixi-live2d-engine/pngtuber/tests/fixtures/layered-demo.pngRemix')
  await page.locator('#import').click()
  await expect(page.locator('#import-status')).toHaveAttribute(
    'data-state',
    'ready',
    { timeout: 120000 },
  )
  await expect(page.locator('#avatar-host canvas')).toHaveAttribute(
    'data-avatar-count',
    '2',
  )
  expect(await page.locator('canvas').count()).toBe(1)
  if (process.env.AVATAR_LIVE2D) {
    await page.locator('#model-file').setInputFiles(process.env.AVATAR_LIVE2D)
    await page.locator('#import').click()
    await expect(page.locator('#import-status')).toHaveAttribute(
      'data-state',
      'ready',
      { timeout: 120000 },
    )
    await expect(page.locator('#avatar-host canvas')).toHaveAttribute(
      'data-avatar-count',
      '2',
    )
    expect(await page.locator('#emotions option').count()).toBeGreaterThan(1)
    await page.locator('#emotions').selectOption({ index: 1 })
  }
  await page.screenshot({
    path: '/tmp/pixi-avatar-production.png',
    fullPage: true,
  })
  expect(errors).toEqual([])
  expect(failed).toEqual([])
})

test('built reader imports model states and renders them under a Pages prefix', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/WhoSaysWhat/')
  const row = page.locator('.reading-line').first()
  await expect(row).toBeVisible()
  await row.locator('.line-area').hover()
  await row.getByRole('button', { name: '选择模型状态' }).click()
  await page
    .locator('.avatar-picker')
    .getByRole('button', { name: '上传模型', exact: true })
    .click()
  await page
    .getByLabel('模型文件', { exact: true })
    .setInputFiles('untitled-pixi-live2d-engine/pngtuber/tests/fixtures/layered-package.rar')
  await page.getByRole('button', { name: '导入并使用', exact: true }).click()
  await expect(page.locator('.modal')).toHaveCount(0)
  await row.locator('.line-area').hover()
  await row.getByRole('button', { name: '选择模型状态' }).click()
  await page.locator('.avatar-state-options .avatar-choice').last().click()
  await page.keyboard.press('Escape')
  await page.reload()
  await expect(row).toBeVisible()
  await row.locator('.line-area').hover()
  await row.getByRole('button', { name: '选择模型状态' }).click()
  await expect(
    page.locator('.avatar-state-options .avatar-choice').last(),
  ).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Escape')
  await row.locator('.avatar').click()
  await expect(
    page.locator('.stage-slot.speaking .stage-portrait'),
  ).toHaveAttribute('data-render-state', 'ready')
  await expect(page.locator('canvas')).toHaveCount(1)
  expect(errors).toEqual([])
})

test('built reader draws a published image before loading the PNGTuber adapter', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const image = await readFile(
    'app/public/models/layered-demo/layers/67f7b418c23281a77805e39e.png',
  )
  const png = await readFile('untitled-pixi-live2d-engine/pngtuber/tests/fixtures/layered-package.zip')
  await page.route('**/avatars/catalog.json', (route) =>
    route.fulfill({
      json: {
        models: [
          {
            id: 'site:published-image',
            characterId: '桂',
            name: '发布图片',
            kind: 'image',
            file: 'published-image.png',
            default: true,
          },
          {
            id: 'site:published-png',
            characterId: '桂',
            name: '发布 PNGTuber',
            kind: 'pngtuber',
            file: 'published-png.zip',
          },
        ],
      },
    }),
  )
  await page.route('**/avatars/published-image.png', (route) =>
    route.fulfill({ contentType: 'image/png', body: image }),
  )
  await page.route('**/avatars/published-png.zip', (route) =>
    route.fulfill({ contentType: 'application/zip', body: png }),
  )
  await page.goto('/WhoSaysWhat/')
  await expect(page.locator('.reading-line').first()).toBeVisible()
  await page.getByLabel('跳到集数', { exact: true }).selectOption('17')
  await expect(page.locator('.episode-divider')).toContainText('第 17 集')
  await page.getByRole('button', { name: '逐句模式', exact: true }).click()
  const portrait = page.locator('.stage-slot.speaking .stage-portrait')
  const pixels = () =>
    page.locator('canvas').evaluate((canvas) => {
      const gl = canvas.getContext('webgl2')!
      const data = new Uint8Array(canvas.width * canvas.height * 4)
      gl.readPixels(
        0,
        0,
        canvas.width,
        canvas.height,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        data,
      )
      let opaque = 0
      for (let i = 3; i < data.length; i += 4) if (data[i] > 0) opaque++
      return opaque
    })
  await expect(portrait).toHaveAttribute('data-render-state', 'ready')
  // Readiness alone doesn't prove the production renderer has drawn the model.
  await expect.poll(pixels).toBeGreaterThan(1000)
  await portrait.hover()
  await page.getByRole('button', { name: '发布 PNGTuber', exact: true }).click()
  await page.mouse.move(0, 0)
  await expect(portrait).toHaveAttribute('data-model-kind', 'pngtuber')
  await expect(portrait).toHaveAttribute('data-render-state', 'ready')
  await expect.poll(pixels).toBeGreaterThan(1000)
  await portrait.hover()
  await page.getByRole('button', { name: '发布图片', exact: true }).click()
  await page.mouse.move(0, 0)
  await expect(portrait).toHaveAttribute('data-model-kind', 'image')
  await expect(portrait).toHaveAttribute('data-render-state', 'ready')
  await expect.poll(pixels).toBeGreaterThan(1000)
  await expect(page.locator('canvas')).toHaveCount(1)
  expect(errors).toEqual([])
})
