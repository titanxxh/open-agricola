import { installOfficialCardRegistry } from './card-environment'

installOfficialCardRegistry()

import { describe, expect, it } from 'vitest'
import { computeZigzagCandidates } from '../D/D001_ZigzagHarrow'
import { getRegisteredMinorImprovement } from '../registry-display'
import { requireActiveCardRegistry } from '../active-registry'
import '../D/D001_ZigzagHarrow'
import type { Field, PlayerState } from '../../contract/types'

const CARD_ID = 'D001_ZigzagHarrow'

const makeField = (row: number, col: number): Field => ({ row, col, stacks: [] })

const makePlayer = (fieldPositions: Array<[number, number]>): PlayerState =>
  ({
    id: 'p1',
    fields: fieldPositions.map(([r, c]) => makeField(r, c)),
  }) as unknown as PlayerState

const sortKey = (positions: { row: number; col: number }[]) =>
  positions.map((p) => `${p.row}-${p.col}`).sort()

describe('D001_ZigzagHarrow.computeZigzagCandidates (reference geometry port)', () => {
  it('returns empty when player has no fields', () => {
    expect(computeZigzagCandidates(makePlayer([]))).toEqual([])
  })

  it('returns empty with a single field (no L corner possible)', () => {
    expect(computeZigzagCandidates(makePlayer([[1, 2]]))).toEqual([])
  })

  it('returns empty for two horizontally-adjacent fields (no second neighbor)', () => {
    expect(computeZigzagCandidates(makePlayer([[0, 0], [0, 1]]))).toEqual([])
  })

  it('returns empty for two vertically-adjacent fields', () => {
    expect(computeZigzagCandidates(makePlayer([[0, 0], [1, 0]]))).toEqual([])
  })

  it('returns empty for three fields in a straight horizontal line', () => {
    expect(computeZigzagCandidates(makePlayer([[0, 0], [0, 1], [0, 2]]))).toEqual([])
  })

  it('produces candidates for an L of 3 fields at (0,0)(0,1)(1,1)', () => {
    const candidates = computeZigzagCandidates(makePlayer([[0, 0], [0, 1], [1, 1]]))
    expect(sortKey(candidates)).toEqual(['-1-0', '1-2'])
  })

  it('produces candidates for an L of 3 fields at (0,0)(1,0)(1,1)', () => {
    const candidates = computeZigzagCandidates(makePlayer([[0, 0], [1, 0], [1, 1]]))
    expect(sortKey(candidates)).toEqual(['0--1', '2-1'])
  })

  it('produces 4 deduped candidates for a 2x2 square of fields', () => {
    const candidates = computeZigzagCandidates(
      makePlayer([[0, 0], [0, 1], [1, 0], [1, 1]]),
    )
    const keys = new Set(sortKey(candidates))
    expect(keys.has('0-2')).toBe(true)
    expect(keys.has('2-0')).toBe(true)
    expect(keys.has('1-2')).toBe(true)
    expect(keys.has('2-1')).toBe(true)
  })

  it('treats OOB neighbors as non-field (no L from edge)', () => {
    const candidates = computeZigzagCandidates(makePlayer([[0, 0], [0, 1], [1, 0]]))
    expect(sortKey(candidates)).toEqual(['-1-1', '1--1'])
  })
})

describe('D001_ZigzagHarrow.prerequisiteCheck (registered handler)', () => {
  it('is wired to zigzag candidate geometry, not a fields-count fallback', () => {
    const card = getRegisteredMinorImprovement(CARD_ID)!
    expect(card).toBeDefined()
    const check = requireActiveCardRegistry('D1 test').getPrerequisiteCheck(CARD_ID)!
    expect(check).toBeDefined()
    expect(check(makePlayer([[0, 0], [0, 1]]))).toBe(false)
    expect(check(makePlayer([[0, 0], [0, 1], [1, 1]]))).toBe(true)
  })
})
