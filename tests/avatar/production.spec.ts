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
    .setInputFiles('tests/fixtures/pngtuber/layered-package.rar')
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
    .setInputFiles('tests/fixtures/pngtuber/layered-demo.pngRemix')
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
    .setInputFiles('tests/fixtures/pngtuber/layered-package.rar')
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
