import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { bonusScore } from './_helpers/card-play-lifecycle'

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 6035,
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

const CARD_ID = 'F035_AppleGarden'

const withCrops = (grain: number, vegetable: number, played = true) => setup(player => {
  if (played) player.minorPlayed = [CARD_ID]
  Object.assign(player.resources, { grain, vegetable })
})

describe('F035 Apple Garden', () => {
  it.each([
    { grain: 0, vegetable: 2 },
    { grain: 3, vegetable: 0 },
    { grain: 0, vegetable: 0 },
  ])('positive: $grain grain and $vegetable vegetables score 2 bonus points', ({ grain, vegetable }) => {
    const response = withCrops(grain, vegetable).getState()
    expect(score(response, CARD_ID)).toBe(2)
    expect(response.scores[0]!.categories.find(category => category.key === (grain === 0 ? 'grains' : 'vegetables'))?.total).toBe(-1)
  })

  it('negative: grain in a field and a vegetable in supply score nothing', () => {
    const session = setup(player => {
      player.minorPlayed = [CARD_ID]
      player.resources.vegetable = 1
      player.fields = [{ row: 0, col: 2, stacks: [{ kind: 'grain', remaining: 2 }] }]
    })
    expect(score(session.getState(), CARD_ID)).toBe(0)
    expect(score(withCrops(0, 0, false).getState(), CARD_ID)).toBe(0)
  })
})
