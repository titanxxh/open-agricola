import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { PostgresDatabase } from '../../database/postgres.ts'
import { REPLAY_PACKAGE_VERSION } from '../../../shared/replay-package/format.ts'
import { publishReplayPackage, ReplayPackageClaimLostError, saveReplayPackageSegment, type ReplayPackageJob } from './job-store.ts'
import type { ArchivedReplayStep } from './package-builder.ts'
import type { ReplayPackageInput, ReplayPackageOutput } from './package-process.ts'

const PROCESS_ENTRY = join(import.meta.dirname, 'package-process.ts')
const TYPESCRIPT_RUNTIME = pathToFileURL(join(import.meta.dirname, '../../../scripts/typescript-runtime.mjs')).href
const ROWS_PER_BATCH = 16

/** Reaching a limit fails the attempt; the app process is not affected. */
export type ReplayPackageMemoryLimits = { heapMb: number; rssMb: number }
const MEMORY_LIMITS: ReplayPackageMemoryLimits = { heapMb: 256, rssMb: 512 }

/** One request at a time: the next row is sent only after the process finished this one. */
const startPackageProcess = (lastStepNo: number, { heapMb, rssMb }: ReplayPackageMemoryLimits) => {
  const child = spawn(process.execPath, [
    `--max-old-space-size=${heapMb}`, '--max-semi-space-size=4',
    '--import', TYPESCRIPT_RUNTIME,
    PROCESS_ENTRY, String(lastStepNo), String(rssMb * 1024 * 1024),
  ], {
    // It needs no settings, so it gets no credentials.
    env: {},
    stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    serialization: 'advanced',
  })
  type Answer = Exclude<ReplayPackageOutput, { error: string }>
  let failure: Error | null = null
  let waiting: { resolve: (output: Answer) => void; reject: (error: Error) => void } | null = null
  const fail = (error: Error): void => {
    failure ??= error
    waiting?.reject(failure)
    waiting = null
  }
  child.on('error', fail)
  child.on('message', (output: ReplayPackageOutput) => {
    if ('error' in output) { fail(new Error(output.error)); return }
    waiting?.resolve(output)
    waiting = null
  })
  const exited = new Promise<void>((resolve) => {
    if (child.pid === undefined) resolve()
    child.once('exit', (code, signal) => {
      // V8 aborts when its heap is full.
      const cause = signal === 'SIGABRT' ? 'SIGABRT, probably out of memory' : signal ?? code
      fail(new Error(`Replay package process ended: ${cause}`))
      resolve()
    })
  })
  return {
    send: (input: ReplayPackageInput) => new Promise<Answer>((resolve, reject) => {
      if (failure) { reject(failure); return }
      waiting = { resolve, reject }
      // A send error means the process is gone; its exit tells why.
      child.send(input, () => {})
    }),
    end: async () => {
      child.kill('SIGKILL')
      await exited
    },
  }
}

/**
 * Builds and publishes one package. A child process that lives for this job
 * only decompresses, decodes, compares and compresses. This process moves
 * compressed bytes between it and the database, one row at a time. Aborting
 * `signal` kills the child and rejects with its reason, also while the database
 * is waiting; a write that still finishes checks its claim.
 */
export async function generateReplayPackage(
  db: PostgresDatabase,
  job: ReplayPackageJob,
  signal: AbortSignal,
  limits = MEMORY_LIMITS,
): Promise<void> {
  if (job.packageVersion !== REPLAY_PACKAGE_VERSION) {
    throw new Error(`Unsupported Replay package version: ${job.packageVersion}`)
  }
  // Not Promise.race: one long-lived promise would keep every row of the job in memory.
  const orStopped = <T>(work: Promise<T>): Promise<T> => new Promise((resolve, reject) => {
    const abort = (): void => reject(signal.reason)
    if (signal.aborted) abort()
    else signal.addEventListener('abort', abort, { once: true })
    void work.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort))
  })
  let child: ReturnType<typeof startPackageProcess> | null = null
  try {
    const replay = await orStopped(db.prepare('SELECT latest_step_no FROM game_replays WHERE room_id = ?')
      .get<{ latest_step_no: number }>(job.roomId))
    if (!replay) throw new ReplayPackageClaimLostError(job.roomId)
    const readRows = db.prepare(`
      SELECT step_no, room_version, checkpoint_step_no, player_index, command_type,
             intent_json, payload_kind, payload_gzip, frame_hash, created_at
      FROM game_replay_steps
      WHERE room_id = ? AND step_no > ?
      ORDER BY step_no
      LIMIT ${ROWS_PER_BATCH}
    `)
    const running = child = startPackageProcess(replay.latest_step_no, limits)
    const encoded: Array<{ contentHash: string; gzipBytes: number }> = []
    const step = async (input: ReplayPackageInput) => {
      const output = await orStopped(running.send(input))
      for (const segment of output.segments) {
        signal.throwIfAborted()
        await orStopped(saveReplayPackageSegment(db, job, segment))
        encoded[segment.segmentNo] = { contentHash: segment.contentHash, gzipBytes: segment.payloadGzip.length }
      }
      return output.index
    }
    for (let lastStepNo = -1; ;) {
      const rows = await orStopped(readRows.all<ArchivedReplayStep>(job.roomId, lastStepNo))
      for (const row of rows) await step({ row })
      if (rows.length < ROWS_PER_BATCH) break
      lastStepNo = rows.at(-1)!.step_no
    }
    const index = (await step({}))!
    const segments = index.segments.map((segment) => ({ ...segment, ...encoded[segment.segmentNo]! }))
    signal.throwIfAborted()
    await orStopped(publishReplayPackage(db, job, { ...index, segments }))
  } finally {
    await child?.end()
  }
}
