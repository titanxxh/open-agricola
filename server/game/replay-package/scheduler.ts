import { performance } from 'node:perf_hooks'
import type { PostgresDatabase } from '../../database/postgres.ts'
import { operationsMetrics, safe } from '../../observability/metrics.ts'
import { setNonOverlappingInterval } from '../../non-overlapping-interval.ts'
import {
  claimReplayPackageJob,
  failReplayPackageJob,
  queueMissingReplayPackages,
  recoverDeadReplayPackageJobs,
  releaseReplayPackageJob,
  renewReplayPackageClaim,
  REPLAY_PACKAGE_CLAIM_TIMEOUT_MS,
  ReplayPackageClaimLostError,
  type ReplayPackageFailure,
  type ReplayPackageJob,
} from './job-store.ts'
import { generateReplayPackage, type ReplayPackageMemoryLimits } from './package-generator.ts'

const HEARTBEAT_MS = 10_000
const ATTEMPT_TIMEOUT_MS = 10 * 60_000

export type ReplayPackageSchedulerOptions = { heartbeatMs?: number; attemptTimeoutMs?: number; memoryLimits?: ReplayPackageMemoryLimits }

/** Runs due jobs one after the other; the job store allows one running job across all instances. */
export class ReplayPackageScheduler {
  private readonly db: PostgresDatabase
  private readonly instanceId: string
  private readonly options: ReplayPackageSchedulerOptions
  private readonly stopping = new AbortController()
  private caughtUp = false

  constructor(db: PostgresDatabase, instanceId: string, options: ReplayPackageSchedulerOptions = {}) {
    this.db = db
    this.instanceId = instanceId
    this.options = options
  }

  /** Runs every due job; resolves when none may start or the scheduler stops. */
  async runDue(): Promise<void> {
    const { signal } = this.stopping
    if (signal.aborted) return
    if (!this.caughtUp) {
      await queueMissingReplayPackages(this.db)
      this.caughtUp = true
    }
    while (!signal.aborted) {
      for (const failure of await recoverDeadReplayPackageJobs(this.db)) this.recordFailure(failure)
      if (signal.aborted) return
      const job = await claimReplayPackageJob(this.db, this.instanceId)
      if (!job) return
      safe(() => operationsMetrics.replayPackageQueueTime.observe(job.waitedMs / 1000))
      await this.attempt(job)
    }
  }

  stop(): void {
    this.stopping.abort()
  }

  private async attempt(job: ReplayPackageJob): Promise<void> {
    const start = performance.now()
    const observe = (outcome: 'ready' | 'failed' | 'interrupted'): void => safe(() => {
      operationsMetrics.replayPackageGenerationTime.observe({ outcome }, (performance.now() - start) / 1000)
    })
    const lost = new AbortController()
    const interrupted = AbortSignal.any([this.stopping.signal, lost.signal])
    const tooLong = new AbortController()
    const timer = setTimeout(
      () => tooLong.abort(new Error('Replay package generation took too long')),
      this.options.attemptTimeoutMs ?? ATTEMPT_TIMEOUT_MS,
    )
    const stopHeartbeat = this.startHeartbeat(job, () => lost.abort())
    try {
      await generateReplayPackage(this.db, job, AbortSignal.any([interrupted, tooLong.signal]), this.options.memoryLimits)
      observe('ready')
    } catch (error) {
      if (interrupted.aborted || error instanceof ReplayPackageClaimLostError) {
        observe('interrupted')
        await releaseReplayPackageJob(this.db, job)
        return
      }
      observe('failed')
      const message = error instanceof Error ? error.message : String(error)
      console.error(`[replay-package] generation failed for ${job.roomId}:`, message)
      const failure = await failReplayPackageJob(this.db, job, message)
      if (failure) this.recordFailure(failure)
    } finally {
      clearTimeout(timer)
      stopHeartbeat()
    }
  }

  /** Reports a claim as lost when another attempt holds it, or when no heartbeat got through before it timed out. */
  private startHeartbeat(job: ReplayPackageJob, onLost: () => void): () => void {
    let renewedAt = performance.now()
    const renew = setNonOverlappingInterval(
      async () => {
        const sentAt = performance.now()
        if (await renewReplayPackageClaim(this.db, job)) renewedAt = sentAt
        else onLost()
      },
      this.options.heartbeatMs ?? HEARTBEAT_MS,
      error => { console.error(`[replay-package] heartbeat failed for ${job.roomId}`, error) },
    )
    // A separate timer: the renewal itself may be waiting for the database.
    const watch = setInterval(() => {
      if (performance.now() - renewedAt >= REPLAY_PACKAGE_CLAIM_TIMEOUT_MS) onLost()
    }, 1_000)
    return () => {
      clearInterval(renew)
      clearInterval(watch)
    }
  }

  private recordFailure(outcome: ReplayPackageFailure): void {
    safe(() => operationsMetrics.replayPackageFailures.inc({ outcome }))
  }
}
