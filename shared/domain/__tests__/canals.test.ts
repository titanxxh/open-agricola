import { describe, expect, it } from 'vitest'
import {
  countCanalsLeftInSupply,
  countFieldWater,
  countPastureWater,
  countTileWater,
  getCanalEdgesInReach,
  getNextCanalEdges,
  hasWaterForSowing,
  riverEdgeIds,
  validateCanalSelection,
  type CanalFarm,
} from '../canals'

const farm = (canals: string[] = [], overrides: Partial<CanalFarm> = {}): CanalFarm => ({
  canals,
  roomTiles: [{ row: 1, col: 0 }, { row: 2, col: 0 }],
  ...overrides,
})

const fieldFarm = (overrides: Partial<Parameters<typeof hasWaterForSowing>[0]> = {}): Parameters<typeof hasWaterForSowing>[0] =>
  ({ canals: [], fields: [], pastures: [], ...overrides })

describe('water of pastures and fields', () => {
  it('counts each canal around or through a pasture once, and the river for each space', () => {
    const tiles = [{ row: 0, col: 3 }, { row: 0, col: 4 }, { row: 1, col: 4 }]
    expect(countPastureWater(farm(), tiles)).toBe(2)
    expect(countPastureWater(farm(['V-0-4', 'H-1-3', 'H-2-4', 'V-2-4']), tiles)).toBe(5)
    expect(countPastureWater(farm(['H-1-4']), [{ row: 0, col: 2 }])).toBe(0)
    expect(countPastureWater({}, tiles)).toBe(0)
  })

  it('needs water to sow a farmyard space, but not a card or a game without Irrigation', () => {
    expect(hasWaterForSowing(fieldFarm(), { row: 0, col: 4 })).toBe(true)
    expect(hasWaterForSowing(fieldFarm(), { row: 0, col: 3 })).toBe(false)
    expect(hasWaterForSowing(fieldFarm(), { row: -1, col: 2068 })).toBe(true)
    expect(hasWaterForSowing(fieldFarm({ canals: undefined }), { row: 0, col: 3 })).toBe(true)
  })

  it('gives a pasture that serves as a field the water of all its spaces, but not a field tile inside one', () => {
    const tiles = [{ row: 0, col: 3 }, { row: 0, col: 4 }]
    const pastures = [{ id: 'pasture', tiles, animalType: null, animalCount: 0 }]
    expect(countFieldWater(fieldFarm({ canals: ['H-1-4', 'V-0-4'], pastures }), tiles[0]!)).toBe(3)
    expect(hasWaterForSowing(fieldFarm({ pastures }), tiles[0]!)).toBe(true)
    expect(countFieldWater(fieldFarm({ pastures, fields: [{ ...tiles[0]!, stacks: [] }] }), tiles[0]!)).toBe(0)
  })

  it('needs water on a farmyard extension above the farm', () => {
    const tiles = [{ row: -1, col: 1 }, { row: -1, col: 2 }]
    const extension = { farmyardExtensions: [{ id: 'M050_FarmExtension-1', sourceCardId: 'M050_FarmExtension', tiles }] }
    expect(hasWaterForSowing(fieldFarm(extension), tiles[0]!)).toBe(false)
    expect(hasWaterForSowing(fieldFarm({ ...extension, canals: ['H-0-1'] }), tiles[0]!)).toBe(true)
  })
})

