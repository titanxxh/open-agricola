import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { createWorkSession } from './_helpers/session-fixtures'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { playOccupation } from './_helpers/card-play-lifecycle'

const CARD_ID = 'F111_DrinkerOfAbsinthe'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (round: number, configure: (player: PlayerState, state: GameState) => void = () => {}) => {
  const session = createWorkSession({
    seed: 6111,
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

describe('F111 Drinker of Absinthe', () => {
  it('positive: schedules one food on rounds 7 to 14 and pays it out at the start of round 7', () => {
    const session = setup(6)
    const played = playOccupation(session, CARD_ID)
    expect(played.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(scheduled(played)).toEqual([7, 8, 9, 10, 11, 12, 13, 14].map(round => [round, { food: 1 }]))

    const food = played.state.players[0]!.resources.food
    const next = endRound(session)
    expect(next.state.round).toBe(7)
    expect(next.state.players[0]!.resources.food).toBe(food + 1)
    expect(scheduled(next).map(([round]) => round)).toEqual([8, 9, 10, 11, 12, 13, 14])
  })

  it('positive: played in round 11 only the remaining rounds get food', () => {
    const played = playOccupation(setup(11), CARD_ID)
    expect(scheduled(played).map(([round]) => round)).toEqual([12, 13, 14])
  })

  it('negative: played in round 14 or kept in hand it schedules nothing', () => {
    const late = playOccupation(setup(14), CARD_ID)
    expect(late.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(scheduled(late)).toEqual([])

    const inHand = setup(6)
    const next = endRound(inHand)
    expect(next.state.round).toBe(7)
    expect(scheduled(next)).toEqual([])
  })
})
