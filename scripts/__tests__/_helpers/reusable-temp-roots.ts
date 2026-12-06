import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export function reusableTempRoots(prefix: string) {
  let base: string | undefined
  let next = 0
  return {
    create(): string {
      base ??= mkdtempSync(join(tmpdir(), prefix))
      const root = join(base, `${prefix}${next++}`)
      rmSync(root, { recursive: true, force: true })
      mkdirSync(root, { mode: 0o700 })
      return root
    },
    reset(): void {
      if (base) for (let index = 0; index < next; index++) rmSync(join(base, `${prefix}${index}`), { recursive: true, force: true })
      next = 0
    },
    dispose(): void {
      if (base) rmSync(base, { recursive: true, force: true })
      base = undefined
      next = 0
    },
  }
}
