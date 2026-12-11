import { describe, expect, it } from 'vitest'
import type { GameState } from '../../contract/types'
import { migrateLegacyBirths } from '../legacy-births'
import { createInitialState } from '../state-bootstrap'

const legacy = (configure: (state: GameState & Record<string, unknown>) => void) => {
  const state = createInitialState(2197, { playerCount: 2 }) as GameState & Record<string, unknown>
  configure(state)
  return state
}

describe('births saved before parents were recorded', () => {
  it('turns an open harvest placement into parents and newborns with cooking closed', () => {
    const state = legacy(saved => {
      const [first, second] = saved.players
      first!.resources.sheep = 6
      saved.harvestBreedSummary = {
        [first!.id]: { resources: { sheep: 1 }, animalTypes: 1, animalCount: 1 },
        [second!.id]: { resources: {}, animalTypes: 0, animalCount: 0 },
      }
      saved.harvestBreedPlacement = { [first!.id]: { minimums: { sheep: 3 }, animalCounts: { sheep: 5 } } }
    })
    const migrated = migrateLegacyBirths(state)
    expect(migrated).not.toHaveProperty('harvestBreedPlacement')
    expect(migrated.harvestBirths).toEqual({
      [state.players[0]!.id]: { parents: { sheep: 3 }, newborns: { sheep: 1 }, cookingClosed: true },
    })
    expect(migrateLegacyBirths(migrated)).toBe(migrated)
  })

  it('keeps cooking closed for a player whose harvest placement was already settled', () => {
    const state = legacy(saved => {
      saved.harvestBreedSummary = { [saved.players[0]!.id]: { resources: { boar: 1 }, animalTypes: 1, animalCount: 1 } }
      saved.harvestBreedPlacement = {}
    })
    expect(migrateLegacyBirths(state).harvestBirths).toEqual({
      [state.players[0]!.id]: { parents: {}, newborns: { boar: 1 }, settled: true, cookingClosed: true },
    })
  })

  it('turns an open placement outside the harvest into a birth and drops a species that left the farm', () => {
    const state = legacy(saved => {
      const owner = saved.players[0]!
      Object.assign(owner.resources, { sheep: 3, boar: 0 })
      saved.nonHarvestBreedPlacement = { [owner.id]: {
        newborns: { sheep: 1, boar: 1 }, minimums: { sheep: 3, boar: 3 }, animalCounts: { sheep: 3, boar: 3 },
      } }
    })
    const migrated = migrateLegacyBirths(state)
    expect(migrated).not.toHaveProperty('nonHarvestBreedPlacement')
    expect(migrated.nonHarvestBirths).toEqual({
      [state.players[0]!.id]: { parents: { sheep: 2 }, newborns: { sheep: 1 }, cookingClosed: true },
    })
  })

  it('leaves a state in the current format untouched', () => {
    const state = legacy(saved => {
      saved.harvestBirths = { [saved.players[0]!.id]: { parents: { sheep: 2 }, newborns: { sheep: 1 } } }
    })
    expect(migrateLegacyBirths(state)).toBe(state)
  })
})
