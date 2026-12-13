import { afterEach, describe, expect, it } from 'vitest'
import type { PlayerState } from '../../shared/contract/types'
import { getFarmyardTilePositions, positionKey } from '../../shared/domain/farm'
import type { GameSession } from '../game/authoritative-session'
import { playMinor } from './_helpers/card-regression-session'
import { createWorkSession } from './_helpers/session-fixtures'

const RESERVE = 'M038_NatureReserve'
const SPECIAL = 'M039_SpecialPasture'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach((session) => session.dispose()))

function setup(card: string, configure: (player: PlayerState) => void) {
  const session = createWorkSession({
    seed: 2228,
    options: { playerCount: 2, enableFarmersOfTheMoor: true, allowIncompleteFarmersOfTheMoorMinorDeal: true },
    configure(state) {
      const player = state.players[0]!
      player.minorHand = [card]
      Object.assign(player.resources, { food: 1, wood: 6 })
      player.farmTerrain = []
      player.pastures = [{ id: 'old', tiles: [{ row: 0, col: 4 }], animalType: null, animalCount: 0 }]
      player.fenceSegments = ['H-0-4', 'H-1-4', 'V-0-4', 'V-0-5'].map((edge) =>
        ({ edge, type: 'fence', source: { kind: 'own', ownerPlayerId: player.id } }))
      configure(player)
    },
  })
  sessions.push(session)
  return session
}

function expectUnavailable(card: string, configure: (player: PlayerState) => void) {
  const session = setup(card, configure)
  const response = playMinor(session, card)
  expect(response.ok, response.error).toBe(true)
  const owner = response.state.players[0]!
  expect(owner.minorHand).toContain(card)
  expect(owner.minorPlayed).not.toContain(card)
  expect(owner.resources).toMatchObject({ food: 1, wood: 6 })
  expect(response.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
}

describe('Moor one-space fence admission', () => {
  it('M038 requires a forest or moor next to a pasture', () => {
    expectUnavailable(RESERVE, (player) => {
      player.farmTerrain = [{ row: 0, col: 2, kind: 'forest' }]
    })
  })

  it('M039 requires a pasture even if unused spaces are available', () => {
    expectUnavailable(SPECIAL, (player) => {
      player.pastures = []
      player.fenceSegments = []
    })
  })

  it.each(['occupied', 'locked'])('M039 requires a non-adjacent space even when the last one is %s', (condition) => {
    expectUnavailable(SPECIAL, (player) => {
      const distant = { row: 0, col: 0 }
      const keep = new Set([...player.roomTiles, { row: 0, col: 4 }, { row: 0, col: 3 }].map(positionKey))
      if (condition === 'locked') {
        keep.add(positionKey(distant))
        player.minorPlayed = ['B038_FutureBuildingSite']
        player.cardStates.B038_FutureBuildingSite = { extraData: { locked: [distant] } }
      }
      player.fields = getFarmyardTilePositions(player)
        .filter((tile) => !keep.has(positionKey(tile))).map((tile) => ({ ...tile, stacks: [] }))
    })
  })

  for (const [card, edges] of [
    [RESERVE, ['H-0-3', 'H-1-3', 'V-0-3']],
    [SPECIAL, ['H-2-4', 'H-3-4', 'V-2-4', 'V-2-5']],
  ] as const) {
    const leaveFences = (player: PlayerState, count: number) => {
      player.farmTerrain = [{ row: 0, col: 3, kind: 'moor' }]
      player.supplyTokensConsumed = { fence: 15 - player.fenceSegments.length - count }
    }

    it(`${card} cannot use Wood Palisades to replace a missing fence`, () => {
      expectUnavailable(card, (player) => {
        leaveFences(player, edges.length - 1)
        player.minorPlayed = ['B030_WoodPalisades']
      })
    })

    it(`${card} can use the final fence held on Ash Trees`, () => {
      const session = setup(card, (player) => {
        leaveFences(player, edges.length)
        player.minorPlayed = ['E074_AshTrees']
        player.cardStates.E074_AshTrees = { counters: { fences: 1 } }
      })
      const bought = playMinor(session, card)
      expect(bought.ok, bought.error).toBe(true)
      expect(bought.interaction).toMatchObject({ sourceCard: 'E074_AshTrees' })
      const skipped = session.resolveChoice(0, '__skip__')
      expect(skipped.ok, skipped.error).toBe(true)
      const fenced = session.commitSelectionChoice(0, { edges: [...edges] })
      expect(fenced.ok, fenced.error).toBe(true)
      const owner = fenced.state.players[0]!
      expect(owner.cardStates.E074_AshTrees?.counters?.fences).toBe(0)
      expect(owner.pastures).toHaveLength(card === RESERVE ? 1 : 2)
      expect(owner.resources).toMatchObject(card === RESERVE ? { food: 0, wood: 6 } : { food: 1, wood: 4 })
    })
  }
})
