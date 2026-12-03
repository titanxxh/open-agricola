import type { ReplayPackageIndex, ReplayPackageSegmentDescriptor } from './format.ts'

type Positions = Pick<ReplayPackageIndex, 'segments' | 'steps' | 'unavailable'>

export const replayPackageSegmentAt = (
  index: Positions,
  stepNo: number,
): ReplayPackageSegmentDescriptor | null =>
  index.segments.find((segment) => stepNo >= segment.firstStepNo && stepNo <= segment.lastStepNo) ?? null

/** Step numbers that can be shown, in order. */
export const viewableReplaySteps = (index: Positions): number[] =>
  index.steps
    .map((step) => step.stepNo)
    .filter((stepNo) =>
      replayPackageSegmentAt(index, stepNo) !== null
      && !index.unavailable.some((range) => stepNo >= range.firstStepNo && stepNo <= range.lastStepNo))

/** The target, else the first step after it that can be shown, else the last one before it. */
export const nearestViewableStep = (viewable: readonly number[], stepNo: number): number | null =>
  viewable.find((candidate) => candidate >= stepNo) ?? viewable.at(-1) ?? null
