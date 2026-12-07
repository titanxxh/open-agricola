import type { ClientInteractionState } from '../../../shared/contract/protocol/game'
import type { GameState } from '../../../shared/contract/types'
import { draftSeatProgress } from '../../../shared/projections/draft-progress'
import { interactionFocusRequestKey } from '../interaction-focus'
import { computeParentSelectionViewModel } from '../parents/parent-selection-view-model'

export function encyclopediaAttentionWindow({ state, interaction, playerId }: {
  state: GameState
  interaction: ClientInteractionState
  playerId: string | null | undefined
}): string | null {
  if (!playerId || state.gameOver) return null
  if (state.phase === 'draft') {
    if (!state.draft) return null
    const progress = draftSeatProgress(state.draft, playerId)
    return progress.kind === 'selecting' ? `draft:${progress.opportunityKey}` : null
  }
  if (state.phase === 'parent-selection') {
    if (!state.parentSelection) return null
    const parents = computeParentSelectionViewModel(state.parentSelection, playerId)
    return parents.alreadySubmitted || !parents.canSeeCandidates ? null : 'parent-selection'
  }
  if (interaction.allowedCommands.length === 0) return null
  if (interaction.stateId === 'wait' && interaction.request.kind === 'private-prompt') return null
  const actorIndex = interaction.stateId === 'wait' ? interaction.playerIndex : state.currentPlayerIndex
  if (state.players[actorIndex]?.id !== playerId) return null
  return `${playerId}:${interactionFocusRequestKey(interaction)}`
}

export type EncyclopediaAttention = { window: string | null; pending: boolean }

export const initialEncyclopediaAttention = (window: string | null): EncyclopediaAttention =>
  ({ window, pending: false })

export function nextEncyclopediaAttention(previous: EncyclopediaAttention, window: string | null): EncyclopediaAttention {
  if (window === previous.window) return previous
  return { window, pending: window !== null }
}
