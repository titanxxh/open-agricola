import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { bonusScore } from './_helpers/card-play-lifecycle'

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 6032,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { grain: 0, vegetable: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const score = (response: SessionResponse, cardId: string) => {
  expect(response.ok, response.error).toBe(true)
  return bonusScore(response, cardId)
}

const CARD_ID = 'F032_Hayloft'
const STABLES = [{ row: 0, col: 2 }, { row: 0, col: 3 }, { row: 0, col: 4 }, { row: 1, col: 4 }]

const withStables = (stables: number, played = true) => setup(player => {
  if (played) player.minorPlayed = [CARD_ID]
  player.stableTiles = STABLES.slice(0, stables)
  player.supplyTokensConsumed = { ...player.supplyTokensConsumed, stable: stables }
})

describe('F032 Hayloft', () => {
  it.each([
    { stables: 3, expected: 1 },
    { stables: 4, expected: 2 },
  ])('positive: $stables stables score $expected bonus points', ({ stables, expected }) => {
    expect(score(withStables(stables).getState(), CARD_ID)).toBe(expected)
  })

  it('negative: two stables or the card in hand score nothing', () => {
    expect(score(withStables(2).getState(), CARD_ID)).toBe(0)
    expect(score(withStables(4, false).getState(), CARD_ID)).toBe(0)
  })
})
