import { createObservationDatabase } from '../server/observability/database'
import { spawn, type ChildProcess } from 'node:child_process'
import { constants } from 'node:os'
import { setTimeout as pause } from 'node:timers/promises'
import { createPublicIngress } from '../server/ingress'
import { RoomDirectory } from '../server/game/room-directory'
import { initializeDatabase, getDb } from '../server/db'
import { installShutdownHandlers, logShutdown, shutdownTimeoutMs, WORKER_SHUTDOWN_MESSAGE } from '../server/shutdown'
import { typescriptLoaderArgs } from './typescript-loader'

const count = Number(process.env.APP_INSTANCES ?? 1)
const port = Number(process.env.BACKEND_PORT ?? 5175)
const privatePort = Number(process.env.APP_BASE_PORT ?? port + 100)
if (!Number.isSafeInteger(count) || count < 1 || count > 2) throw new Error('Local APP_INSTANCES must be 1 or 2')
await initializeDatabase()
const directory = new RoomDirectory(getDb())
const ingress = createPublicIngress(directory, process.env.PUBLIC_API_BASE?.startsWith('https:') === true, undefined, createObservationDatabase())

type Worker = { child: ChildProcess; exited: Promise<number> }
const children = new Set<Worker>()
const timeoutMs = shutdownTimeoutMs()
const shutdown = installShutdownHandlers({
  role: 'supervisor',
  timeoutMs,
  run: async context => {
    const workers = [...children]
    await context.step('stop-admission', () => { void ingress.stopAdmission() })
    const [codes] = await Promise.all([
      context.step('children', () => Promise.all(workers.map(worker => {
        worker.child.kill('SIGTERM')
        return worker.exited
      }))),
      ingress.shutdown(context),
    ])
    await context.step('supervisor-db', () => getDb().close())
    return codes.find(code => code !== 0) ?? (context.reason === 'startup-error' ? 1 : 0)
  },
  force: () => { ingress.abort(); getDb().abort() },
  hardStop: () => {
    for (const { child } of children) child.kill('SIGKILL')
  },
})

function spawnWorker(index: number, internalUrl: string): Worker {
  const child = spawn(process.execPath, [...typescriptLoaderArgs(), 'server/index.ts'], {
    // Private children receive one normalized client IP from this ingress.
    env: { ...process.env, REPLAY_TRUST_PROXY: 'true', INSTANCE_SLOT: String(index), BACKEND_HOST: '127.0.0.1', BACKEND_PORT: String(privatePort + index), INSTANCE_INTERNAL_URL: internalUrl },
    stdio: ['inherit', 'inherit', 'inherit', 'ipc'],
  })
  let watchdog: NodeJS.Timeout | undefined
  const report = (phase: string, status: string, fields: object = {}) => logShutdown({
    role: 'supervisor', phase, status, workerSlot: index, workerPid: child.pid, ...fields,
  })
  const exited = new Promise<number>(resolve => {
    const finished = (code: number | null, signal: NodeJS.Signals | null) => {
      clearTimeout(watchdog)
      children.delete(worker)
      report('child-exit', code === 0 ? 'end' : 'error', { code, signal })
      resolve(code ?? (signal ? 128 + constants.signals[signal] : 1))
    }
    child.once('exit', finished)
    child.on('error', () => {
      if (child.pid === undefined) finished(1, null)
      else report('child-process', 'error')
    })
  })
  const worker = { child, exited }
  children.add(worker)
  child.on('message', message => {
    if (message !== WORKER_SHUTDOWN_MESSAGE || watchdog !== undefined) return
    report('child-watchdog', 'begin', { timeoutMs })
    watchdog = setTimeout(() => {
      report('child-watchdog', 'timeout', { timeoutMs })
      child.kill('SIGKILL')
    }, timeoutMs)
  })
  return worker
}

async function start(index: number): Promise<Worker> {
  const childPort = privatePort + index
  const internalUrl = `http://127.0.0.1:${childPort}`
  const worker = spawnWorker(index, internalUrl)
  for (let attempt = 0; attempt < 120 && !shutdown.started && children.has(worker); attempt++) {
    try {
      const response = await fetch(`${internalUrl}/api/health`, { signal: AbortSignal.timeout(1500) })
      const ready = response.ok
      await response.body?.cancel()
      if (ready && children.has(worker)) {
        console.log(`[local-backend] Instance ${index + 1} ready on private port ${childPort}`)
        return worker
      }
    } catch { /* Startup has not bound its port yet. */ }
    if (!shutdown.started && children.has(worker)) await pause(500)
  }
  if (shutdown.started) return worker
  if (children.has(worker)) worker.child.kill('SIGKILL')
  await worker.exited
  throw new Error(`Instance ${index + 1} failed to become ready`)
}

async function supervise(index: number, worker: Worker): Promise<void> {
  await worker.exited
  while (!shutdown.started) {
    await pause(1000, undefined, { ref: false })
    if (shutdown.started) return
    try {
      // Wait for confirmed exit before reusing this port. A still-valid old lease
      // can reject registration until its normal expiry.
      const replacement = await start(index)
      await replacement.exited
    } catch (error) { console.error('[local-backend] could not replace instance', error) }
  }
}

try {
  // Start sequentially so a cold database's restored Rooms and fixed dev Rooms
  // are claimed before the next instance accepts new allocations.
  for (let index = 0; index < count && !shutdown.started; index++) {
    const worker = await start(index)
    void supervise(index, worker)
  }
  if (!shutdown.started) await new Promise<void>((done, reject) => {
    ingress.server.once('error', reject)
    ingress.server.listen(port, process.env.BACKEND_HOST ?? '127.0.0.1', done)
  })
  if (!shutdown.started) console.log(`[local-backend] ${count} application instance(s), public entry on ${port}`)
} catch (error) { console.error(error); shutdown.start('startup-error') }
