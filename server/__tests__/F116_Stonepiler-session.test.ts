import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'

const CARD_ID = 'F116_Stonepiler'
const ONE_CELL_FENCES = ['H-0-1', 'H-1-1', 'V-0-1', 'V-0-2']
const EXTENSION_FENCES = ['H-0-2', 'H-1-2', 'V-0-3']
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 6116,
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
        Object.assign(player.resources, { food: 10, wood: 0, clay: 0, reed: 0, stone: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const paidFor = (response: SessionResponse, purpose: string) => {
  const paid = response.state.events.filter(event => event.type === 'resource.paid' && event.paymentFor === purpose)
  return paid.map(event => event.type === 'resource.paid' ? event.resources : {})
}

const fence = (session: GameSession, edges: string[]) => {
  let response = session.takeAction(0, 'fencing')
  expect(response.ok, response.error).toBe(true)
  expect(response.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'farm-select', farm: { farmType: 'fence' } } })
  response = session.commitSelectionChoice(0, { edges, palisadeEdges: [] })
  return response
}

describe('F116 Stonepiler', () => {
  it('positive: two stone pay for four fences', () => {
    const session = setup(player => {
      player.occupationPlayed = [CARD_ID]
      player.resources.stone = 2
    })
    const response = fence(session, ONE_CELL_FENCES)

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.fenceSegments).toHaveLength(4)
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 0, stone: 0 })
    expect(paidFor(response, 'fencing')).toEqual([{ stone: 2 }])
  })

  it('positive: an odd fence cost can be covered by stone without creating wood', () => {
    const session = setup(player => {
      player.occupationPlayed = [CARD_ID]
      player.resources.stone = 2
      player.pastures = [{ id: 'pasture', tiles: [{ row: 0, col: 1 }], animalType: null, animalCount: 0 }]
      player.fenceSegments = ONE_CELL_FENCES.map(edge => ({ edge, type: 'fence' as const }))
    })
    const response = fence(session, EXTENSION_FENCES)

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.fenceSegments).toHaveLength(7)
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 0, stone: 0 })
  })

  it('positive: one stone pays for a stable', () => {
    const session = setup(player => {
      player.occupationPlayed = [CARD_ID]
      player.resources.stone = 1
    })
    let response = session.takeAction(0, 'farm-expansion')
    expect(response.ok, response.error).toBe(true)
    if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'farm-select'
      || response.interaction.request.farm.farmType !== 'stable') throw new Error('expected stable selection')
    const stable = response.interaction.request.farm.selectableTiles[0]!
    response = session.commitSelectionChoice(0, { stables: [stable] })

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.stableTiles).toEqual([stable])
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 0, stone: 0 })
    expect(paidFor(response, 'stables')).toEqual([{ stone: 1 }])
  })

  it('negative: without the card, or for a room, stone does not replace wood', () => {
    const inHand = setup(player => {
      player.occupationHand = [CARD_ID]
      player.resources.stone = 2
    })
    expect(inHand.takeAction(0, 'fencing').ok).toBe(false)
    expect(inHand.getState().state.players[0]!.resources.stone).toBe(2)

    const room = setup(player => {
      player.occupationPlayed = [CARD_ID]
      Object.assign(player.resources, { stone: 5, reed: 2 })
    })
    const response = room.takeAction(0, 'farm-expansion')
    if (response.ok && response.interaction.stateId === 'wait' && response.interaction.request.kind === 'farm-select') {
      expect(response.interaction.request.farm.farmType).not.toBe('room')
    }
    expect(room.getState().state.players[0]!.rooms).toBe(2)
  })
})
