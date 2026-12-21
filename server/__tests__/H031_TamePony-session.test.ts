import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { bonusScore } from './_helpers/card-play-lifecycle'

const CARD_ID = 'H031_TamePony'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 8031,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 0, sheep: 0, boar: 0, cattle: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

describe('H031 Tame Pony', () => {
  it('positive: missing an animal type scores two bonus points', () => {
    const session = setup(player => {
      player.minorPlayed = [CARD_ID]
      player.resources.sheep = 1
      player.houseAnimals = { '1-0': 'sheep' }
    })
    expect(bonusScore(session.getState(), CARD_ID)).toBe(2)
  })

  it('negative: with every animal type present it scores nothing', () => {
    const session = setup(player => {
      player.minorPlayed = [CARD_ID]
      Object.assign(player.resources, { sheep: 1, boar: 1, cattle: 1 })
      player.houseAnimals = { '1-0': 'sheep' }
      player.pastures = [
        { id: 'boar-pasture', tiles: [{ row: 0, col: 3 }, { row: 0, col: 4 }], animalType: 'boar', animalCount: 1 },
        { id: 'cattle-pasture', tiles: [{ row: 2, col: 3 }, { row: 2, col: 4 }], animalType: 'cattle', animalCount: 1 },
      ]
    })
    const response = session.getState()
    expect(response.scores?.[0]?.categories.find(category => category.key === 'cattles')?.total).toBe(1)
    expect(bonusScore(response, CARD_ID)).toBe(0)
  })

  it('negative: without the card in play missing animals score no bonus', () => {
    const session = setup(() => {})
    expect(bonusScore(session.getState(), CARD_ID)).toBe(0)
  })
})
