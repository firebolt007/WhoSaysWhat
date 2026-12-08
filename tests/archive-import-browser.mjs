import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: {
  url: { type: 'string', default: 'http://127.0.0.1:4186/pngtuber-import.html' },
  playwright: { type: 'string', default: '/Users/firebolt/WhoSaysWhat/node_modules/playwright-core/index.mjs' },
  chrome: { type: 'string', default: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' },
  output: { type: 'string', default: '/tmp/wsw-archive-evidence' },
  cubism: { type: 'string' },
  'rar-check': { type: 'string' },
} });
await mkdir(values.output, { recursive: true });
const { chromium } = await import(values.playwright);
const browser = await chromium.launch({ executablePath: values.chrome, headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 1100 } });
const errors = [], requests = [];
page.on('pageerror', error => errors.push(String(error)));
page.on('request', request => requests.push({ url: request.url(), method: request.method() }));
page.on('console', message => { if (message.type() === 'error') console.error('CONSOLE', message.text()); });
page.on('requestfailed', request => console.error('REQUEST FAILED', request.url(), request.failure()));

async function load(path) {
  await page.locator('#model-file').setInputFiles(resolve(path));
  await page.waitForFunction(() => ['ready', 'error'].includes(document.querySelector('#status')?.dataset.state), undefined, { timeout: 180000 });
  assert.equal(await page.locator('#status').getAttribute('data-state'), 'ready', await page.locator('#status').textContent());
}

try {
  await page.goto(values.url);
  for (const extension of ['rar', 'zip']) {
    await load(`tests/fixtures/pngtuber/layered-package.${extension}`);
    await page.waitForFunction(() => document.querySelector('#avatar').dataset.pngtuberState !== undefined);
    const opaque = await page.locator('#avatar').evaluate(canvas => canvas.getContext('2d')
      .getImageData(0, 0, canvas.width, canvas.height).data.some((value, index) => index % 4 === 3 && value));
    assert.ok(opaque);
    await page.locator('#say').click();
    await page.waitForFunction(() => document.querySelector('#avatar').dataset.pngtuberState === '1');
    await page.screenshot({ path: `${values.output}/pngtuber-${extension}.png` });
    console.log(`PASS ${extension.toUpperCase()} archive → layered PNGTuber, nested paths and emotion`);
  }
  assert.ok(!requests.some(request => request.url.includes('pyodide')), 'Prepared packages need no Python runtime');
  await page.locator('#model-file').setInputFiles({ name: 'broken.rar', buffer: Buffer.from('not an archive'), mimeType: 'application/octet-stream' });
  await page.waitForFunction(() => document.querySelector('#status').dataset.state === 'error');
  assert.equal(await page.locator('#say').isEnabled(), true);
  await load('tests/fixtures/pngtuber/layered-package.rar');
  console.log('PASS invalid archive error and subsequent successful import');

  if (values['rar-check']) {
    const bytes = [...await readFile(values['rar-check'])];
    const result = await page.evaluate(async bytes => {
      const { extractArchive } = await import(new URL('./live2d/import/archive.js', location.href).href);
      const files = await extractArchive(new File([new Uint8Array(bytes)], 'test-v5.rar'), new AbortController().signal);
      return { names: files.map(file => file.webkitRelativePath), bytes: files.reduce((total, file) => total + file.size, 0) };
    }, bytes);
    assert.ok(result.names.length > 0);
    assert.ok(result.bytes > bytes.length, 'Upstream RAR5 fixture must actually exercise compressed data');
    console.log('PASS compressed RAR5 decoding', result);
  }

  if (values.cubism) {
    await page.locator('#texture-size').selectOption('2048');
    await load(values.cubism);
    assert.equal(await page.locator('#status').getAttribute('data-format'), 'cubism_model3');
    // Pointer input may arrive while the SDK is still loading its resources.
    await page.mouse.move(600, 450);
    await page.waitForFunction(() => {
      const canvas = document.querySelector('#avatar');
      const gl = canvas.getContext('webgl2');
      if (!gl) return false;
      const pixels = new Uint8Array(canvas.width * canvas.height * 4);
      gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      return pixels.some((value, index) => index % 4 === 3 && value > 0);
    }, undefined, { timeout: 90000 });
    await page.screenshot({ path: `${values.output}/cubism.png` });
    console.log('PASS user ZIP → Cubism rendering', await page.locator('#report').textContent());
    await page.locator('#say').click();
    await page.waitForFunction(() => !document.querySelector('#bubble').hidden);
    await load('tests/fixtures/pngtuber/layered-package.rar');
    await page.waitForFunction(() => document.querySelector('#avatar').dataset.pngtuberState !== undefined);
    console.log('PASS Cubism → PNGTuber switch and independent dialogue bubble');
  }
  assert.ok(!requests.some(request => request.method !== 'GET'), 'Selected archive must not be uploaded');
  assert.deepEqual(errors, []);
  console.log('PASS GET-only network and no page JavaScript errors');
} catch (error) {
  console.error('STATUS', await page.locator('#status').textContent());
  console.error('ERRORS', errors);
  await page.screenshot({ path: `${values.output}/failure.png` });
  throw error;
} finally { await browser.close(); }
