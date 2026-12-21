import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { createWorkSession } from './_helpers/session-fixtures'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { playOccupation } from './_helpers/card-play-lifecycle'

const CARD_ID = 'F112_GrainSpeculator'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (round: number, configure: (player: PlayerState, state: GameState) => void = () => {}) => {
  const session = createWorkSession({
    seed: 6112,
    configure: state => {
      state.round = round
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 20, grain: 0, stone: 0 })
      }
      state.players[0]!.occupationHand = [CARD_ID]
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const scheduled = (response: SessionResponse) => response.state.futureMeeples
  .filter(entry => entry.cardId === CARD_ID)
  .map(entry => [entry.round, entry.resources])
  .sort(([left], [right]) => Number(left) - Number(right))

const endRound = (session: GameSession) => {
  for (const player of session.state.players) markAllWorkersUsed(session.state, player)
  session.loadState(session.state)
  return autoAdvanceRoundEnd(session)
}

describe('F112 Grain Speculator', () => {
  it('positive: schedules grain on the current round plus 1, 3 and 5 and pays it out next round', () => {
    const session = setup(2)
    const played = playOccupation(session, CARD_ID)
    expect(played.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(scheduled(played)).toEqual([3, 5, 7].map(round => [round, { grain: 1 }]))

    const next = endRound(session)
    expect(next.state.round).toBe(3)
    expect(next.state.players[0]!.resources.grain).toBe(1)
    expect(scheduled(next).map(([round]) => round)).toEqual([5, 7])
  })

  it('negative: rounds past 14 get nothing, and the card in hand schedules nothing', () => {
    const late = playOccupation(setup(12), CARD_ID)
    expect(scheduled(late).map(([round]) => round)).toEqual([13])

    const last = playOccupation(setup(14), CARD_ID)
    expect(last.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(scheduled(last)).toEqual([])

    const inHand = setup(2)
    const next = endRound(inHand)
    expect(next.state.players[0]!.resources.grain).toBe(0)
    expect(scheduled(next)).toEqual([])
  })
})
