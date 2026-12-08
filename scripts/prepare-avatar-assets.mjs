import { cp, mkdir, rm } from 'node:fs/promises'
const engine = new URL('../untitled-pixi-live2d-engine/', import.meta.url)
const output = new URL('../app/public/avatar-runtime/', import.meta.url)
await rm(output, { recursive: true, force: true })
await mkdir(new URL('cubism/', output), { recursive: true })
for (const name of ['live2d.min.js', 'live2dcubismcore.js'])
  await cp(new URL(`Core/${name}`, engine), new URL(`cubism/${name}`, output))
await cp(
  new URL('dist/pngtuber/python/', engine),
  new URL('pngtuber/python/', output),
  { recursive: true },
)
await cp(
  new URL('dist/import/archive/', engine),
  new URL('import/archive/', output),
  { recursive: true },
)
await cp(
  new URL('THIRD_PARTY_NOTICES.md', engine),
  new URL('THIRD_PARTY_NOTICES.md', output),
)
await cp(new URL('licenses/', engine), new URL('licenses/', output), {
  recursive: true,
})
console.log('Prepared avatar runtime assets.')
