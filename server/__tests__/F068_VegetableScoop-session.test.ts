import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'

const CARD_ID = 'F068_VegetableScoop'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 6068,
    configure: state => {
      state.round = 8
      revealRoundSpaces(state, 'vegetable-seeds')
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

describe('F068 Vegetable Scoop', () => {
  it('positive: the owner using vegetable-seeds collects its goods plus the card goods', () => {
    const response = use('vegetable-seeds', player => { player.minorPlayed = [CARD_ID] })
    expect(response.state.players[0]!.resources).toMatchObject({ vegetable: 2 })
    expect(response.state.events.some(event => event.type === 'resource.moved' && event.sourceCardId === CARD_ID)).toBe(true)
  })

  it('negative: another space, an opponent\'s use and the card in hand add nothing', () => {
    const other = use('grain-seeds', player => { player.minorPlayed = [CARD_ID] })
    expect(other.state.players[0]!.resources).toMatchObject({ grain: 1, vegetable: 0 })

    const opponent = use('vegetable-seeds', player => { player.minorPlayed = [CARD_ID] }, 1)
    expect(opponent.state.players[1]!.resources).toMatchObject({ vegetable: 1 })
    expect(opponent.state.players[0]!.resources).toMatchObject({ vegetable: 0 })

    const inHand = use('vegetable-seeds', player => { player.minorHand = [CARD_ID] })
    expect(inHand.state.players[0]!.resources).toMatchObject({ vegetable: 1 })
  })
})
