import { describe, expect, it } from 'vitest'
import { createCardWorkerSpace } from '../../../domain/card-worker-space'
import { createInitialState } from '../../../session/state-bootstrap'
import {
  getAdjacentBoardActionSpaceIds,
  getBoardActionSpaceBoard,
  getBoardColumns,
  getBoardColumnSpaceIds,
  getLeftBoardActionSpaceId,
  getLeftRoundActionSpaceId,
  getRoundActionSlot,
  getRoundSpaceActionId,
  isRoundSpaceOccupied,
} from '../round-action-topology'

const stateFor = (round: number, occupiedIds: string[] = [], playerCount = 5) => {
  const state = createInitialState(1, { playerCount })
  state.round = round
  // Name the shuffled cards by slot so geometry assertions can be read against the board.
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
