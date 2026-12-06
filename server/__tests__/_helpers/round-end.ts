import type { InteractionState } from '../../../shared/contract/types'
import type { GameSession, SessionResponse } from '../../game/authoritative-session'
import { confirmNextPlayer, confirmPlayerSwitch } from './pending-confirms'

export interface AutoAdvanceOptions {
  initialResponse?: SessionResponse
  maxIterations?: number
  onChoice?: (
    interaction: Extract<InteractionState, { stateId: 'wait' }>,
    session: GameSession,
  ) => SessionResponse | undefined
}

export function autoAdvanceRoundEnd(
  session: GameSession,
  opts: AutoAdvanceOptions = {},
): SessionResponse {
  const max = opts.maxIterations ?? 50
  let iter = 0
  let resp: SessionResponse = opts.initialResponse ?? (session.peekEnginePendingEnvelope()
    ? session.withCtx(() => session.emitResponse())
    : session.performRoundEnd())
  while (iter++ < max) {
    if (!resp.ok) throw new Error(`Round-end command failed: ${resp.error ?? "unknown error"}`)
    if (resp.interaction.stateId !== 'wait' && session.getState().state.gameOver) return resp
    if (
      resp.interaction.stateId !== 'wait' &&
      session.getState().state.roundPhase === 'work'
    ) {
      return resp
    }
    if (resp.interaction.stateId === 'wait' && resp.interaction.request.kind === 'feed') {
      resp = session.resolveChoice(resp.interaction.playerIndex, 'confirm', { selections: [] })
      continue
    }
    if (resp.interaction.stateId === 'wait' && resp.interaction.request.kind === 'animal-reorg') {
      resp = session.resolveChoice(resp.interaction.playerIndex, 'confirm', { zones: resp.interaction.request.zones })
      continue
    }
    if (resp.interaction.stateId === 'wait' && resp.interaction.request.kind === 'confirm-next-player') {
      resp = confirmNextPlayer(session)
      continue
    }
    if (resp.interaction.stateId === 'wait' && resp.interaction.request.kind === 'confirm-player-switch') {
      resp = confirmPlayerSwitch(session)
      continue
    }
    if (
      resp.interaction.stateId === 'wait' &&
      session.peekEnginePendingEnvelope()?.syntheticKind === 'post-reap-anytime'
    ) {
      resp = session.resolveChoice(resp.interaction.playerIndex, '__skip__')
      continue
    }
    if (resp.interaction.stateId === 'wait') {
      if (opts.onChoice) {
        const next = opts.onChoice(resp.interaction, session)
        if (next !== undefined) {
          resp = next
          continue
        }
      }
      throw new Error(
        `autoAdvanceRoundEnd hit a choice pending — fixture must pre-clear cards that prompt choices during round-end, or supply opts.onChoice. choice: ${JSON.stringify(resp.interaction).slice(0, 200)}`,
      )
    }
    resp = session.performRoundEnd()
  }
  throw new Error(`autoAdvanceRoundEnd exceeded ${max} iterations`)
}
