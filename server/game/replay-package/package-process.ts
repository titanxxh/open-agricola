import { createHash } from 'node:crypto'
import { readdirSync, writeFileSync } from 'node:fs'
import { setPriority } from 'node:os'
import { gzipSync } from 'node:zlib'
import type { EncodedReplayPackageSegment } from './job-store.ts'
import { ReplayPackageBuilder, type ArchivedReplayStep, type BuiltIndex, type BuiltSegment } from './package-builder.ts'

export type ReplayPackageInput = { row?: ArchivedReplayStep }
export type ReplayPackageOutput = { segments: EncodedReplayPackageSegment[]; index?: BuiltIndex } | { error: string }

process.on('SIGINT', () => {})
process.on('SIGTERM', () => {})
process.on('disconnect', () => process.exit())

if (process.platform === 'linux') {
  for (const thread of readdirSync('/proc/self/task')) {
    try { setPriority(Number(thread), 10) } catch {}
  }
  try { writeFileSync('/proc/self/oom_score_adj', '1000') } catch {}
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
    if (process.memoryUsage.rss() > maxRssBytes!) throw new Error('Replay package process uses too much memory')
    return output
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) }
  }
}

process.on('message', (input: ReplayPackageInput) => {
  process.send!(answer(input))
})
