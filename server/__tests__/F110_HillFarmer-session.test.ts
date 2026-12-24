import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'

const CARD_ID = 'F110_HillFarmer'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 6110,
    configure: state => {
      state.round = 5
      revealRoundSpaces(state, 'fencing')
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

const ROOM_TILES = [{ row: 1, col: 0 }, { row: 2, col: 0 }, { row: 0, col: 0 }, { row: 0, col: 1 }]

const withRooms = (player: PlayerState, rooms: number) => {
  player.rooms = rooms
  player.roomTiles = ROOM_TILES.slice(0, rooms)
}

const plow = (session: GameSession, actor = 0) => {
  const offer = session.takeAction(actor, 'farmland')
  expect(offer.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'farm-select' } })
  const response = session.commitSelectionChoice(actor, { tile: { row: 2, col: 4 } })
  expect(response.ok, response.error).toBe(true)
  return response
}

describe('F110 Hill Farmer', () => {
  it.each([
    { rooms: 2, food: 2 },
    { rooms: 3, food: 1 },
    { rooms: 4, food: 0 },
  ])('with $rooms rooms plowing a field gives $food food', ({ rooms, food }) => {
    const response = plow(setup(player => {
      player.occupationPlayed = [CARD_ID]
      withRooms(player, rooms)
    }))
    expect(response.state.players[0]!.fields).toHaveLength(1)
    expect(response.state.players[0]!.resources.food).toBe(food)
  })

  it.each([
    { rooms: 2, food: 2 },
    { rooms: 3, food: 1 },
  ])('positive: with $rooms rooms building four fences in one action gives $food food once', ({ rooms, food }) => {
    const session = setup(player => {
      player.occupationPlayed = [CARD_ID]
      player.resources.wood = 4
      withRooms(player, rooms)
    })
    const offer = session.takeAction(0, 'fencing')
    expect(offer.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'farm-select', farm: { farmType: 'fence' } } })
    const response = session.commitSelectionChoice(0, { edges: ['H-0-4', 'H-1-4', 'V-0-4', 'V-0-5'], palisadeEdges: [] })
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.fenceSegments).toHaveLength(4)
    expect(response.state.players[0]!.resources.food).toBe(food)
  })

  it('negative: an opponent\'s plowing and the card in hand give nothing', () => {
    const opponent = plow(setup((player, state) => {
      player.occupationPlayed = [CARD_ID]
      state.currentPlayerIndex = 1
    }), 1)
    expect(opponent.state.players[1]!.fields).toHaveLength(1)
    expect(opponent.state.players.map(player => player.resources.food)).toEqual([0, 0])

    const inHand = plow(setup(player => { player.occupationHand = [CARD_ID] }))
    expect(inHand.state.players[0]!.resources.food).toBe(0)
  })
})
