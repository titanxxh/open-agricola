import { EventEmitter } from 'node:events'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { installShutdownHandlers, type ShutdownContext } from '../shutdown.ts'

function testRuntime() {
  const signals = new EventEmitter()
  const records: object[] = []
  const exits: number[] = []
  const completions: number[] = []
  return { signals, records, exits, completions,
    log: (record: object) => { records.push(record) },
    exit: (code: number) => { exits.push(code) },
    finish: (code: number) => { completions.push(code) },
  }
}

afterEach(() => vi.useRealTimers())

describe('installShutdownHandlers', () => {
  it.each(['SIGTERM', 'SIGINT'] as const)('starts once for %s and logs repeat signals', async signal => {
    vi.useFakeTimers()
    const host = testRuntime()
    const operation = Promise.withResolvers<void>()
    installShutdownHandlers({
      role: 'app', timeoutMs: 1000, force: () => {},
      run: ctx => ctx.step('accepted-work', () => operation.promise),
    }, host)
    host.signals.emit(signal)
    host.signals.emit('SIGTERM')
    expect(host.records).toMatchObject([
      { phase: 'shutdown', status: 'begin', reason: signal },
      { phase: 'accepted-work', status: 'begin', reason: signal },
      { phase: 'shutdown', status: 'repeat', reason: 'SIGTERM' },
    ])
    operation.resolve()
    await vi.advanceTimersByTimeAsync(0)
    expect(host.records.slice(-2)).toMatchObject([
      { phase: 'accepted-work', status: 'end' }, { phase: 'shutdown', status: 'end', exitCode: 0 },
    ])
    expect(host.completions).toEqual([0])
    expect(host.exits).toEqual([])
  })

  it('cancels all overdue steps and reports a nonzero exit when cancellation completes', async () => {
    vi.useFakeTimers()
    const host = testRuntime()
    let cancelled = false
    function waitForCancellation({ signal }: ShutdownContext) {
      return new Promise<void>(resolve => signal.addEventListener('abort', () => { cancelled = true; resolve() }, { once: true }))
    }
    const shutdown = installShutdownHandlers({
      role: 'app', timeoutMs: 1000, force: () => {},
      run: async ctx => {
        await Promise.all([
          ctx.step('http-close', () => waitForCancellation(ctx)),
          ctx.step('websocket-close', () => waitForCancellation(ctx)),
        ])
      },
    }, host)
    shutdown.start('lease-lost')
    await vi.advanceTimersByTimeAsync(760)
    expect(cancelled).toBe(true)
    expect(host.records).toEqual(expect.arrayContaining([
      expect.objectContaining({ phase: 'http-close', status: 'timeout' }),
      expect.objectContaining({ phase: 'websocket-close', status: 'timeout' }),
    ]))
    expect(host.completions).toEqual([1])
    expect(host.exits).toEqual([])
  })

  it('uses the hard deadline when the active step never returns', async () => {
    vi.useFakeTimers()
    const host = testRuntime()
    installShutdownHandlers({
      role: 'app', timeoutMs: 1000, force: () => {},
      run: ctx => ctx.step('app-db', () => new Promise<void>(() => {})),
    }, host)
    host.signals.emit('SIGINT')
    await vi.advanceTimersByTimeAsync(1100)
    expect(host.records.slice(-4)).toMatchObject([
      { phase: 'app-db', status: 'timeout' }, { phase: 'force', status: 'begin' },
      { phase: 'force', status: 'end' }, { phase: 'shutdown', status: 'timeout' },
    ])
    expect(host.exits).toEqual([1])
    expect(host.completions).toEqual([])
  })

  it('reports a failed step when the action rejects', async () => {
    vi.useFakeTimers()
    const host = testRuntime()
    installShutdownHandlers({
      role: 'app', timeoutMs: 1000, force: () => {},
      run: ctx => ctx.step('lease-release', () => { throw new TypeError('fixture') }),
    }, host).start('lease-lost')
    await vi.advanceTimersByTimeAsync(0)
    expect(host.records).toEqual(expect.arrayContaining([
      expect.objectContaining({ phase: 'lease-release', status: 'error', error: 'TypeError' }),
    ]))
    expect(host.completions).toEqual([1])
  })
})
