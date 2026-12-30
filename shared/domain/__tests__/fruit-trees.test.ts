import { describe, expect, it } from 'vitest'
import { getNextConnectedPositions, keepConnectedPositions } from '../farmyard-geometry'
import { hasGrowingFruitTrees, planFruitTreeGrowth } from '../fruit-trees'

const tile = (row: number, col: number) => ({ row, col })

describe('connected positions', () => {
  const candidates = [tile(0, 0), tile(0, 1), tile(0, 3), tile(1, 1), tile(2, 2)]

  it('offers every tile first and only neighbours afterwards', () => {
    expect(getNextConnectedPositions(candidates, [])).toEqual(candidates)
    expect(getNextConnectedPositions(candidates, [tile(0, 0)])).toEqual([tile(0, 1)])
    expect(getNextConnectedPositions(candidates, [tile(0, 0), tile(0, 1)])).toEqual([tile(1, 1)])
  })

  it('drops picks that no longer join the others', () => {
    expect(keepConnectedPositions([tile(0, 0), tile(0, 1), tile(1, 1)], [])).toEqual([tile(0, 0), tile(0, 1), tile(1, 1)])
    expect(keepConnectedPositions([tile(0, 0), tile(1, 1), tile(2, 2)], [])).toEqual([tile(0, 0)])
    expect(keepConnectedPositions([tile(0, 4), tile(0, 3)], [tile(0, 2)])).toEqual([tile(0, 3), tile(0, 4)])
    expect(keepConnectedPositions([tile(0, 4)], [tile(0, 2)])).toEqual([])
    expect(keepConnectedPositions([], [])).toEqual([])
  })
})

describe('tree growth', () => {
  it.each([
    [1, [], { wood: 2, levels: 1, fruit: 0 }],
    [1, ['H-1-4', 'V-0-4'], { wood: 4, levels: 3, fruit: 0 }],
    [3, ['H-1-4', 'V-0-4'], { wood: 4, levels: 1, fruit: 1 }],
    [4, [], { wood: 4, levels: 0, fruit: 1 }],
  ])('a tree with %i wood at the river and canals %o', (wood, canals, expected) => {
    const farm = { canals, fruitTrees: [{ ...tile(0, 4), wood }] }
    const { trees, levels, fruit } = planFruitTreeGrowth(farm)
    expect({ wood: trees[0]!.wood, levels, fruit }).toEqual(expected)
    expect(hasGrowingFruitTrees(farm)).toBe(true)
    expect(farm.fruitTrees[0]!.wood).toBe(wood)
  })

  it('does nothing without water or trees', () => {
    expect(hasGrowingFruitTrees({ canals: [], fruitTrees: [{ ...tile(0, 2), wood: 4 }] })).toBe(false)
    expect(hasGrowingFruitTrees({ canals: [] })).toBe(false)
  })
})
