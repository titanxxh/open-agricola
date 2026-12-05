import type { CommitSelectionPayload } from './commit-selection'
import type { GameSyncPayload } from './game'

export type RehearsalStep =
  | { type: 'choice'; value: string; payload?: Record<string, unknown> }
  | { type: 'anytime'; actionId: string }
  | { type: 'commitSelection'; payload: CommitSelectionPayload }

export type OutcomeRehearsalCommand = {
  type: 'outcomeRehearsal'
  rehearsalId: string
  command: RehearsalStep | { type: 'undoStep' | 'undoAction' | 'abandon' | 'nextCandidate' }
}

type CandidateView = { id: string; candidate: string; position: number; total: number; response: GameSyncPayload }

export type ActiveOutcomeRehearsal = CandidateView & { status: 'active' }
export type PassedOutcomeRehearsal = CandidateView & { status: 'passed' }

export type OutcomeRehearsalOffer = { offerId: string; requiredActionNameKey?: string }

/** Private to the submitting connection and its acting seat. */
export type OutcomeRehearsalUpdate =
  | ({ status: 'offered' } & OutcomeRehearsalOffer)
  | ActiveOutcomeRehearsal
  | PassedOutcomeRehearsal
  | { status: 'failed'; candidate: string; offerId?: string }
  | { status: 'abandoned'; offerId?: string }
  | { status: 'rejected' }
  | { status: 'completed' }
