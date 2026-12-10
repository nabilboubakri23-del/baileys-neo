// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const temporary = await mkdtemp(join(tmpdir(), 'baileys-neo-no-audio-peer-'))

try {
  await cp(join(root, 'src'), join(temporary, 'src'), { recursive: true })
  await cp(join(root, 'vendor'), join(temporary, 'vendor'), { recursive: true })
  await writeFile(join(temporary, 'package.json'), await readFile(join(root, 'package.json')))
  const probe = `
    import assert from 'node:assert/strict'
    import './src/index.js'
    import { getAudioDuration } from './src/Utils/messages-media.js'
    import { Rift } from './src/Rift/index.js'
    let error
    try { await getAudioDuration(Buffer.from('')) } catch (caught) { error = caught }
    assert.ok(error instanceof Rift)
    assert.equal(error.code, 'DEPENDENCY_MISSING')
    assert.equal(error.message, 'Install music-metadata to use audio metadata:\\nnpm install music-metadata')
  `
  execFileSync(process.execPath, ['--input-type=module', '-e', probe], { cwd: temporary, stdio: 'pipe' })
  console.log('ok full package entry imports without optional audio peer')
  console.log('ok audio metadata request raises the expected Rift-compatible install error')
  console.log('ALL PASS optional-audio')
} finally {
  await rm(temporary, { recursive: true, force: true })
}
