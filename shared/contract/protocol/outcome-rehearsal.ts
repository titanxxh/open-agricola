import type { CommitSelectionPayload } from './commit-selection'
import type { GameSyncPayload } from './game'

export type RehearsalStep =
  | { type: 'choice'; value: string; payload?: Record<string, unknown> }
  | { type: 'anytime'; actionId: string }
  | { type: 'commitSelection'; payload: CommitSelectionPayload }

export type OutcomeRehearsalCommand = {
  type: 'outcomeRehearsal'
  rehearsalId: string
  command: RehearsalStep | { type: 'undoStep' | 'undoAction' | 'abandon' }
}

export type ActiveOutcomeRehearsal = { status: 'active'; id: string; candidate: string; position: number; total: number; response: GameSyncPayload }

/** Private to the submitting connection and its acting seat. */
export type OutcomeRehearsalUpdate =
  | { status: 'offered'; offerId: string }
  | ActiveOutcomeRehearsal
  | { status: 'failed'; candidate: string; offerId?: string }
  | { status: 'abandoned'; offerId?: string }
  | { status: 'rejected' }
  | { status: 'completed' }
