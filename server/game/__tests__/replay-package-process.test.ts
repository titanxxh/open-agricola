// @covers server/game/replay-package/package-process.ts
import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, readlinkSync } from 'node:fs'
import { getPriority } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const url = (path: string) => pathToFileURL(join(import.meta.dirname, '../../..', path)).href
const SECRET = 'postgresql://user:secret@127.0.0.1/none'

/** Stands in for the app: it listens on a port and starts a generation whose archive read never answers. */
const APP = `
  import { createServer } from 'node:http'
  import { generateReplayPackage } from '${url('server/game/replay-package/package-generator.ts')}'
  await new Promise(done => createServer().listen(0, '127.0.0.1', done))
  const db = { prepare: () => ({ get: async () => ({ latest_step_no: 1 }), all: () => new Promise(() => {}) }) }
  void generateReplayPackage(db, { roomId: 'game', packageVersion: 1, claimId: 'c', waitedMs: 0 }, new AbortController().signal)
`
const proc = (pid: number, file: string) => readFileSync(`/proc/${pid}/${file}`, 'utf8')
/** A dead process nobody has collected yet is gone too. */
const gone = (pid: number) => {
  try { return /\) Z /.test(proc(pid, 'stat')) } catch { return true }
}
const sockets = (pid: number) => readdirSync(`/proc/${pid}/fd`).flatMap((fd) => {
  try { return [readlinkSync(`/proc/${pid}/fd/${fd}`)] } catch { return [] }
}).filter((target) => target.startsWith('socket:'))

describe.skipIf(process.platform !== 'linux')('generation process', () => {
  let app: ChildProcess
  let pid: number
  beforeEach(async () => {
    app = spawn(process.execPath, ['--import', url('scripts/typescript-runtime.mjs'), '--input-type=module', '-e', APP], {
      env: { ...process.env, NODE_OPTIONS: '', DATABASE_URL: SECRET }, stdio: ['ignore', 'inherit', 'inherit'],
    })
    pid = await vi.waitFor(() => {
      const child = Number(proc(app.pid!, `task/${app.pid}/children`).trim())
      expect(child).toBeGreaterThan(0)
      // Written last during its start.
      expect(proc(child, 'oom_score_adj').trim()).toBe('1000')
      return child
    }, 20_000)
  })
  afterEach(() => { app.kill('SIGKILL') })

  it('holds no credentials and no listening socket', () => {
    expect(proc(pid, 'cmdline')).not.toContain('secret')
    expect(proc(pid, 'environ')).not.toContain('secret')
    const listening = sockets(app.pid!).filter((socket) => new RegExp(` 0A .* ${/\d+/.exec(socket)![0]} `).test(proc(app.pid!, 'net/tcp')))
    expect(listening).toHaveLength(1)
    expect(sockets(pid)).not.toContain(listening[0])
  })
  it('runs every thread at lower priority', () => {
    const threads = readdirSync(`/proc/${pid}/task`)
    expect(threads.length).toBeGreaterThan(1)
    for (const thread of threads) expect(getPriority(Number(thread))).toBe(10)
    expect(getPriority(app.pid!)).toBe(0)
  })
  it('ends when the app is killed', async () => {
    expect(existsSync(`/proc/${pid}`)).toBe(true)
    app.kill('SIGKILL')
    await vi.waitFor(() => { expect(gone(pid)).toBe(true) }, 10_000)
  })
})
