import { writeSync } from 'node:fs'
import type { Server } from 'node:http'
import type { Socket } from 'node:net'
import { performance } from 'node:perf_hooks'

export const SHUTDOWN_TIMEOUT_MS = 60_000
export const WORKER_SHUTDOWN_MESSAGE = 'open-agricola:shutdown-started'

export type ShutdownReason = 'SIGTERM' | 'SIGINT' | 'lease-lost' | 'startup-error'
type ShutdownPhase = 'begin' | 'end' | 'timeout' | 'error' | 'repeat'

export type ShutdownContext = {
  reason: ShutdownReason
  signal: AbortSignal
  step<T>(name: string, work: () => T | Promise<T>): Promise<T>
}

type ShutdownOptions = {
  role: 'ingress' | 'supervisor' | 'app'
  run: (context: ShutdownContext) => Promise<number | void>
  force: () => void
  hardStop?: () => void
  timeoutMs?: number
}

type Signals = { on(signal: 'SIGTERM' | 'SIGINT', listener: () => void): unknown }
type ShutdownRuntime = {
  signals: Signals
  log: (record: object) => void
  exit: (code: number) => never | void
  finish: (code: number) => void
}

export function logShutdown(record: object): void {
  try { writeSync(2, JSON.stringify({ event: 'shutdown', pid: process.pid, slot: process.env.INSTANCE_SLOT, ...record }) + '\n') }
  catch { /* Logging must not prevent cancellation or process exit. */ }
}

const runtime: ShutdownRuntime = {
  signals: process,
  log: logShutdown,
  exit: code => process.exit(code),
  finish: code => { if (code !== 0 || process.exitCode === undefined) process.exitCode = code },
}

/** Permit a shorter bound for local process tests without lengthening deployments. */
export function shutdownTimeoutMs(): number {
  if (process.env.NODE_ENV !== 'test') return SHUTDOWN_TIMEOUT_MS
  const duration = Number(process.env.TEST_SHUTDOWN_TIMEOUT_MS ?? SHUTDOWN_TIMEOUT_MS)
  if (!Number.isInteger(duration) || duration < 100 || duration > SHUTDOWN_TIMEOUT_MS) {
    throw new Error('Invalid TEST_SHUTDOWN_TIMEOUT_MS')
  }
  return duration
}

export function installShutdownHandlers(options: ShutdownOptions, host = runtime) {
  let firstSignalAt: number | undefined
  const timeoutMs = options.timeoutMs ?? shutdownTimeoutMs()

  const start = (reason: ShutdownReason): void => {
    const startedAt = firstSignalAt ?? performance.now()
    const deadline = startedAt + timeoutMs
    const log = (phase: string, status: ShutdownPhase, began = startedAt, details: object = {}) => host.log({
      role: options.role, reason, phase, status,
      elapsedMs: Math.round(performance.now() - began),
      remainingMs: Math.max(0, Math.round(deadline - performance.now())),
      ...details,
    })
    if (firstSignalAt !== undefined) { log('shutdown', 'repeat'); return }
    firstSignalAt = startedAt

    const controller = new AbortController()
    const active = new Map<string, number>()
    const force = (overdue: boolean) => {
      if (controller.signal.aborted) return
      if (overdue) for (const [phase, began] of active) log(phase, 'timeout', began)
      controller.abort()
      log('force', 'begin')
      try { options.force(); log('force', 'end') }
      catch (error) { log('force', 'error', startedAt, { error: errorName(error) }) }
    }
    const drainDeadline = startedAt + Math.floor(timeoutMs * 0.75)
    const drainTimer = setTimeout(() => force(true), Math.max(0, drainDeadline - performance.now()))
    const hardTimer = setTimeout(() => {
      force(true)
      log(active.size ? 'shutdown' : 'process-exit', 'timeout')
      try { options.hardStop?.() } finally { host.exit(1) }
    }, Math.max(0, deadline - performance.now()))

    const context: ShutdownContext = {
      reason,
      signal: controller.signal,
      async step<T>(name: string, work: () => T | Promise<T>): Promise<T> {
        const began = performance.now()
        active.set(name, began)
        log(name, 'begin', began)
        if (began >= drainDeadline) force(true)
        try {
          const result = await work()
          if (performance.now() >= drainDeadline) force(true)
          log(name, 'end', began)
          return result
        } catch (error) {
          log(name, 'error', began, { error: errorName(error) })
          throw error
        } finally { active.delete(name) }
      },
    }

    log('shutdown', 'begin')
    void (async () => {
      try {
        const code = await options.run(context)
        const exitCode = code || (controller.signal.aborted ? 1 : 0)
        log('shutdown', 'end', startedAt, { exitCode })
        host.finish(exitCode)
      } catch (error) {
        log('shutdown', 'error', startedAt, { error: errorName(error) })
        force(false)
        host.finish(1)
      } finally {
        clearTimeout(drainTimer)
        // Keep the final bound for handles missed by cleanup without delaying natural exit.
        hardTimer.unref()
      }
    })()
  }

  host.signals.on('SIGTERM', () => start('SIGTERM'))
  host.signals.on('SIGINT', () => start('SIGINT'))
  return { start, get started() { return firstSignalAt !== undefined } }
}

function errorName(error: unknown): string {
  return error instanceof Error && /^[A-Za-z0-9_]+$/.test(error.name) ? error.name : 'Error'
}

/** Track accepted work independently of client disconnects or response completion. */
export class ShutdownTasks {
  private readonly pending = new Set<Promise<unknown>>()

  run<T>(work: () => T | Promise<T>): Promise<T> {
    const task = Promise.resolve().then(work)
    this.pending.add(task)
    const remove = () => { this.pending.delete(task) }
    void task.then(remove, remove)
    return task
  }

  async drain(): Promise<void> {
    while (this.pending.size) await Promise.allSettled(this.pending)
  }
}

export function createHttpDrain(server: Server) {
  const sockets = new Set<Socket>()
  let closing: Promise<void> | undefined
  server.on('connection', socket => {
    sockets.add(socket)
    socket.once('close', () => sockets.delete(socket))
  })
  server.on('request', (_request, response) => {
    response.once('finish', () => {
      // An active keep-alive connection can become idle after server.close().
      if (closing) server.closeIdleConnections()
    })
  })
  return {
    get accepting() { return closing === undefined },
    stop: () => closing ??= new Promise<void>((resolve, reject) => {
      server.close(error => {
        if (error && (!('code' in error) || error.code !== 'ERR_SERVER_NOT_RUNNING')) reject(error)
        else resolve()
      })
    }),
    abort: () => {
      for (const socket of sockets) socket.destroy()
    },
  }
}
