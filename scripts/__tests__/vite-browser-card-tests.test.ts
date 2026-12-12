import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { OPAQUE_WORKER_ENTRIES, browserCardTestsPlugin } from '../vite-browser-card-tests'

const roots: string[] = []
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }) })

type Hook = (this: unknown, ...args: unknown[]) => unknown
const call = (hook: unknown, context: unknown, ...args: unknown[]) => (hook as Hook).call(context, ...args)

it.each(['ab$$cd', 'a$1$$b$$$c'])('keeps the emitted worker reference id %s verbatim in the host module', async referenceId => {
  const prepared = mkdtempSync(path.join(tmpdir(), 'agricola-opaque-worker-'))
  roots.push(prepared)
  for (const spec of OPAQUE_WORKER_ENTRIES) writeFileSync(path.join(prepared, spec.prepared), 'self.postMessage(1)')
  const root = path.resolve(import.meta.dirname, '../..')
  for (const [index, plugin] of browserCardTestsPlugin(prepared).entries()) {
    const spec = OPAQUE_WORKER_ENTRIES[index]!
    call(plugin.configResolved, plugin, { command: 'build', base: '/' })
    const host = `const workerUrl = new URL('./${path.basename(spec.entry)}', import.meta.url).href\nexport default workerUrl\n`
    const context = {
      emitFile: () => referenceId,
      error: (message: string) => { throw new Error(message) },
    }
    const result = await call(plugin.transform, context, host, path.join(root, spec.host)) as { code: string }
    expect(result.code).toBe(`const workerUrl = import.meta.ROLLUP_FILE_URL_${referenceId}\nexport default workerUrl\n`)
  }
})
