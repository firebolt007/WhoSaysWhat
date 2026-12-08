/** Browser integration verification. Requires playwright-core and an installed Chrome. */
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: {
  url: { type: 'string', default: 'http://127.0.0.1:4173/' },
  playwright: { type: 'string', default: 'playwright-core' },
  chrome: { type: 'string', default: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' },
  output: { type: 'string', default: '/tmp/whosayswhat-pngtuber-evidence' },
  plus: { type: 'string' },
  'switch-only': { type: 'boolean', default: false },
  'hiyori-assets': { type: 'string' },
} });
const { chromium } = await import(values.playwright);
await mkdir(values.output, { recursive: true });
const browser = await chromium.launch({ executablePath: values.chrome, headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 1000 }, acceptDownloads: true });
const errors = [];
const pendingRequests = new Set();
page.on('request', request => pendingRequests.add(request.url()));
page.on('requestfinished', request => pendingRequests.delete(request.url()));
page.on('pageerror', error => errors.push(String(error)));
page.on('requestfailed', request => errors.push(`${request.url()}: ${request.failure()?.errorText}`));
page.on('console', message => {
  if (message.type() === 'error' && !message.location().url.endsWith('/favicon.ico')) errors.push(message.text());
});
await page.addInitScript(() => {
  localStorage.removeItem('waifu-disabled');
  localStorage.removeItem('waifu-display');
  localStorage.setItem('modelId', '0');
  localStorage.setItem('modelTexturesId', '0');
  window.widgetEvents = { hover: 0, tap: 0 };
  window.widgetModelLoads = 0;
  window.addEventListener('waifu:model-changed', () => window.widgetModelLoads++);
  window.addEventListener('live2d:hoverbody', () => window.widgetEvents.hover++);
  window.addEventListener('live2d:tapbody', () => window.widgetEvents.tap++);
});
// Exercise supported configuration without changing production defaults/messages.
await page.route('**/live2d/waifu-tips.json', async route => {
  const response = await route.fetch();
  const tips = await response.json();
  const layered = tips.models.find(model => model.name === 'Layered PNGTuber demo');
  const cubism2 = tips.models[0];
  const cubism5 = tips.models.find(model => model.name === 'Hiyori');
  tips.models = [layered, cubism2, cubism5];
  if (values.plus) tips.models.push({ name: 'Plus fixture', paths: ['./models/plus-test/model.json'], message: '' });
  tips.message.welcome = '';
  tips.message.default = ['Idle layered greeting'];
  tips.message.hoverBody = ['Hover layered greeting'];
  tips.message.tapBody = [{ text: 'Happy layered greeting', emotion: 'happy' }];
  await route.fulfill({ response, json: tips });
});
if (values.plus) {
  const root = resolve(values.plus);
  await page.route('**/models/plus-test/**', async route => {
    const relative = new URL(route.request().url()).pathname.split('/models/plus-test/')[1];
    const file = resolve(root, relative);
    assert.ok(file.startsWith(root + sep));
    await route.fulfill({ body: await readFile(file), contentType: file.endsWith('.png') ? 'image/png' : 'application/json' });
  });
}
if (values['hiyori-assets']) {
  const root = resolve(values['hiyori-assets']);
  await page.route('https://fastly.jsdelivr.net/gh/Live2D/CubismWebSamples/Samples/Resources/Hiyori/**', async route => {
    const relative = new URL(route.request().url()).pathname.split('/Hiyori/')[1];
    const file = resolve(root, relative);
    assert.ok(file.startsWith(root + sep));
    await route.fulfill({ body: await readFile(file), headers: { 'access-control-allow-origin': '*' },
      contentType: file.endsWith('.png') ? 'image/png' : file.endsWith('.json') ? 'application/json' : 'application/octet-stream' });
  });
}
await page.route('**/live2d/autoload.js', async route => {
  const response = await route.fetch();
  const text = (await response.text()).replace(/tools: \[[^\]]*\]/,
    "tools: ['switch-model', 'switch-texture', 'separator', 'photo', 'separator', 'quit']");
  await route.fulfill({ response, body: text });
});
const bubble = page.locator('#waifu-tips');
const canvas = page.locator('#live2d');
const switchModel = async () => {
  const previous = await page.evaluate(() => window.widgetModelLoads);
  await page.locator('#waifu-tool-switch-model').click();
  // Never create a WebGL context before the renderer has chosen its attributes.
  await page.waitForFunction(before => window.widgetModelLoads > before, previous);
};
try {
  await page.goto(values.url);
  await page.waitForFunction(() => document.querySelector('#live2d')?.dataset.pngtuberState !== undefined);
  await page.waitForFunction(() => document.querySelector('#waifu')?.classList.contains('waifu-active'));
  assert.equal(await page.locator('#waifu-tool-switch-texture').count(), 0);
  assert.equal(await page.locator('#waifu-tool-photo').count(), 1);
  assert.equal(await page.locator('.waifu-tool-separator').count(), 2);
  if (!values['switch-only']) {
  await page.waitForFunction(() => document.querySelector('#waifu-tips')?.textContent === 'Idle layered greeting', undefined, { timeout: 26000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${values.output}/pngtuber-idle.png` });
  console.log('PASS idle bubble, layered rendering, capability filtering, separators');
  // Existing widget priority rules let the idle line finish before a lower-priority hover line.
  await page.waitForFunction(() => !document.querySelector('#waifu-tips')?.classList.contains('waifu-tips-active'));
  const movementFrames = [];
  for (let index = 0; index < 3; index++) {
    movementFrames.push(await canvas.evaluate(element => element.toDataURL()));
    await page.waitForTimeout(250);
  }
  assert.ok(new Set(movementFrames).size > 1, 'Layers animate even when no bubble is visible');

  const position = await canvas.evaluate(element => {
    const rect = element.getBoundingClientRect();
    const pixels = element.getContext('2d').getImageData(0, 0, element.width, element.height).data;
    let point;
    for (let y = Math.floor(element.height / 2); y < element.height && !point; y++) {
      for (let x = Math.floor(element.width / 3); x < element.width * 2 / 3; x++) {
        if (pixels[(y * element.width + x) * 4 + 3] > 200) {
          point = { x: rect.left + x * rect.width / element.width, y: rect.top + y * rect.height / element.height };
          break;
        }
      }
    }
    return { solid: point, transparent: { x: rect.left + 1, y: rect.top + 1 } };
  });
  assert.ok(position.solid);
  await page.mouse.move(position.transparent.x, position.transparent.y);
  await page.mouse.click(position.transparent.x, position.transparent.y);
  assert.deepEqual(await page.evaluate(() => window.widgetEvents), { hover: 0, tap: 0 });
  await page.mouse.move(position.solid.x, position.solid.y);
  await page.waitForFunction(() => document.querySelector('#waifu-tips')?.textContent === 'Hover layered greeting', undefined, { timeout: 8000 });
  await page.mouse.click(position.solid.x, position.solid.y);
  await page.waitForFunction(() => document.querySelector('#waifu-tips')?.textContent === 'Happy layered greeting');
  await page.waitForFunction(() => document.querySelector('#live2d')?.dataset.pngtuberState === '1');
  await page.waitForFunction(() => document.querySelector('#live2d')?.dataset.pngtuberMouth === 'talking');
  await page.screenshot({ path: `${values.output}/pngtuber-happy-talking.png` });
  await page.waitForFunction(() => document.querySelector('#live2d')?.dataset.pngtuberMouth === 'idle');
  await page.waitForFunction(() => !document.querySelector('#waifu-tips')?.classList.contains('waifu-tips-active'), undefined, { timeout: 8000 });
  await page.waitForFunction(() => document.querySelector('#live2d')?.dataset.pngtuberState === '0');
  await page.keyboard.press('1');
  assert.equal(await canvas.getAttribute('data-pngtuber-state'), '0');
  console.log('PASS transparent/opaque hit tests, hover/click lines, emotion, mouth start/stop, no model hotkeys');

  const downloadPromise = page.waitForEvent('download');
  await page.locator('#waifu-tool-photo').click();
  const download = await downloadPromise;
  await download.saveAs(`${values.output}/pngtuber-photo.png`);
  await page.locator('#waifu-tool-quit').click();
  await page.waitForFunction(() => document.querySelector('#waifu')?.classList.contains('waifu-hidden'));
  await page.waitForFunction(() => document.querySelector('#waifu-toggle')?.getBoundingClientRect().right > 8);
  await page.locator('#waifu-toggle').click({ position: { x: 55, y: 10 }, force: true });
  await page.waitForFunction(() => !document.querySelector('#waifu')?.classList.contains('waifu-hidden'));
  // The original widget slides back from bottom:-500px over three seconds.
  await page.waitForFunction(() => document.querySelector('#waifu')?.classList.contains('waifu-active'));
  await page.waitForTimeout(3200);
  console.log('PASS photo download, quit, restore');

  }

  await page.evaluate(() => { window.oldPngCanvas = document.querySelector('#live2d'); });
  await switchModel();
  await page.waitForFunction(() => !document.querySelector('#live2d')?.dataset.pngtuberState
    && document.querySelector('#live2d') !== window.oldPngCanvas);
  await page.waitForFunction(() => {
    const canvas = document.querySelector('#live2d');
    const gl = canvas?.getContext('webgl2');
    if (!gl) return false;
    const pixels = new Uint8Array(canvas.width * canvas.height * 4);
    gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    return pixels.some((value, index) => index % 4 === 3 && value > 0);
  }, undefined, { timeout: 30000 });
  await page.screenshot({ path: `${values.output}/cubism2-regression.png` });
  const oldFrame = await page.evaluate(() => window.oldPngCanvas.toDataURL());
  await page.waitForTimeout(350);
  assert.equal(await page.evaluate(() => window.oldPngCanvas.toDataURL()), oldFrame);
  console.log('PASS PNGTuber → Cubism 2, old renderer stops');

  await switchModel();
  await page.waitForTimeout(1500);
  await page.waitForFunction(() => {
    const canvas = document.querySelector('#live2d');
    const gl = canvas?.getContext('webgl2') || canvas?.getContext('webgl');
    if (!gl) return false;
    const pixels = new Uint8Array(canvas.width * canvas.height * 4);
    gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    return pixels.some((value, index) => index % 4 === 3 && value > 0);
  }, undefined, { timeout: 30000 });
  await page.screenshot({ path: `${values.output}/cubism5-regression.png` });
  await switchModel();
  await page.waitForFunction(() => document.querySelector('#live2d')?.dataset.pngtuberState !== undefined);
  if (values.plus) {
    await page.screenshot({ path: `${values.output}/pngtuber-plus.png` });
    const alpha = await canvas.evaluate(element => element.getContext('2d')
      .getImageData(0, 0, element.width, element.height).data.filter((value, index) => index % 4 === 3 && value > 0).length);
    assert.ok(alpha > 1000);
    console.log('PASS PNGTuber Plus layered rendering');
    await switchModel();
    await page.waitForFunction(() => localStorage.getItem('modelId') === '0'
      && document.querySelector('#live2d')?.dataset.pngtuberState !== undefined);
  }
  await page.screenshot({ path: `${values.output}/pngtuber-restored.png` });
  assert.deepEqual(errors.filter(error => !error.includes('favicon.ico')), []);
  console.log('PASS Cubism 5 → PNGTuber, no JavaScript errors');
} catch (error) {
  console.error('BROWSER ERRORS', JSON.stringify(errors));
  console.error('PENDING REQUESTS', JSON.stringify([...pendingRequests]));
  console.error('MODEL STATE', await page.evaluate(() => ({ id: localStorage.getItem('modelId'), canvas: document.querySelector('#live2d')?.outerHTML, widget: document.querySelector('#waifu')?.className })));
  await page.screenshot({ path: `${values.output}/failure.png` });
  throw error;
} finally {
  await browser.close();
}
