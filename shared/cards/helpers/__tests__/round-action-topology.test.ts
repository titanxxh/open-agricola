import { describe, expect, it } from 'vitest'
import { createCardWorkerSpace } from '../../../domain/card-worker-space'
import { createInitialState, type InitialStateOptions } from '../../../session/state-bootstrap'
import {
  getAdjacentBoardActionSpaceIds,
  getBoardActionSpaceBoard,
  getBoardColumns,
  getBoardColumnSpaceIds,
  getBoardIntersections,
  getLeftBoardActionSpaceId,
  getLeftRoundActionSpaceId,
  getRoundActionSlot,
  getRoundSpaceActionId,
  isRoundSpaceOccupied,
} from '../round-action-topology'

const stateFor = (round: number, occupiedIds: string[] = [], playerCount = 5, options: InitialStateOptions = {}) => {
  const state = createInitialState(1, { playerCount, ...options })
  state.round = round
  for (const space of state.actionSpaces) {
    const slot = state.roundActionOrder.indexOf(space.id)
    if (slot >= 0) space.id = `round-${slot + 1}`
    if (occupiedIds.includes(space.id)) space.takenBy.push({ playerId: 'p1', workerId: '1' })
  }
  state.roundActionOrder = state.roundActionOrder.map((_, index) => `round-${index + 1}`)
  return state
}

describe('round action topology helpers', () => {
  it('maps revealed action ids to round slots and hides unrevealed slots', () => {
    const state = stateFor(5)

    expect(getRoundActionSlot(state, 'round-5')).toEqual({ roundNumber: 5, actionId: 'round-5' })
    expect(getRoundActionSlot(state, 'round-6')).toBeNull()
    expect(getRoundSpaceActionId(state, 5)).toBe('round-5')
    expect(getRoundSpaceActionId(state, 6)).toBeNull()
    expect(getRoundSpaceActionId(state, 0)).toBeNull()
    expect(getRoundSpaceActionId(state, 15)).toBeNull()
  })

  it('returns horizontal left neighbors within the confirmed board rows', () => {
    const state = stateFor(14)

    expect(getLeftRoundActionSpaceId(state, 'round-1')).toBeNull()
    expect(getLeftRoundActionSpaceId(state, 'round-2')).toBe('round-1')
    expect(getLeftRoundActionSpaceId(state, 'round-3')).toBe('round-2')
    expect(getLeftRoundActionSpaceId(state, 'round-4')).toBe('round-3')
    expect(getLeftRoundActionSpaceId(state, 'round-5')).toBeNull()
    expect(getLeftRoundActionSpaceId(state, 'round-6')).toBe('round-5')
    expect(getLeftRoundActionSpaceId(state, 'round-7')).toBe('round-6')
    expect(getLeftRoundActionSpaceId(state, 'round-8')).toBeNull()
    expect(getLeftRoundActionSpaceId(state, 'round-9')).toBe('round-8')
    expect(getLeftRoundActionSpaceId(state, 'round-10')).toBeNull()
    expect(getLeftRoundActionSpaceId(state, 'round-11')).toBe('round-10')
    expect(getLeftRoundActionSpaceId(state, 'round-12')).toBeNull()
    expect(getLeftRoundActionSpaceId(state, 'round-13')).toBe('round-12')
    expect(getLeftRoundActionSpaceId(state, 'round-14')).toBe('round-13')
  })

  it('returns the physical board action immediately left of fixed and round spaces', () => {
    const fivePlayer = stateFor(14)

    expect(getLeftBoardActionSpaceId(fivePlayer, 'round-1')).toBe('farm-expansion')
    expect(getLeftBoardActionSpaceId(fivePlayer, 'farm-expansion')).toBe('copse-56')
    expect(getLeftBoardActionSpaceId(fivePlayer, 'forest')).toBe('grain-seeds')
    expect(getLeftBoardActionSpaceId(fivePlayer, 'round-2')).toBe('round-1')
    expect(getLeftBoardActionSpaceId(fivePlayer, 'lessons-56-2f')).toBeNull()

    const sixPlayer = stateFor(14, [], 6)
    expect(getLeftBoardActionSpaceId(sixPlayer, 'lessons-56-2f')).toBe('farm-supplies-6')
  })

  it('lists the points where four spaces of two neighbouring columns meet', () => {
    const main = [
      ['grain-seeds', 'forest', 'farmland', 'clay-pit'], ['farmland', 'clay-pit', 'lessons', 'reed-bank'],
      ['lessons', 'reed-bank', 'day-laborer', 'fishing'], ['day-laborer', 'fishing', 12, 13],
      [1, 2, 'forest', 5], ['forest', 5, 'clay-pit', 8],
      [2, 3, 5, 6], [5, 6, 8, 9], [8, 9, 10, 11], [3, 4, 6, 7],
    ]
    expect(getBoardIntersections(stateFor(1, [], 2))).toEqual(main)
    expect(getBoardIntersections(stateFor(1, [], 4))).toEqual([
      ['copse', 'farm-expansion', 'grove', 'meeting-place'], ['resource-market-4', 'grain-seeds', 'hollow-4', 'farmland'],
      ['hollow-4', 'farmland', 'lessons-4', 'lessons'], ['lessons-4', 'lessons', 'traveling-players', 'day-laborer'],
      ...main,
    ])
    for (const players of [5, 6]) {
      const found = getBoardIntersections(stateFor(1, [], players))
      expect(found).toEqual(expect.arrayContaining(main))
      expect(found.every(slots => new Set(slots).size === 4)).toBe(true)
    }
  })

  it('checks occupancy for the action space corresponding to a revealed round slot', () => {
    const state = stateFor(6, ['round-3'])

    expect(isRoundSpaceOccupied(state, 3)).toBe(true)
    expect(isRoundSpaceOccupied(state, 6)).toBe(false)

    state.actionSpaces.find((candidate) => candidate.id === 'round-6')!.takenBy.push({
      playerId: 'p1',
      workerId: '2',
    })
    expect(isRoundSpaceOccupied(state, 6)).toBe(true)
  })
})

