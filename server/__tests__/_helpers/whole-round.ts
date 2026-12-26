import { expect } from 'vitest'
import type { GameState, InteractionState, PlayerState, Resource } from '../../../shared/contract/types'
import type { GameSession, SessionResponse } from '../../game/authoritative-session'
import { confirmNextPlayer } from './pending-confirms'
import { markAllWorkersUsed } from '../../../shared/domain/player'
import { cardSession, endRound, ok, settle, type SingleCardSetup } from './single-card-session'

type Wait = Extract<InteractionState, { stateId: 'wait' }>
export type Answer = (interaction: Wait, session: GameSession) => SessionResponse

export const wholeRound = (setup: SingleCardSetup, configure: (player: PlayerState, state: GameState) => void): GameSession => {
  const session = cardSession(setup, configure)
  endRound(session)
  expect(session.state.events.some(event => event.type === 'work.started' && event.round === session.state.round)).toBe(true)
  return session
}

export const turn = (session: GameSession, seat: number, spaceId: string, ...answers: Answer[]): SessionResponse => {
  let response = settle(session, ok(session.takeAction(seat, spaceId)))
  while (response.interaction.stateId === 'wait') {
    if (response.interaction.request.kind === 'confirm-next-player') return settle(session, ok(confirmNextPlayer(session)))
    const answer = answers.shift()
    if (!answer) throw new Error(`unanswered: ${JSON.stringify(response.interaction).slice(0, 400)}`)
    response = settle(session, ok(answer(response.interaction, session)))
  }
  return response
}

export const option = (labelKey: string): Answer => ({ playerIndex, request }, session) => {
  const found = request.options?.find(entry => entry.labelKey === labelKey && !entry.disabled)
  expect(found, JSON.stringify(request.options)).toBeDefined()
  return session.resolveChoice(playerIndex, found!.value)
}

export const commit = (payload: Parameters<GameSession['commitSelectionChoice']>[1]): Answer =>
  ({ playerIndex }, session) => session.commitSelectionChoice(playerIndex, payload)

const FILLERS = ['day-laborer', 'fishing', 'reed-bank', 'clay-pit', 'grain-seeds']

export const finishRound = (session: GameSession): SessionResponse => {
  const { round } = session.state
  let response = session.getState()
  while (response.state.round === round) {
    const seat = response.state.currentPlayerIndex
    const space = FILLERS.find(id => session.getActionAvailability(seat)[id])
    if (!space) throw new Error('no filler space left')
    response = turn(session, seat, space)
  }
  return response
}

export const goodsFrom = (response: SessionResponse, cardId: string): Partial<Resource>[] => response.state.events
  .flatMap(event => event.type === 'resource.moved' && event.sourceCardId === cardId ? [event.resources] : [])

export const openRound = (session: GameSession): SessionResponse => {
  const { round } = session.state
  for (const player of session.state.players) markAllWorkersUsed(session.state, player)
  session.loadState(session.state)
  let response = settle(session, ok(session.performRoundEnd()))
  while (response.state.round === round) {
    expect(response.interaction.stateId).toBe('wait')
    if (response.interaction.stateId !== 'wait') break
    response = settle(session, ok(session.resolveChoice(response.interaction.playerIndex, '__skip__')))
  }
  return response
}
