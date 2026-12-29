// @covers scripts/check-bundle-size.ts scripts/check-test-project-coverage.ts
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { afterEach, expect, it } from 'vitest'

const roots: string[] = []
afterEach(() => roots.splice(0).forEach(root => fs.rmSync(root, { recursive: true, force: true })))
const fixture = () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'architecture-scan-'))
  roots.push(root)
  return root
}
const scripts = path.resolve(import.meta.dirname, '..')
const runNode = (cwd: string, args: string[]) => {
  const result = spawnSync(process.execPath, args, { cwd, encoding: 'utf8', timeout: 15_000 })
  if (result.error) throw result.error
  return result
}

it('fails when discovery roots disappear or a test is added outside project globs', () => {
  const root = fixture()
  const run = () => runNode(root, ['--import', import.meta.resolve('tsx'), path.join(scripts, 'check-test-project-coverage.ts')])
  expect(run().status).toBe(1)
  for (const directory of ['shared', 'server', 'client', 'scripts', 'tests', 'e2e-tests', 'replay-viewer']) fs.mkdirSync(path.join(root, directory))
  expect(run().status).toBe(0)
  fs.mkdirSync(path.join(root, 'new-feature'))
  fs.writeFileSync(path.join(root, 'new-feature', 'probe.test.ts'), 'export {}')
  const result = run()
  expect(result.status).toBe(1)
  expect(result.stderr).toContain('new-feature/probe.test.ts')
})

it('fails the bundle CLI without build evidence even in loose mode', () => {
  const root = fixture()
  fs.mkdirSync(path.join(root, 'scripts'))
  const script = path.join(root, 'scripts', 'check-bundle-size.ts')
  fs.copyFileSync(path.join(scripts, 'check-bundle-size.ts'), script)
  const run = () => runNode(root, [script, '--loose'])
  expect(run().status).toBe(1)
  fs.mkdirSync(path.join(root, 'dist', 'assets'), { recursive: true })
  expect(run().status).toBe(1)
  fs.writeFileSync(path.join(root, 'dist', 'assets', 'index-probe.js'), 'export {}')
  expect(run().status).toBe(0)
})
