import type { ReplayGameState } from '../contract/protocol/replay.ts'
import { REPLAY_PACKAGE_VERSION, type ReplayPackageSegmentContent } from './format.ts'
import { applyJsonPatch, type JsonValue } from './json-patch.ts'

/**
 * Decodes one segment. It keeps the first and the current Frame, which share
 * all unchanged parts, plus the patches. Returned Frames must not be modified
 * and still hold seat placeholders; see createReplayNameResolver.
 */
export class ReplayPackageSegmentDecoder {
  readonly firstStepNo: number
  readonly lastStepNo: number
  private readonly content: ReplayPackageSegmentContent
  private stepNo: number
  private frame: JsonValue

  constructor(json: string) {
    const content = JSON.parse(json) as ReplayPackageSegmentContent
    if (content.packageVersion !== REPLAY_PACKAGE_VERSION) throw new Error('unsupported Replay package version')
    this.content = content
    this.firstStepNo = content.firstStepNo
    this.lastStepNo = content.firstStepNo + content.patches.length
    this.stepNo = content.firstStepNo
    this.frame = content.frame
  }

  frameAt(stepNo: number): ReplayGameState {
    if (!Number.isInteger(stepNo) || stepNo < this.firstStepNo || stepNo > this.lastStepNo) {
      throw new Error('step is outside this Replay package segment')
    }
    if (stepNo < this.stepNo) {
      this.stepNo = this.firstStepNo
      this.frame = this.content.frame
    }
    while (this.stepNo < stepNo) {
      this.frame = applyJsonPatch(this.frame, this.content.patches[this.stepNo - this.firstStepNo]!)
      this.stepNo += 1
    }
    return this.frame as unknown as ReplayGameState
  }
}
