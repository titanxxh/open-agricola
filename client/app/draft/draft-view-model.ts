import type { DraftState } from '../../../shared/draft/types'
import { draftSeatProgress } from '../../../shared/projections/draft-progress'

export function computeDraftViewModel(draft: DraftState, meId: string | null) {
  const progress = draftSeatProgress(draft, meId ?? '')
  return {
    progress,
    stage: progress.kind === 'finished' ? 'standard' : progress.stage,
    round: progress.kind === 'finished' ? 0 : progress.round,
    totalRounds: progress.kind === 'finished' ? 0 : progress.totalRounds,
    myPool: progress.kind === 'selecting' ? progress.pool : { occ: [], minor: [] },
    myKept: progress.kept,
    alreadySubmitted: progress.kind !== 'selecting',
    waitingPlayerIds: draft.seatOrder.filter(id => draftSeatProgress(draft, id).kind === 'selecting'),
  }
}
export type DraftViewModel = ReturnType<typeof computeDraftViewModel>

export function canSubmitPick(vm: DraftViewModel, occ: string | null, minor: string | null): boolean {
  if (vm.progress.kind !== 'selecting') return false
  if (vm.stage !== 'occupation' && (!minor || !vm.myPool.minor.includes(minor))) return false
  if ((vm.stage === 'standard' || vm.stage === 'occupation') && (!occ || !vm.myPool.occ.includes(occ))) return false
  return true
}
