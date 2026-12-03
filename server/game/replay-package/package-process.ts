import { createHash } from 'node:crypto'
import { readdirSync, writeFileSync } from 'node:fs'
import { setPriority } from 'node:os'
import { gzipSync } from 'node:zlib'
import type { EncodedReplayPackageSegment } from './job-store.ts'
import { ReplayPackageBuilder, type ArchivedReplayStep, type BuiltIndex, type BuiltSegment } from './package-builder.ts'

/** Rows in step order; a message without a row ends the Replay. */
export type ReplayPackageInput = { row?: ArchivedReplayStep }
export type ReplayPackageOutput = { segments: EncodedReplayPackageSegment[]; index?: BuiltIndex } | { error: string }

// Only the parent ends this process. Ctrl-C and service managers signal the whole group,
// and dying of that would look like a failed attempt.
process.on('SIGINT', () => {})
process.on('SIGTERM', () => {})
// The channel closes when the parent dies, however it dies.
process.on('disconnect', () => process.exit())

// Live play goes first. Linux keeps a priority per thread, and Node has started some already.
if (process.platform === 'linux') {
  for (const thread of readdirSync('/proc/self/task')) {
    try { setPriority(Number(thread), 10) } catch { /* The thread has ended. */ }
  }
  // If the host or container runs out of memory, the kernel ends this process before the app.
  try { writeFileSync('/proc/self/oom_score_adj', '1000') } catch { /* Not allowed everywhere. */ }
} else setPriority(10)

const [lastStepNo, maxRssBytes] = process.argv.slice(2).map(Number)
const builder = new ReplayPackageBuilder(lastStepNo!)

const compress = ({ segmentNo, json }: BuiltSegment): EncodedReplayPackageSegment => {
  const payloadGzip = gzipSync(json)
  return { segmentNo, payloadGzip, contentHash: createHash('sha256').update(payloadGzip).digest('hex') }
}

const answer = ({ row }: ReplayPackageInput): ReplayPackageOutput => {
  try {
    const { segments, index }: { segments: BuiltSegment[]; index?: BuiltIndex } = row
      ? { segments: builder.add(row) }
      : builder.finish()
    const output = { segments: segments.map(compress), index }
    // The V8 limit does not count buffers and zlib.
    if (process.memoryUsage.rss() > maxRssBytes!) throw new Error('Replay package process uses too much memory')
    return output
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) }
  }
}

process.on('message', (input: ReplayPackageInput) => {
  process.send!(answer(input))
})