describe('water of a farmyard space', () => {
  it('counts the river as one canal for each space on the right edge', () => {
    expect(riverEdgeIds).toEqual(['V-0-5', 'V-1-5', 'V-2-5'])
    expect(countTileWater(farm(), { row: 1, col: 4 })).toBe(1)
    expect(countTileWater(farm(), { row: 1, col: 3 })).toBe(0)
  })

  it('counts every adjacent canal, at most four', () => {
    const canals = ['H-1-4', 'H-2-4', 'V-1-4']
    expect(countTileWater(farm(canals), { row: 1, col: 4 })).toBe(4)
    expect(countTileWater(farm(canals), { row: 0, col: 4 })).toBe(2)
    expect(countTileWater(farm(canals), { row: 1, col: 3 })).toBe(1)
  })

  it('gives water to a farmyard extension placed across the river', () => {
    const extended = farm([], { farmyardExtensions: [
      { id: 'M050_FarmExtension-1', sourceCardId: 'M050_FarmExtension', tiles: [{ row: 0, col: 5 }, { row: 1, col: 5 }] },
    ] })
    expect(countTileWater(extended, { row: 0, col: 5 })).toBe(1)
    expect(countTileWater(extended, { row: 0, col: 4 })).toBe(1)
    expect(getNextCanalEdges(extended, [])).toContain('H-1-5')
    expect(getNextCanalEdges(extended, [])).not.toContain('V-0-5')
  })

  it('has no water without the variant', () => {
    expect(countTileWater({}, { row: 1, col: 4 })).toBe(0)
  })
})

describe('building canals', () => {
  it('starts at the ends of the river spaces, including the edge of the board', () => {
    expect(getNextCanalEdges(farm(), []).sort()).toEqual(['H-0-4', 'H-1-4', 'H-2-4', 'H-3-4'])
  })

  it('continues from built and selected canals', () => {
    const next = getNextCanalEdges(farm(['H-1-4']), ['V-1-4'])
    expect(next).toEqual(expect.arrayContaining(['H-1-3', 'V-0-4', 'H-2-3', 'V-2-4', 'H-2-4']))
    expect(next).not.toContain('H-1-4')
    expect(next).not.toContain('H-1-2')
  })

  it('offers only the edges that the remaining selections can reach', () => {
    expect(getCanalEdgesInReach(farm(), 1)).toHaveLength(4)
    expect(getCanalEdgesInReach(farm(), 2)).toEqual(expect.arrayContaining(['H-1-3', 'V-0-4']))
    expect(getCanalEdgesInReach(farm(), 2)).not.toContain('H-1-2')
    expect(getCanalEdgesInReach(farm(), 0)).toEqual([])
    expect(getCanalEdgesInReach({ roomTiles: [] }, 3)).toEqual([])
  })

  it('accepts a connected set in any order', () => {
    expect(validateCanalSelection(farm(), ['H-1-3', 'H-1-4'], 3)).toEqual({ ok: true })
  })

  it.each([
    ['no canal', [], 'NO_SELECTION'],
    ['more than allowed', ['H-0-4', 'H-1-4', 'H-2-4', 'H-3-4'], 'TOO_MANY_CANALS'],
    ['the river itself', ['V-0-5'], 'INVALID_EDGE'],
    ['an edge outside the farm', ['H-9-9'], 'INVALID_EDGE'],
    ['the same edge twice', ['H-1-4', 'H-1-4'], 'INVALID_EDGE'],
    ['a canal away from the water', ['H-1-2'], 'CANAL_NOT_CONNECTED'],
  ])('rejects %s', (_, edges, code) => {
    expect(validateCanalSelection(farm(), edges, 3)).toEqual({ ok: false, code })
  })

  it('rejects a built canal and a canal between two rooms', () => {
    expect(validateCanalSelection(farm(['H-1-4']), ['H-1-4'], 3)).toEqual({ ok: false, code: 'INVALID_EDGE' })
    const wet = farm(['H-2-4', 'H-2-3', 'H-2-2', 'H-2-1'])
    expect(validateCanalSelection(wet, ['H-2-0'], 3)).toEqual({ ok: false, code: 'CANAL_THROUGH_HOUSE' })
    expect(getNextCanalEdges(wet, [])).not.toContain('H-2-0')
    expect(getNextCanalEdges(wet, [])).toContain('V-1-1')
  })

  it('shares sixty canals between all players', () => {
    const many = Array.from({ length: 30 }, (_, index) => `H-${index}-0`)
    expect(countCanalsLeftInSupply({ players: [{ canals: many }, { canals: many.slice(1) }], futureMeeples: [] })).toBe(1)
    expect(countCanalsLeftInSupply({ players: [{ canals: many }, { canals: many }], futureMeeples: [] })).toBe(0)
    expect(countCanalsLeftInSupply({ players: [{}, {}], futureMeeples: [] })).toBe(60)
  })
})
