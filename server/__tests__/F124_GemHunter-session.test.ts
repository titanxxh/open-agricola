import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'

const CARD_ID = 'F124_GemHunter'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 6124,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 0, wood: 0, clay: 0, reed: 0, stone: 0, grain: 0, vegetable: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const take = (spaceId: string, configure: (player: PlayerState, state: GameState) => void, actor = 0) => {
  const response = setup((player, state) => {
    state.currentPlayerIndex = actor
    configure(player, state)
  }).takeAction(actor, spaceId)
  expect(response.ok, response.error).toBe(true)
  return response
}

describe('F124 Gem Hunter', () => {
  it.each([
    { stock: 1, total: { clay: 1, stone: 1, food: 1 } },
    { stock: 2, total: { clay: 2, stone: 1, food: 1 } },
    { stock: 3, total: { clay: 3, stone: 1, food: 0 } },
    { stock: 5, total: { clay: 5, stone: 1, food: 0 } },
  ])('positive: taking $stock clay gives stone, and food only below three clay', ({ stock, total }) => {
    const response = take('clay-pit', (player, state) => {
      player.occupationPlayed = [CARD_ID]
      state.actionSpaces.find(space => space.id === 'clay-pit')!.resources.clay = stock
    })
    expect(response.state.players[0]!.resources).toMatchObject(total)
  })

  it('negative: other goods, an opponent\'s clay and the card in hand give nothing', () => {
    const reed = take('reed-bank', player => { player.occupationPlayed = [CARD_ID] })
    expect(reed.state.players[0]!.resources).toMatchObject({ reed: 1, stone: 0, food: 0 })

    const opponent = take('clay-pit', player => { player.occupationPlayed = [CARD_ID] }, 1)
    expect(opponent.state.players[1]!.resources).toMatchObject({ clay: 1, stone: 0, food: 0 })
    expect(opponent.state.players[0]!.resources).toMatchObject({ stone: 0, food: 0 })

    const inHand = take('clay-pit', player => { player.occupationHand = [CARD_ID] })
    expect(inHand.state.players[0]!.resources).toMatchObject({ clay: 1, stone: 0, food: 0 })
  })
})
