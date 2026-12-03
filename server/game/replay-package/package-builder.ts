import type { ReplayGameState, ReplayJsonValue } from '../../../shared/contract/protocol/replay.ts'
import {
  REPLAY_PACKAGE_LIMITS,
  REPLAY_PACKAGE_VERSION,
  type ReplayPackageIndex,
  type ReplayPackageLimits,
  type ReplayPackageSegmentDescriptor,
  type ReplayPackageUnavailableRange,
} from '../../../shared/replay-package/format.ts'
import type { JsonValue } from '../../../shared/replay-package/json-patch.ts'
import { createReplayNameRemover } from '../../../shared/replay-package/names.ts'
import { createReplayDelta, decodeReplayFrame } from '../replay-codec.ts'

export type ArchivedReplayStep = {
  step_no: number
  room_version: number
  checkpoint_step_no: number
  player_index: number | null
  command_type: string
  intent_json: string
  payload_kind: 'checkpoint' | 'delta'
  frame_hash: string
  created_at: number
  payload_gzip: Buffer
}

/** A segment before compression. */
export type BuiltSegment = { segmentNo: number; json: Uint8Array }
export type BuiltIndex = Omit<ReplayPackageIndex, 'segments'> & {
  segments: Omit<ReplayPackageSegmentDescriptor, 'contentHash' | 'gzipBytes'>[]
}

type OpenSegment = {
  firstStepNo: number
  /** The frame, then each patch, as JSON text. */
  parts: string[]
  bytes: number
  lastFrame: JsonValue
}

const segmentHead = (firstStepNo: number): string =>
  `{"packageVersion":${REPLAY_PACKAGE_VERSION},"firstStepNo":${firstStepNo},"frame":`
const PATCHES = ',"patches":['
const TAIL = ']}'

/**
 * Turns archive rows, fed in step order, into segments. It holds one Frame and
 * one open segment at a time, whatever the length of the game.
 */
export class ReplayPackageBuilder {
  private readonly index: BuiltIndex
  private readonly limits: ReplayPackageLimits
  private readonly removeNames = createReplayNameRemover()
  private nextStepNo = 0
  /** The verified original Frame of the previous step; null when the chain is broken. */
  private chain: { frame: JsonValue; checkpointStepNo: number } | null = null
  private open: OpenSegment | null = null
  private finished: BuiltSegment[] = []

  constructor(lastStepNo: number, limits: ReplayPackageLimits = REPLAY_PACKAGE_LIMITS) {
    this.limits = limits
    this.index = {
      packageVersion: REPLAY_PACKAGE_VERSION,
      firstStepNo: 0,
      lastStepNo,
      segments: [],
      steps: [],
      unavailable: [],
    }
  }

  /** Returns the segments this row completed. */
  add(row: ArchivedReplayStep): BuiltSegment[] {
    if (row.step_no < this.nextStepNo) throw new Error('Replay steps must be in order')
    if (row.step_no > this.index.lastStepNo) throw new Error('Replay step is after the last step')
    this.skipTo(row.step_no)
    this.nextStepNo = row.step_no + 1
    const intent = this.parseIntent(row.intent_json)
    const frame = this.decode(row)
    this.index.steps.push({
      stepNo: row.step_no,
      roomVersion: row.room_version,
      playerIndex: row.player_index,
      commandType: row.command_type,
      intent: intent ?? null,
      frameHash: row.frame_hash,
      createdAt: row.created_at,
    })
    if (frame === null || intent === undefined) this.markUnavailable(row.step_no, row.step_no, 'damaged')
    else this.append(row.step_no, this.removeNames(frame as unknown as ReplayGameState) as unknown as JsonValue)
    return this.takeFinished()
  }

  finish(): { segments: BuiltSegment[]; index: BuiltIndex } {
    this.skipTo(this.index.lastStepNo + 1)
    this.close()
    return { segments: this.takeFinished(), index: this.index }
  }

  private takeFinished(): BuiltSegment[] {
    const segments = this.finished
    this.finished = []
    return segments
  }

  private skipTo(stepNo: number): void {
    if (this.nextStepNo >= stepNo) return
    this.markUnavailable(this.nextStepNo, stepNo - 1, 'damaged')
    this.nextStepNo = stepNo
    this.chain = null
  }

  private markUnavailable(
    firstStepNo: number,
    lastStepNo: number,
    reason: ReplayPackageUnavailableRange['reason'],
  ): void {
    this.close()
    const previous = this.index.unavailable.at(-1)
    if (previous && previous.reason === reason && previous.lastStepNo + 1 === firstStepNo) {
      previous.lastStepNo = lastStepNo
    } else {
      this.index.unavailable.push({ firstStepNo, lastStepNo, reason })
    }
  }

  private parseIntent(json: string): ReplayJsonValue | undefined {
    try {
      return JSON.parse(json) as ReplayJsonValue
    } catch {
      return undefined
    }
  }

  private decode(row: ArchivedReplayStep): JsonValue | null {
    try {
      const checkpoint = row.payload_kind === 'checkpoint'
      const previous = checkpoint ? null : this.chain
      if (row.checkpoint_step_no !== (checkpoint ? row.step_no : previous?.checkpointStepNo)) {
        throw new Error('invalid replay segment boundary')
      }
      const frame = decodeReplayFrame(previous?.frame ?? null, {
        payloadKind: row.payload_kind,
        payloadGzip: row.payload_gzip,
        checkpointStepNo: row.checkpoint_step_no,
        frameHash: row.frame_hash,
      }, { shared: true })
      this.chain = { frame, checkpointStepNo: row.checkpoint_step_no }
      return frame
    } catch {
      this.chain = null
      return null
    }
  }

  private append(stepNo: number, frame: JsonValue): void {
    const open = this.open
    if (open && open.parts.length < this.limits.stepsPerSegment) {
      const patch = JSON.stringify(createReplayDelta(open.lastFrame, frame))
      const bytes = open.bytes + Buffer.byteLength(patch) + 1
      if (bytes <= this.limits.segmentBytes) {
        open.parts.push(patch)
        open.bytes = bytes
        open.lastFrame = frame
        return
      }
    }
    this.close()
    const json = JSON.stringify(frame)
    const bytes = Buffer.byteLength(segmentHead(stepNo) + PATCHES + TAIL) + Buffer.byteLength(json)
    if (bytes > this.limits.singleFrameBytes) {
      this.markUnavailable(stepNo, stepNo, 'too_large')
      return
    }
    this.open = { firstStepNo: stepNo, parts: [json], bytes, lastFrame: frame }
    if (bytes > this.limits.segmentBytes) this.close()
  }

  private close(): void {
    const open = this.open
    if (!open) return
    this.open = null
    const [frame, ...patches] = open.parts
    const json = Buffer.from(segmentHead(open.firstStepNo) + frame + PATCHES + patches.join(',') + TAIL)
    const segmentNo = this.index.segments.length
    this.index.segments.push({
      segmentNo,
      firstStepNo: open.firstStepNo,
      lastStepNo: open.firstStepNo + patches.length,
      uncompressedBytes: json.length,
    })
    this.finished.push({ segmentNo, json })
  }
}
