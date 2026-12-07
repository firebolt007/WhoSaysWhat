/** Real Chrome/Pyodide checks. No Python, conversion or rendering mocks. */
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: {
  url: { type: 'string', default: 'http://127.0.0.1:4186/pngtuber-import.html' },
  playwright: { type: 'string', default: '/Users/firebolt/WhoSaysWhat/node_modules/playwright-core/index.mjs' },
  chrome: { type: 'string', default: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' },
  output: { type: 'string', default: '/tmp/wsw-pyodide-evidence' },
  'real-remix': { type: 'string' },
} });
const { chromium } = await import(values.playwright);
await mkdir(values.output, { recursive: true });
const browser = await chromium.launch({ executablePath: values.chrome, headless: true });
const page = await browser.newPage({ viewport: { width: 1100, height: 1000 } });
const errors = [];
const requests = [];
page.on('pageerror', error => errors.push(String(error)));
page.on('console', message => { if (message.type() === 'error') console.error('CONSOLE', message.text()); });
page.on('request', request => requests.push({ url: request.url(), method: request.method() }));
page.on('requestfailed', request => console.error('FAILED REQUEST', request.url(), request.failure()));
await page.addInitScript(() => {
  window.uiTicks = 0;
  setInterval(() => window.uiTicks++, 50);
});

try {
  await page.goto(values.url);
  await page.waitForTimeout(300);
  assert.ok(!requests.some(request => request.url.includes('pyodide')), 'Python must not load before import');
  const file = page.locator('#model-file');
  const waitForModel = async () => {
    await page.waitForFunction(() => ['ready', 'error'].includes(document.querySelector('#status')?.dataset.state), undefined, { timeout: 180000 });
    assert.equal(await page.locator('#status').getAttribute('data-state'), 'ready', await page.locator('#status').textContent());
    await page.waitForFunction(() => document.querySelector('#avatar')?.dataset.pngtuberState !== undefined);
    const opaque = await page.locator('#avatar').evaluate(canvas => {
      const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      return pixels.filter((value, index) => index % 4 === 3 && value > 0).length;
    });
    assert.ok(opaque > 1000, 'Model must actually render opaque pixels');
  };
  const ticks = await page.evaluate(() => window.uiTicks);
  await file.setInputFiles(resolve('tests/fixtures/pngtuber/layered-demo.pngRemix'));
  await waitForModel();
  assert.ok(await page.evaluate(() => window.uiTicks) > ticks + 5, 'UI must keep ticking during Python initialization');
  assert.equal(await page.locator('#status').getAttribute('data-format'), 'pngtube_remix_pngremix');
  await page.locator('#say').click();
  await page.waitForFunction(() => document.querySelector('#avatar').dataset.pngtuberState === '1');
  await page.waitForFunction(() => document.querySelector('#avatar').dataset.pngtuberMouth === 'talking');
  await page.screenshot({ path: `${values.output}/remix-happy.png` });
  await page.waitForFunction(() => document.querySelector('#bubble').hidden);
  await page.waitForFunction(() => document.querySelector('#avatar').dataset.pngtuberState === '0'
    && document.querySelector('#avatar').dataset.pngtuberMouth === 'idle');
  console.log('PASS lazy Python/Pillow, binary Remix conversion, responsive UI, layers, emotion and mouth reset');

  const runtimeLoads = () => requests.filter(request => request.url.endsWith('/pyodide.mjs')).length;
  const initialized = runtimeLoads();
  await file.setInputFiles(resolve('tests/fixtures/pngtuber/layered-demo.save'));
  await waitForModel();
  assert.equal(await page.locator('#status').getAttribute('data-format'), 'pngtuber_plus_save');
  assert.equal(runtimeLoads(), initialized, 'Second import must reuse the Python runtime');
  await page.screenshot({ path: `${values.output}/plus.png` });
  console.log('PASS Plus conversion and warm runtime reuse');

  await file.setInputFiles({ name: 'broken.pngRemix', mimeType: 'application/octet-stream', buffer: Buffer.from('broken model') });
  await page.waitForFunction(() => document.querySelector('#status').dataset.state === 'error');
  assert.equal(await page.locator('#say').isEnabled(), true, 'Failed import must preserve the previous character');
  await file.setInputFiles(resolve('tests/fixtures/pngtuber/layered-demo.pngRemix'));
  await waitForModel();
  assert.equal(runtimeLoads(), initialized);
  console.log('PASS malformed input surfaces an error; subsequent import still works');

  if (values['real-remix']) {
    await file.setInputFiles(resolve(values['real-remix']));
    await waitForModel();
    await page.screenshot({ path: `${values.output}/editor-remix.png` });
    console.log('PASS official editor Remix sample', await page.locator('#report').textContent());
  }
  await page.locator('#clear').click();
  assert.equal(await page.locator('#say').isEnabled(), false);
  assert.equal(await page.locator('#status').getAttribute('data-state'), 'empty');
  await file.setInputFiles(resolve('tests/fixtures/pngtuber/layered-demo.pngRemix'));
  await waitForModel();
  assert.equal(runtimeLoads(), initialized + 1, 'Clearing releases Python; a new import starts a fresh worker');
  assert.ok(!requests.some(request => request.method !== 'GET'), 'Models must not be uploaded');

  const fixture = JSON.parse(await readFile('tests/fixtures/pngtuber/layered-demo.save', 'utf8'));
  const body = fixture['0'];
  const image = body.imageData;
  delete body.imageData;
  body.path = 'art/body.png';
  const apiResult = await page.evaluate(async ({ save, image }) => {
    const { PNGTuberImporter } = await import(new URL('./live2d/pngtuber/importer.js', location.href).href);
    const importer = new PNGTuberImporter();
    const asset = new File([Uint8Array.from(atob(image), ch => ch.charCodeAt(0))], 'body.png');
    Object.defineProperty(asset, 'webkitRelativePath', { value: 'art/body.png' });
    const model = await importer.importModel(new File([save], 'external.save'), { assets: [asset] });
    const metadata = await fetch(model.settings.pngtuber.layered_metadata).then(response => response.json());
    importer.dispose();
    // Imported assets remain usable after the interpreter is released.
    const response = await fetch(metadata.layers[0].image);
    const result = { layers: model.report.layers, imageBytes: (await response.blob()).size };
    const revoke = URL.revokeObjectURL;
    let released = 0;
    URL.revokeObjectURL = url => { released++; revoke.call(URL, url); };
    model.dispose();
    model.dispose();
    URL.revokeObjectURL = revoke;
    return { ...result, released };
  }, { save: JSON.stringify({ '0': body }), image });
  assert.equal(apiResult.layers, 1);
  assert.ok(apiResult.imageBytes > 0);
  assert.equal(apiResult.released, 3, 'One layer, metadata and model URLs must be released exactly once');
  console.log('PASS public importer API, external assets, independent model lifetime and URL cleanup');
  assert.deepEqual(errors, []);
  await writeFile(`${values.output}/requests.json`, JSON.stringify(requests, null, 2));
  console.log('PASS clear/reimport lifecycle; GET-only network; no page JavaScript errors');
} catch (error) {
  console.error('STATUS', await page.locator('#status').textContent());
  console.error('ERRORS', errors);
  await page.screenshot({ path: `${values.output}/failure.png` });
  throw error;
} finally {
  await browser.close();
}
