import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'

const CARD_ID = 'H053_LandingNet'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void, playerCount: number) => {
  const session = createWorkSession({
    seed: 8053,
    options: { playerCount },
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

const use = (spaceId: string, configure: (player: PlayerState, state: GameState) => void, playerCount = 2, actor = 0) => {
  const response = setup((player, state) => {
    state.currentPlayerIndex = actor
    configure(player, state)
  }, playerCount).takeAction(actor, spaceId)
  expect(response.ok, response.error).toBe(true)
  return response
}

const cardFood = (response: SessionResponse) => response.state.events
  .filter(event => event.type === 'resource.moved' && event.sourceCardId === CARD_ID)
  .reduce((total, event) => total + (event.type === 'resource.moved' ? event.resources.food ?? 0 : 0), 0)

describe('H053 Landing Net', () => {
  it('positive: Reed Bank gives two food with two players', () => {
    const response = use('reed-bank', player => { player.minorPlayed = [CARD_ID] })
    expect(response.state.players[0]!.resources).toMatchObject({ reed: 1, food: 2 })
    expect(cardFood(response)).toBe(2)
  })

  it.each([
    { playerCount: 3, space: 'reed-bank', food: 2 },
    { playerCount: 3, space: 'resource-market', food: 1 },
    { playerCount: 4, space: 'resource-market-4', food: 1 },
  ])('positive: with $playerCount players $space gives $food additional food', ({ playerCount, space, food }) => {
    expect(cardFood(use(space, player => { player.minorPlayed = [CARD_ID] }, playerCount))).toBe(food)
  })

  it('negative: another space, an opponent\'s use and the card in hand give nothing', () => {
    expect(cardFood(use('clay-pit', player => { player.minorPlayed = [CARD_ID] }))).toBe(0)

    const opponent = use('reed-bank', player => { player.minorPlayed = [CARD_ID] }, 2, 1)
    expect(opponent.state.players[0]!.resources.food).toBe(0)
    expect(opponent.state.players[1]!.resources).toMatchObject({ reed: 1, food: 0 })

    const inHand = use('reed-bank', player => { player.minorHand = [CARD_ID] })
    expect(inHand.state.players[0]!.resources).toMatchObject({ reed: 1, food: 0 })
  })
})
