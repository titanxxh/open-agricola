import { globSync, readFileSync } from 'node:fs'
import { join, matchesGlob, posix, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { resolveCardImportPath } from '../../../shared/custom-code/card-source-admission'

const root = resolve('.')
const sandboxDirectory = join(root, 'client/local-sandbox')

const bundledModules = (): Set<string> => {
  const source = readFileSync(join(sandboxDirectory, 'native-card-source.ts'), 'utf8')
  const patterns = [...(/import\.meta\.glob\(\[([\s\S]*?)\]/.exec(source)?.[1] ?? '').matchAll(/'([^']+)'/g)].map(match => match[1]!)
  const excluded = patterns.filter(pattern => pattern.startsWith('!')).map(pattern => pattern.slice(1))
  return new Set(patterns.filter(pattern => !pattern.startsWith('!'))
    .flatMap(pattern => globSync(pattern, { cwd: sandboxDirectory }))
    .filter(file => !excluded.some(pattern => matchesGlob(file, pattern)))
    .map(file => relative(root, join(sandboxDirectory, file)).split('\\').join('/')))
}

describe('local sandbox module bundle', () => {
  it('bundles exactly the shared modules that Card Source admission lets a card import', () => {
    const admitted = globSync('shared/**/*.ts', { cwd: root })
      .map(file => file.split('\\').join('/'))
      .filter(file => resolveCardImportPath(posix.join('../..', file.slice('shared/'.length))) !== null)
    const bundled = bundledModules()
    expect(bundled.size).toBeGreaterThan(100)
    expect([...bundled].sort()).toEqual(admitted.sort())
  })
})
