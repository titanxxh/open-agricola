import type {
  ParentSelectionCandidates,
  ParentSelectionState,
} from '../../../shared/contract/types'
import type { FatherParentCardId, MotherParentCardId, ParentCardId } from '../../../shared/parents'

type VisibleParentId = ParentCardId | '?'

export interface ParentSelectionViewModel {
  seatCount: number
  submittedCount: number
  myCandidates: {
    mother: MotherParentCardId[]
    father: FatherParentCardId[]
  }
  alreadySubmitted: boolean
  canSeeCandidates: boolean
}

const isVisibleParentId = (id: unknown): id is ParentCardId =>
  typeof id === 'string' && id !== '?'

const visibleMotherIds = (ids: readonly VisibleParentId[] | undefined): MotherParentCardId[] =>
  (ids ?? []).filter(isVisibleParentId) as MotherParentCardId[]

const visibleFatherIds = (ids: readonly VisibleParentId[] | undefined): FatherParentCardId[] =>
  (ids ?? []).filter(isVisibleParentId) as FatherParentCardId[]

export const visibleOrdinaryCardIds = (ids: readonly string[] | undefined): string[] =>
  (ids ?? []).filter((id) => id !== '?')

export function computeParentSelectionViewModel(
  parentSelection: ParentSelectionState,
  meId: string,
): ParentSelectionViewModel {
  const candidates = parentSelection.candidates[meId] as ParentSelectionCandidates | undefined
  const submission = parentSelection.submissions[meId]
  const mother = visibleMotherIds(candidates?.mother as readonly VisibleParentId[] | undefined)
  const father = visibleFatherIds(candidates?.father as readonly VisibleParentId[] | undefined)
  const submittedCount = Object.values(parentSelection.submissions).filter(Boolean).length

  return {
    seatCount: Object.keys(parentSelection.submissions).length,
    submittedCount,
    myCandidates: { mother, father },
    alreadySubmitted: !!submission,
    canSeeCandidates: mother.length > 0 && father.length > 0,
  }
}

export function canSubmitParentSelection(
  vm: ParentSelectionViewModel,
  selMother: string | null,
  selFather: string | null,
): boolean {
  if (vm.alreadySubmitted) return false
  if (!vm.canSeeCandidates) return false
  if (selMother === null || selFather === null) return false
  if (!vm.myCandidates.mother.includes(selMother as MotherParentCardId)) return false
  if (!vm.myCandidates.father.includes(selFather as FatherParentCardId)) return false
  return true
}
