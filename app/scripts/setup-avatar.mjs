import { access } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
const core = new URL('../../untitled-pixi-live2d-engine/Core/', import.meta.url)
try {
  await Promise.all(
    ['live2d.min.js', 'live2dcubismcore.js', 'live2dcubismcore.d.ts'].map(
      (name) => access(new URL(name, core)),
    ),
  )
} catch {
  const result = spawnSync(
    'npm',
    ['run', 'setup', '--workspace', 'untitled-pixi-live2d-engine'],
    { stdio: 'inherit' },
  )
  if (result.status !== 0) process.exit(result.status ?? 1)
}
