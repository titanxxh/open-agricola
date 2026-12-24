import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'

const CARD_ID = 'F107_Wheedler'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 6107,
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

describe('F107 Wheedler', () => {
  it.each([
    { space: 'fishing', food: 2 },
    { space: 'day-laborer', food: 3 },
  ])('positive: food from $space comes with one additional food', ({ space, food }) => {
    const response = take(space, player => { player.occupationPlayed = [CARD_ID] })
    expect(response.state.players[0]!.resources.food).toBe(food)
  })

  it('negative: food from a card on a foodless space gives nothing', () => {
    const response = take('reed-bank', player => {
      player.occupationPlayed = [CARD_ID]
      player.minorPlayed = ['H053_LandingNet']
    })
    expect(response.state.players[0]!.resources).toMatchObject({ reed: 1, food: 2 })
  })

  it('negative: an opponent\'s food and the card in hand give nothing', () => {
    const opponent = take('fishing', player => { player.occupationPlayed = [CARD_ID] }, 1)
    expect(opponent.state.players.map(player => player.resources.food)).toEqual([0, 1])

    const inHand = take('fishing', player => { player.occupationHand = [CARD_ID] })
    expect(inHand.state.players[0]!.resources.food).toBe(1)
  })
})
