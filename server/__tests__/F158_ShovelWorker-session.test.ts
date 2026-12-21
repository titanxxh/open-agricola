import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { createWorkSession } from './_helpers/session-fixtures'
import { autoAdvanceRoundEnd } from './_helpers/round-end'

const CARD_ID = 'F158_ShovelWorker'
const PASTURE_TILES = [{ row: 0, col: 4 }, { row: 1, col: 4 }, { row: 2, col: 4 }, { row: 0, col: 3 }, { row: 1, col: 3 }, { row: 2, col: 3 }]
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const harvest = (pastures: number, configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 6158,
    configure: state => {
      state.round = 4
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        player.fields = []
        player.pastures = []
        markAllWorkersUsed(state, player)
        Object.assign(player.resources, { food: 10, grain: 0, vegetable: 0, sheep: 0, boar: 0, cattle: 0 })
      }
      state.players[0]!.pastures = PASTURE_TILES.slice(0, pastures)
        .map((tile, index) => ({ id: `pasture-${index}`, tiles: [tile], animalType: null, animalCount: 0 }))
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return autoAdvanceRoundEnd(session, {
    onChoice: interaction => { throw new Error(`unexpected prompt: ${JSON.stringify(interaction)}`) },
  })
}

const cardFood = (response: SessionResponse) => response.state.events
  .filter(event => event.type === 'resource.moved' && event.sourceCardId === CARD_ID)
  .reduce((total, event) => total + (event.type === 'resource.moved' ? event.resources.food ?? 0 : 0), 0)

describe('F158 Shovel Worker', () => {
  it.each([
    { pastures: 2, food: 1 },
    { pastures: 3, food: 2 },
    { pastures: 4, food: 3 },
    { pastures: 5, food: 4 },
    { pastures: 6, food: 4 },
  ])('positive: $pastures pastures give $food food in the field phase', ({ pastures, food }) => {
    const response = harvest(pastures, player => { player.occupationPlayed = [CARD_ID] })
    expect(response.state.round).toBe(5)
    expect(cardFood(response)).toBe(food)
  })

  it('negative: one pasture, or the card in hand, give nothing', () => {
    const one = harvest(1, player => { player.occupationPlayed = [CARD_ID] })
    expect(one.state.round).toBe(5)
    expect(cardFood(one)).toBe(0)

    const inHand = harvest(4, player => { player.occupationHand = [CARD_ID] })
    expect(inHand.state.round).toBe(5)
    expect(cardFood(inHand)).toBe(0)
  })
})