describe('revised board columns and adjacency', () => {
  it('lays out the five central columns in board order for two players', () => {
    const state = stateFor(14, [], 2)
    expect(getBoardColumns(state)).toEqual([
      ['farm-expansion', 'meeting-place', 'grain-seeds', 'farmland', 'lessons', 'day-laborer', 'round-12'],
      ['round-1', 'forest', 'clay-pit', 'reed-bank', 'fishing', 'round-13'],
      ['round-2', 'round-5', 'round-8', 'round-10'],
      ['round-3', 'round-6', 'round-9', 'round-11', 'round-14'],
      ['round-4', 'round-7'],
    ])
    expect(getAdjacentBoardActionSpaceIds(state, 'round-11')).toContain('round-14')
    expect(getAdjacentBoardActionSpaceIds(state, 'round-12')).toContain('day-laborer')
    expect(getAdjacentBoardActionSpaceIds(state, 'round-5').sort()).toEqual(
      ['forest', 'round-2', 'round-6', 'round-8'].sort(),
    )
  })

  it.each([
    { playerCount: 3, extension: ['grove', 'hollow'] },
    { playerCount: 4, extension: ['copse', 'lessons-4'] },
    { playerCount: 5, extension: ['riverbank-forest-56', 'grove-56'] },
    { playerCount: 6, extension: ['farm-supplies-6', 'riverbank-forest-56', 'grove-56'] },
  ])('groups action spaces by physical board with $playerCount players', ({ playerCount, extension }) => {
    const state = stateFor(5, [], playerCount)
    for (const id of ['forest', 'round-5']) expect(getBoardActionSpaceBoard(state, id)).toBe('main')
    for (const id of extension) expect(getBoardActionSpaceBoard(state, id)).toBe('extension')
    for (const id of ['round-6', 'unknown']) expect(getBoardActionSpaceBoard(state, id)).toBeNull()
  })

  it('hides unrevealed round spaces even when their action IDs exist in state', () => {
    const state = stateFor(9, [], 2)
    const visible = getBoardColumns(state).flat()
    for (let round = 10; round <= 14; round++) {
      const id = `round-${round}`
      expect(visible).not.toContain(id)
      expect(getBoardColumnSpaceIds(state, id)).toEqual([])
      expect(getAdjacentBoardActionSpaceIds(state, id)).toEqual([])
    }
  })

  it.each([
    { playerCount: 3, column: ['grove', 'resource-market', 'hollow', 'lessons-3'] },
    { playerCount: 4, column: ['copse', 'grove', 'resource-market-4', 'hollow-4', 'lessons-4', 'traveling-players'] },
  ])('lays out the $playerCount-player extension as one column', ({ playerCount, column }) => {
    const state = stateFor(14, [], playerCount)
    expect(getBoardColumns(state)).toHaveLength(6)
    expect(getBoardColumns(state)[0]).toEqual(column)
    expect(getBoardColumnSpaceIds(state, 'grove')).toEqual(column)
    for (const id of column) expect(getLeftBoardActionSpaceId(state, id)).toBeNull()
  })

  it('connects the four-player extension and the central board in both directions', () => {
    const state = stateFor(14, [], 4)
    expect(getAdjacentBoardActionSpaceIds(state, 'copse')).toContain('farm-expansion')
    expect(getAdjacentBoardActionSpaceIds(state, 'farm-expansion')).toContain('copse')
  })

  it('places the riverbank forest between the two Lessons on the five-player board', () => {
    const state = stateFor(14, [], 5)
    const columns = getBoardColumns(state)
    expect(columns).toHaveLength(7)
    expect(columns.slice(0, 2)).toEqual([
      ['lessons-56-2f', 'riverbank-forest-56', 'lessons-56-variable', 'animal-market-56', 'house-building-56'],
      ['copse-56', 'grove-56', 'modest-wish-children-56', 'resource-market-56', 'hollow-56', 'traveling-players-56'],
    ])
    expect(getAdjacentBoardActionSpaceIds(state, 'hollow-56').sort()).toEqual(
      ['resource-market-56', 'traveling-players-56', 'day-laborer'].sort(),
    )
  })

  it('connects the six-player rail to the shared extension', () => {
    const state = stateFor(14, [], 6)
    const columns = getBoardColumns(state)
    expect(columns).toHaveLength(8)
    expect(columns[0]).toEqual(['farm-supplies-6', 'resource-trade-6', 'corral-6', 'side-job-6', 'improvement-6'])
    expect(getAdjacentBoardActionSpaceIds(state, 'farm-supplies-6')).toContain('lessons-56-2f')
    expect(getAdjacentBoardActionSpaceIds(state, 'lessons-56-2f')).toContain('farm-supplies-6')
  })

  it.each([
    { round: 14, neighbors: ['reed-bank', 'round-13', 'day-laborer', 'round-10'] },
    { round: 9, neighbors: ['reed-bank', 'day-laborer'] },
  ])('finds the revealed neighbors of Fishing in round $round', ({ round, neighbors }) => {
    expect(getAdjacentBoardActionSpaceIds(stateFor(round, [], 2), 'fishing').sort()).toEqual(neighbors.sort())
  })

  it('excludes off-board spaces and round actions missing from the state', () => {
    const state = stateFor(14, [], 2)
    const cardSpace = createCardWorkerSpace('test-card')
    state.actionSpaces.push(cardSpace)
    state.actionSpaces = state.actionSpaces.filter(space => space.id !== 'round-13')
    const visible = getBoardColumns(state).flat()
    for (const id of [cardSpace.id, 'round-13']) {
      expect(visible).not.toContain(id)
      expect(getBoardColumnSpaceIds(state, id)).toEqual([])
      expect(getAdjacentBoardActionSpaceIds(state, id)).toEqual([])
    }
    expect(getAdjacentBoardActionSpaceIds(state, 'fishing')).not.toContain('round-13')
  })
})

