// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { stripWorkerCapabilities } from '../worker-capabilities.ts'
import { readLocalSandboxConfig, stashLocalSandboxConfig } from '../workshop-launch.ts'
import type { LocalGameConfig } from '../protocol.ts'

describe('stripWorkerCapabilities', () => {
  it('reports a global it cannot redefine instead of leaving it silently', () => {
    const scope: Record<string, unknown> = {}
    Object.defineProperty(scope, 'fetch', { value: () => {}, writable: true, configurable: false, enumerable: true })
    Object.defineProperty(scope, 'WebSocket', { get: () => function () {}, set: () => {}, configurable: false })

    expect(stripWorkerCapabilities(scope)).toEqual(['WebSocket'])
    expect(scope.fetch).toBeUndefined()
  })

  it('removes plain and read-only inherited globals, reporting none left', () => {
    const proto: Record<string, unknown> = {}
    for (const key of ['indexedDB', 'caches', 'navigator']) {
      Object.defineProperty(proto, key, { get: () => ({ open() {} }), configurable: false })
    }
    const scope: Record<string, unknown> = Object.create(proto)
    scope.fetch = () => {}
    scope.XMLHttpRequest = function () {}
    scope.Worker = function () {}
    scope.Blob = function () {}
    scope.URL = function () {}

    const failures = stripWorkerCapabilities(scope)

    expect(failures).toEqual([])
    for (const key of ['fetch', 'XMLHttpRequest', 'indexedDB', 'caches', 'navigator', 'Worker', 'Blob', 'URL']) {
      expect(scope[key], `${key} should be gone`).toBeUndefined()
    }

    expect(Object.getOwnPropertyDescriptor(scope, 'indexedDB')?.configurable).toBe(false)
    const deleted = Reflect.deleteProperty(scope, 'indexedDB')
    expect(deleted).toBe(false)
    expect(scope.indexedDB).toBeUndefined()
  })
})

describe('readLocalSandboxConfig owner scoping', () => {
  const config: LocalGameConfig = { cards: [], playerCount: 2, seed: 1 }
  afterEach(() => sessionStorage.clear())

  it('returns the config for the owner that stashed it', () => {
    stashLocalSandboxConfig(config, 'userA')
    expect(readLocalSandboxConfig('userA')).toEqual(config)
  })

  it('rejects and clears a stash left by a different owner', () => {
    stashLocalSandboxConfig(config, 'userA')
    expect(readLocalSandboxConfig('userB')).toBeNull()
    expect(readLocalSandboxConfig('userA')).toBeNull()
  })
})
