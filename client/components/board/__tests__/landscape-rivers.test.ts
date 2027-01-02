import { describe, expect, it } from 'vitest'
import { actionBoardRailPositions, actionBoardRailWidth } from '../action-board-rail'
import { ashore, inRiver, moorRiver } from '../landscape/rivers'
import { betweenSites, expansionBoards, isTall, site, type MapPlan } from '../landscape/sites'

const extensions: Record<number, number> = { 2: 0, 3: 170, 4: 170, 5: 360, 6: 540 }
const moor = (count: number) => ['moor-infirmary', ...(count === 2 ? ['moor-resource-market-12'] : [])]
const water = (count: number) => ['fruit-seeds', 'irrigation', 'fruit-utilization', ...(count > 4 ? ['trenching'] : [])]
const plan = (count: number, spaceIds: string[]): MapPlan => {
  const actions = spaceIds.map(id => ({ id }))
  const rail = actionBoardRailWidth(actions)
  const positions = actionBoardRailPositions(actions, extensions[count])
  return { width: extensions[count] + rail + 830, height: 795, rail, count, sites: spaceIds.map(id => site(id, positions[id])) }
}

describe('rivers beside the action board', () => {
  it.each([2, 3, 4, 5, 6])('flow past every space of the expansion boards with %i players', count => {
    for (const spaceIds of [moor(count), water(count), [...moor(count), ...water(count)]]) {
      const map = plan(count, spaceIds)
      const wet = map.sites.flatMap(({ id, x, y, top, height }) =>
        [x - 45, x, x + 45].flatMap(u => [top + 10, y, top + height - 24].filter(v => inRiver(map, u, v)).map(v => `${id} ${u},${v}`)))
      expect(wet).toEqual([])
    }
  })

  it('gives the Irrigation board its own water and keeps the river of the Moor board at the edge of the map', () => {
    expect(expansionBoards(plan(3, [...moor(3), ...water(3)])).map(({ left, watered }) => [left, watered])).toEqual([[170, false], [306, true]])
    expect(moorRiver(plan(2, moor(2)))).toBe(true)
    expect(moorRiver(plan(3, moor(3)))).toBe(false)
    expect(moorRiver(plan(2, [...moor(2), ...water(2)]))).toBe(false)
  })

  it('draws the Infirmary as a tall building from three players on and keeps plants out of it', () => {
    const tall = (count: number) => plan(count, moor(count)).sites.filter(isTall).map(({ id }) => id)
    expect([2, 3, 4, 5, 6].map(tall)).toEqual([[], ...Array(4).fill(['moor-infirmary'])])
    const { sites } = plan(3, moor(3))
    expect([300, 640, 720].map(base => betweenSites(sites, base, 60))).toEqual([false, false, true])
  })

  it('sends a tree in the water to the nearest bank', () => {
    const map = plan(2, moor(2))
    expect(inRiver(map, 66, 600)).toBe(true)
    const x = ashore(map, 66, 600, 6)
    expect(x).toBeLessThan(66)
    expect(inRiver(map, x, 600, 6)).toBe(false)
    expect(ashore(map, 5, 600, 6)).toBe(5)
  })
})
