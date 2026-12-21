import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { bonusScore } from './_helpers/card-play-lifecycle'

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 6033,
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

const CARD_ID = 'F033_Sickle'
const FIELD_TILES = [{ row: 0, col: 2 }, { row: 0, col: 3 }, { row: 0, col: 4 }, { row: 1, col: 3 }, { row: 1, col: 4 }]

const farm = ({ fields, grain, vegetable, played = true }: { fields: number; grain: number; vegetable: number; played?: boolean }) =>
  setup(player => {
    if (played) player.minorPlayed = [CARD_ID]
    player.fields = FIELD_TILES.slice(0, fields).map(tile => ({ ...tile, stacks: [] }))
    Object.assign(player.resources, { grain, vegetable })
  })

describe('F033 Sickle', () => {
  it('positive: maximum points for fields, grain and vegetables score 3 bonus points', () => {
    const response = farm({ fields: 5, grain: 8, vegetable: 4 }).getState()
    for (const key of ['fields', 'grains', 'vegetables']) {
      expect(response.scores[0]!.categories.find(category => category.key === key)?.total).toBe(4)
    }
    expect(score(response, CARD_ID)).toBe(3)
  })

  it.each([
    { fields: 4, grain: 8, vegetable: 4 },
    { fields: 5, grain: 7, vegetable: 4 },
    { fields: 5, grain: 8, vegetable: 3 },
  ])('negative: $fields fields, $grain grain and $vegetable vegetables score nothing', farmState => {
    expect(score(farm(farmState).getState(), CARD_ID)).toBe(0)
  })

  it('negative: the card in hand scores nothing', () => {
    expect(score(farm({ fields: 5, grain: 8, vegetable: 4, played: false }).getState(), CARD_ID)).toBe(0)
  })
})
