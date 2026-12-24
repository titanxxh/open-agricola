import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'
import { playOccupation } from './_helpers/card-play-lifecycle'

const CARD_ID = 'H142_LandAgent'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 8142,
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

describe('H142 Land Agent', () => {
  it('positive: the owner using vegetable-seeds collects its goods plus the card goods', () => {
    const response = use('vegetable-seeds', player => { player.occupationPlayed = [CARD_ID] })
    expect(response.state.players[0]!.resources).toMatchObject({ vegetable: 1, grain: 1 })
    expect(response.state.events.some(event => event.type === 'resource.moved' && event.sourceCardId === CARD_ID)).toBe(true)
  })

  it('negative: another space, an opponent\'s use and the card in hand add nothing', () => {
    const other = use('grain-seeds', player => { player.occupationPlayed = [CARD_ID] })
    expect(other.state.players[0]!.resources).toMatchObject({ grain: 1, vegetable: 0 })

    const opponent = use('vegetable-seeds', player => { player.occupationPlayed = [CARD_ID] }, 1)
    expect(opponent.state.players[1]!.resources).toMatchObject({ vegetable: 1, grain: 0 })
    expect(opponent.state.players[0]!.resources).toMatchObject({ vegetable: 0, grain: 0 })

    const inHand = use('vegetable-seeds', player => { player.occupationHand = [CARD_ID] })
    expect(inHand.state.players[0]!.resources).toMatchObject({ vegetable: 1, grain: 0 })
  })

  it('positive: playing it gives one vegetable at once and no grain', () => {
    const response = playOccupation(setup(player => { player.occupationHand = [CARD_ID] }), CARD_ID)
    expect(response.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(response.state.players[0]!.resources).toMatchObject({ vegetable: 1, grain: 0 })
  })
})
