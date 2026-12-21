import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { bonusScore } from './_helpers/card-play-lifecycle'

const CARD_ID = 'G098_RuleBreaker'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 7098,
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

const categoryTotal = (response: ReturnType<GameSession['getState']>, key: string) =>
  response.scores?.[0]?.categories.find(category => category.key === key)?.total

describe('G098 Rule Breaker', () => {
  it('positive: scores one point for each four-point category scored at exactly three', () => {
    const response = setup(player => {
      player.occupationPlayed = [CARD_ID]
      Object.assign(player.resources, { grain: 6, vegetable: 3 })
    }).getState()
    expect(categoryTotal(response, 'grains')).toBe(3)
    expect(categoryTotal(response, 'vegetables')).toBe(3)
    expect(bonusScore(response, CARD_ID)).toBe(2)
  })

  it('negative: categories at four or two points and the card in hand score nothing', () => {
    const otherTotals = setup(player => {
      player.occupationPlayed = [CARD_ID]
      Object.assign(player.resources, { grain: 8, vegetable: 2 })
    }).getState()
    expect(categoryTotal(otherTotals, 'grains')).toBe(4)
    expect(categoryTotal(otherTotals, 'vegetables')).toBe(2)
    expect(bonusScore(otherTotals, CARD_ID)).toBe(0)

    const inHand = setup(player => {
      player.occupationHand = [CARD_ID]
      Object.assign(player.resources, { grain: 6, vegetable: 3 })
    }).getState()
    expect(bonusScore(inHand, CARD_ID)).toBe(0)
  })
})
