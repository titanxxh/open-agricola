import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'

const CARD_ID = 'H049_FishingRod'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 8049,
    configure: state => {
      state.round = 1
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

const use = (spaceId: string, configure: (player: PlayerState, state: GameState) => void, actor = 0) => {
  const response = setup((player, state) => {
    state.currentPlayerIndex = actor
    configure(player, state)
  }).takeAction(actor, spaceId)
  expect(response.ok, response.error).toBe(true)
  return response
}

describe('H049 Fishing Rod', () => {
  it('positive: the owner using fishing collects its goods plus the card goods', () => {
    const response = use('fishing', player => { player.minorPlayed = [CARD_ID] })
    expect(response.state.players[0]!.resources).toMatchObject({ food: 2 })
    expect(response.state.events.some(event => event.type === 'resource.moved' && event.sourceCardId === CARD_ID)).toBe(true)
  })

  it.each([
    { round: 7, food: 2 },
    { round: 8, food: 3 },
    { round: 14, food: 3 },
  ])('positive: in round $round Fishing with one food on it yields $food food', ({ round, food }) => {
    const response = use('fishing', (player, state) => {
      state.round = round
      player.minorPlayed = [CARD_ID]
    })
    expect(response.state.players[0]!.resources.food).toBe(food)
  })

  it('negative: another space, an opponent\'s use and the card in hand add nothing', () => {
    const other = use('day-laborer', player => { player.minorPlayed = [CARD_ID] })
    expect(other.state.players[0]!.resources).toMatchObject({ food: 2 })

    const opponent = use('fishing', player => { player.minorPlayed = [CARD_ID] }, 1)
    expect(opponent.state.players[1]!.resources).toMatchObject({ food: 1 })
    expect(opponent.state.players[0]!.resources).toMatchObject({ food: 0 })

    const inHand = use('fishing', player => { player.minorHand = [CARD_ID] })
    expect(inHand.state.players[0]!.resources).toMatchObject({ food: 1 })
  })
})