describe('expansion boards between the extension and the main board', () => {
  const moor = { enableFarmersOfTheMoor: true, allowIncompleteFarmersOfTheMoorMinorDeal: true }
  const irrigation = { enableIrrigation: true }
  const firstMainColumn = ['farm-expansion', 'meeting-place', 'grain-seeds', 'farmland', 'lessons', 'day-laborer']
  const sorted = (ids: string[]) => [...ids].sort()
  const besides = (state: ReturnType<typeof stateFor>, id: string) => {
    const column = getBoardColumnSpaceIds(state, id)
    return getAdjacentBoardActionSpaceIds(state, id).filter(other => !column.includes(other)).sort()
  }

  it.each([
    { playerCount: 3, extension: ['grove', 'resource-market', 'hollow', 'lessons-3'] },
    { playerCount: 4, extension: ['copse', 'grove', 'resource-market-4', 'hollow-4', 'lessons-4', 'traveling-players'] },
    { playerCount: 5, extension: ['copse-56', 'grove-56', 'modest-wish-children-56', 'resource-market-56', 'hollow-56'] },
    { playerCount: 6, extension: ['copse-56', 'grove-56', 'modest-wish-children-56', 'resource-market-56', 'hollow-56'] },
  ])('puts the Infirmary beside every row of both boards with $playerCount players', ({ playerCount, extension }) => {
    const state = stateFor(14, [], playerCount, moor)
    expect(sorted(getAdjacentBoardActionSpaceIds(state, 'moor-infirmary'))).toEqual(sorted([...extension, ...firstMainColumn]))
    for (const id of extension) {
      expect(getAdjacentBoardActionSpaceIds(state, id)).toContain('moor-infirmary')
      expect(getAdjacentBoardActionSpaceIds(state, id).filter(other => firstMainColumn.includes(other))).toEqual([])
    }
    for (const id of firstMainColumn) expect(getLeftBoardActionSpaceId(state, id)).toBe('moor-infirmary')
    expect(getLeftBoardActionSpaceId(state, 'moor-infirmary')).toBeNull()
    expect(getBoardColumnSpaceIds(state, 'moor-infirmary')).toEqual(['moor-infirmary'])
    expect(getBoardActionSpaceBoard(state, 'moor-infirmary')).toBe('moor')
  })

  it('keeps the pair below the Infirmary together across the gap', () => {
    const state = stateFor(14, [], 5, moor)
    expect(getAdjacentBoardActionSpaceIds(state, 'traveling-players-56')).toContain('round-12')
    expect(getAdjacentBoardActionSpaceIds(state, 'moor-infirmary')).not.toContain('round-12')
  })

  it('places the short Infirmary above the Resource Market for two players', () => {
    const state = stateFor(14, [], 2, moor)
    expect(getBoardColumns(state)[0]).toEqual(['moor-infirmary', 'moor-resource-market-12'])
    expect(sorted(getAdjacentBoardActionSpaceIds(state, 'moor-infirmary'))).toEqual(['farm-expansion', 'moor-resource-market-12'])
    expect(sorted(getAdjacentBoardActionSpaceIds(state, 'moor-resource-market-12'))).toEqual(['grain-seeds', 'moor-infirmary'])
  })

  it.each([
    { playerCount: 2, rows: [[null, 'fruit-seeds', 'meeting-place'], [null, 'irrigation', 'farmland'],
      [null, 'fruit-utilization', 'day-laborer']], across: [] },
    { playerCount: 3, rows: [['grove', 'fruit-seeds', 'meeting-place'], ['hollow', 'irrigation', 'farmland'],
      [null, 'fruit-utilization', 'day-laborer']], across: [['lessons-3', 'lessons']] },
    { playerCount: 4, rows: [['grove', 'fruit-seeds', 'meeting-place'], ['hollow-4', 'irrigation', 'farmland'],
      ['traveling-players', 'fruit-utilization', 'day-laborer']],
    across: [['copse', 'farm-expansion'], ['resource-market-4', 'grain-seeds'], ['lessons-4', 'lessons']] },
    { playerCount: 5, rows: [['grove-56', 'fruit-seeds', 'meeting-place'], ['modest-wish-children-56', 'irrigation', 'farmland'],
      ['resource-market-56', 'trenching', 'lessons'], ['hollow-56', 'fruit-utilization', 'day-laborer']],
    across: [['copse-56', 'farm-expansion']] },
  ])('inserts each Irrigation space into one row with $playerCount players', ({ playerCount, rows, across }) => {
    const state = stateFor(14, [], playerCount, irrigation)
    expect(getBoardColumnSpaceIds(state, 'irrigation')).toEqual(rows.map(([, id]) => id))
    for (const [left, id, right] of rows) {
      expect(besides(state, id!)).toEqual(sorted([left, right].flatMap(other => other ?? [])))
      expect(getBoardActionSpaceBoard(state, id!)).toBe('irrigation')
      if (left) expect(getAdjacentBoardActionSpaceIds(state, left)).not.toContain(right)
    }
    for (const [left, right] of across) expect(getAdjacentBoardActionSpaceIds(state, left!)).toContain(right)
  })

  it('lets the Infirmary reach the main board where the Irrigation board leaves a gap', () => {
    const state = stateFor(14, [], 3, { ...moor, ...irrigation })
    expect(sorted(getAdjacentBoardActionSpaceIds(state, 'moor-infirmary'))).toEqual(sorted([
      'grove', 'resource-market', 'hollow', 'lessons-3', 'fruit-seeds', 'irrigation', 'fruit-utilization',
      'farm-expansion', 'grain-seeds', 'lessons',
    ]))
    expect(getLeftBoardActionSpaceId(state, 'farmland')).toBe('irrigation')
  })

  it('looks for intersections between neighbouring boards only', () => {
    const main = getBoardIntersections(stateFor(1, [], 2))
    expect(getBoardIntersections(stateFor(1, [], 4, moor))).toEqual(main)
    const found = getBoardIntersections(stateFor(1, [], 5, irrigation))
    expect(found).toEqual(expect.arrayContaining([
      ['modest-wish-children-56', 'irrigation', 'resource-market-56', 'trenching'],
      ['irrigation', 'farmland', 'trenching', 'lessons'], ...main,
    ]))
    expect(found.some(slots => slots.includes('grove-56') && slots.includes('meeting-place'))).toBe(false)
  })
})
