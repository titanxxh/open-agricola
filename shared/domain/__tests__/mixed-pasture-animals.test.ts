import { describe, expect, it } from 'vitest'
import { GameSession } from '../../../server/game/authoritative-session'
import { withActiveRegistry } from '../../cards/active-registry'
import { createOfficialCardRegistry } from '../../cards/__tests__/card-environment'
import type { GameState, Pasture, PlayerState } from '../../contract/types'
import { countAnimalOccupiedFarmyardSpaces } from '../animal-occupied-spaces'
import {
  canAccommodateAnimalTotals,
  getPlacedAnimalsByType,
  prefillAnimalZones,
  type AnimalZone,
} from '../animal-zones'
import { getAssignedAnimalsByType, subtractAnimalsFromBoard } from '../animals'
import { getPastureAnimalCounts, setPastureAnimalCounts, withPastureAnimalCounts } from '../pasture'

const MIXED = '__TEST_mixed_pasture_zone__'
const pasture = (overrides: Partial<Pasture> = {}): Pasture => ({
  id: 'p1', tiles: [{ row: 0, col: 4 }], animalType: null, animalCount: 0, ...overrides,
})

const setup = (pastures: Pasture[], resources: Partial<Record<'sheep' | 'boar' | 'cattle', number>> = {}) => {
  const session = new GameSession(961, undefined, { playerCount: 2 })
  const state = session.state
  const player = state.players[0]!
  Object.assign(player.resources, { sheep: 0, boar: 0, cattle: 0, ...resources })
  player.minorPlayed = [MIXED]
  player.houseAnimals = {}
  player.stableAnimals = {}
  player.stableTiles = [{ row: 0, col: 4 }]
  player.pastures = pastures
  const registry = createOfficialCardRegistry()
  registry.setEffect({
    id: MIXED,
    onComputeAnimalZones: (_player, zones) => {
      for (const zone of zones) {
        if (zone.zoneType !== 'pasture') continue
        zone.allowedAnimalType = null
        zone.maxAnimalTypes = 2
      }
    },
  })
  const plain = createOfficialCardRegistry()
  const run = <T>(fn: () => T) => withActiveRegistry(registry, fn)
  const without = <T>(fn: () => T) => withActiveRegistry(plain, fn)
  return { state, player, run, without }
}

describe('pasture animal counts', () => {
  it('reads legacy single-species pastures and writes counts only for several species', () => {
    expect(getPastureAnimalCounts(pasture({ animalType: 'sheep', animalCount: 3 }))).toMatchObject({ sheep: 3, boar: 0 })
    expect(getPastureAnimalCounts(pasture({ animalCounts: { sheep: 1, boar: 2 }, animalCount: 3 })))
      .toMatchObject({ sheep: 1, boar: 2 })
    expect(withPastureAnimalCounts(pasture(), { sheep: 1, boar: 2 }))
      .toEqual(pasture({ animalType: null, animalCount: 3, animalCounts: { sheep: 1, boar: 2 } }))
    expect(withPastureAnimalCounts(pasture({ animalCounts: { sheep: 1, boar: 2 } }), { boar: 2 }))
      .toEqual(pasture({ animalType: 'boar', animalCount: 2 }))
    const written = pasture({ animalCounts: { sheep: 1, boar: 1 }, animalCount: 2 })
    setPastureAnimalCounts(written, {})
    expect(written).toEqual(pasture())
  })

  it('counts and deducts each species of a mixed pasture', () => {
    const { state, player, run } = setup([pasture({ animalCount: 4, animalCounts: { sheep: 1, boar: 3 } })], { sheep: 1, boar: 3 })
    expect(run(() => getAssignedAnimalsByType(player, state))).toMatchObject({ sheep: 1, boar: 3 })
    expect(run(() => countAnimalOccupiedFarmyardSpaces(player, state, 'boar'))).toBe(1)
    run(() => subtractAnimalsFromBoard(player, { sheep: 1, boar: 1 }, state))
    expect(player.pastures[0]).toEqual(pasture({ animalType: 'boar', animalCount: 2 }))
    expect(player.resources).toMatchObject({ sheep: 0, boar: 2 })
  })

  it('accommodates two species in one zone but never a third', () => {
    // Two tiles with one stable hold 8; the house pet holds 1 of any species.
    const { state, player, run, without } = setup([pasture({ tiles: [{ row: 0, col: 3 }, { row: 0, col: 4 }] })])
    expect(run(() => canAccommodateAnimalTotals(state, player, { sheep: 4, boar: 4 }))).toBe(true)
    expect(run(() => canAccommodateAnimalTotals(state, player, { sheep: 3, boar: 3, cattle: 1 }))).toBe(true)
    expect(run(() => canAccommodateAnimalTotals(state, player, { sheep: 2, boar: 2, cattle: 2 }))).toBe(false)
    expect(without(() => canAccommodateAnimalTotals(state, player, { sheep: 2, boar: 2 }))).toBe(false)
  })

  it('counts only legally placed species and prefills within the species limit', () => {
    const { state, player, run, without } = setup(
      [pasture({ animalCount: 3, animalCounts: { sheep: 1, boar: 1, cattle: 1 } })],
      { sheep: 1, boar: 1, cattle: 1 },
    )
    expect(Object.values(run(() => getPlacedAnimalsByType(player, state))).reduce((sum, count) => sum + (count ?? 0), 0)).toBe(2)
    expect(Object.values(without(() => getPlacedAnimalsByType(player, state))).reduce((sum, count) => sum + (count ?? 0), 0)).toBe(1)

    const zones: AnimalZone[] = [
      { id: 'p1', zoneType: 'pasture', capacity: 4, animalType: null, animalCount: 0, allowedAnimalType: null, maxAnimalTypes: 2 },
    ]
    const empty = setup([pasture()], { sheep: 2, boar: 1, cattle: 1 })
    const [filled] = empty.run(() => prefillAnimalZones(empty.state as GameState, empty.player as PlayerState, zones))
    expect(Object.keys(filled!.animalCounts ?? {})).toHaveLength(2)
    expect(filled!.animalCount).toBe(3)
  })
})
