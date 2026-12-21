import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { resolveTriggerIfPresent } from './_helpers/trigger-select'

const CARD_ID = 'G110_UniversalEducator'
const OTHER = 'A101_CookeryOutfitter'
const FIELDS = [
  { row: 0, col: 2, stacks: [{ kind: 'grain' as const, remaining: 3 }] },
  { row: 0, col: 3, stacks: [{ kind: 'vegetable' as const, remaining: 2 }] },
  { row: 0, col: 4, stacks: [] },
]
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 7110,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        player.fields = FIELDS.map(field => ({ ...field, stacks: field.stacks.map(stack => ({ ...stack })) }))
        Object.assign(player.resources, { food: 5 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const educatorFood = (response: SessionResponse) => response.state.events
  .filter(event => event.type === 'resource.moved' && event.sourceCardId === CARD_ID)
  .reduce((sum, event) => sum + (event.type === 'resource.moved' ? event.resources.food ?? 0 : 0), 0)

describe('G110 Universal Educator', () => {
  it('positive: playing this card gives one food per planted field', () => {
    const response = playOccupation(setup(player => { player.occupationHand = [CARD_ID] }), CARD_ID)
    expect(response.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(educatorFood(response)).toBe(2)
  })

  it('positive: each later occupation gives one food per planted field', () => {
    const session = setup(player => {
      player.occupationPlayed = [CARD_ID]
      player.occupationHand = [OTHER]
    })
    const response = resolveTriggerIfPresent(session, playOccupation(session, OTHER), CARD_ID)
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.occupationPlayed).toContain(OTHER)
    expect(educatorFood(response)).toBe(2)
  })

  it('negative: no planted fields, or an opponent\'s occupation, give nothing', () => {
    const empty = playOccupation(setup(player => {
      player.occupationHand = [CARD_ID]
      player.fields = [{ row: 0, col: 2, stacks: [] }]
    }), CARD_ID)
    expect(empty.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(educatorFood(empty)).toBe(0)

    const opponent = playOccupation(setup((player, state) => {
      player.occupationPlayed = [CARD_ID]
      state.currentPlayerIndex = 1
      state.players[1]!.occupationHand = [OTHER]
    }), OTHER, 1)
    expect(opponent.state.players[1]!.occupationPlayed).toContain(OTHER)
    expect(educatorFood(opponent)).toBe(0)
  })
})
