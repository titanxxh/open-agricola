import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'

const CARD_ID = 'G161_FamilyPhysician'
const NEIGHBORS = ['meeting-place', 'farmland', 'forest', 'resource-market-4']
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 7161,
    options: { playerCount: 4 },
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

const occupy = (state: GameState, playerIndex: number, ...spaceIds: string[]) => {
  const player = state.players[playerIndex]!
  for (const spaceId of spaceIds) {
    state.actionSpaces.find(space => space.id === spaceId)!.takenBy.push({ playerId: player.id, workerId: player.workers[0]!.id })
  }
}

describe('G161 Family Physician', () => {
  it.each([
    { occupied: 2, total: { food: 1, grain: 1, vegetable: 0 } },
    { occupied: 3, total: { food: 0, grain: 2, vegetable: 0 } },
    { occupied: 4, total: { food: 0, grain: 1, vegetable: 1 } },
  ])('positive: Grain Seeds next to $occupied spaces occupied by others gives the matching good', ({ occupied, total }) => {
    const response = setup((player, state) => {
      player.occupationPlayed = [CARD_ID]
      NEIGHBORS.slice(0, occupied).forEach((spaceId, index) => occupy(state, 1 + index % 3, spaceId))
    }).takeAction(0, 'grain-seeds')
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject(total)
  })

  it('negative: own workers, non-adjacent spaces and the card in hand do not count', () => {
    const own = setup((player, state) => {
      player.occupationPlayed = [CARD_ID]
      occupy(state, 0, 'meeting-place')
      occupy(state, 1, 'farmland', 'fishing', 'reed-bank')
    }).takeAction(0, 'grain-seeds')
    expect(own.ok, own.error).toBe(true)
    expect(own.state.players[0]!.resources).toMatchObject({ food: 0, grain: 1, vegetable: 0 })

    const inHand = setup((player, state) => {
      player.occupationHand = [CARD_ID]
      occupy(state, 1, ...NEIGHBORS)
    }).takeAction(0, 'grain-seeds')
    expect(inHand.ok, inHand.error).toBe(true)
    expect(inHand.state.players[0]!.resources).toMatchObject({ food: 0, grain: 1, vegetable: 0 })
  })
})
