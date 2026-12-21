import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { playOccupation } from './_helpers/card-play-lifecycle'

const CARD_ID = 'G157_Grantor'
const OTHERS = ['A101_CookeryOutfitter', 'C135_Constable', 'E117_PipeSmoker', 'B091_AssistantTiller', 'E113_Godmother']
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 7157,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 5 })
      }
      state.players[0]!.occupationHand = [CARD_ID]
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const grantedFood = (response: SessionResponse) => response.state.events
  .filter(event => event.type === 'resource.moved' && event.sourceCardId === CARD_ID)
  .reduce((sum, event) => sum + (event.type === 'resource.moved' ? event.resources.food ?? 0 : 0), 0)

describe('G157 Grantor', () => {
  it('positive: gets two food for each other occupation, counting at most four', () => {
    const three = playOccupation(setup(player => { player.occupationPlayed = OTHERS.slice(0, 3) }), CARD_ID)
    expect(three.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(grantedFood(three)).toBe(6)

    const five = playOccupation(setup(player => { player.occupationPlayed = [...OTHERS] }), CARD_ID)
    expect(grantedFood(five)).toBe(8)
  })

  it('positive: an occupation another card counts as played is one of the others', () => {
    const response = playOccupation(setup(player => {
      player.occupationPlayed = OTHERS.slice(0, 2)
      player.extraOccupationsFromCards = [OTHERS[2]!]
    }), CARD_ID)
    expect(grantedFood(response)).toBe(6)
  })

  it('negative: as the first occupation, or with only an opponent\'s occupations, it gives nothing', () => {
    const response = playOccupation(setup((_player, state) => {
      state.players[1]!.occupationPlayed = OTHERS.slice(0, 3)
    }), CARD_ID)
    expect(response.state.players[0]!.occupationPlayed).toEqual([CARD_ID])
    expect(grantedFood(response)).toBe(0)
    expect(response.state.players[0]!.resources.food).toBe(5)
  })
})
