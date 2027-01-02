import { describe, expect, it } from 'vitest'

import { riverEdgeIds } from '../../../../shared/domain/canals'
import { canalJoints } from '../canal-joints'

const NORTH = 1
const EAST = 2
const SOUTH = 4
const WEST = 8

describe('canal joints', () => {
  const at = (post: string, canals: string[], river: readonly string[] = riverEdgeIds) => canalJoints(canals, river).get(post)

  it.each([
    ['a dead end', ['H-1-2'], EAST],
    ['a straight canal', ['H-1-1', 'H-1-2'], EAST | WEST],
    ['a corner', ['H-1-1', 'V-1-2'], SOUTH | WEST],
    ['a branch', ['H-1-1', 'H-1-2', 'V-0-2'], NORTH | EAST | WEST],
    ['a crossing', ['H-1-1', 'H-1-2', 'V-0-2', 'V-1-2'], NORTH | EAST | SOUTH | WEST],
  ])('opens the sides of %s', (_, canals, open) => {
    expect(at('1:2', canals)).toEqual([{ open }])
  })

  it('leads a canal into the river from either bank', () => {
    const mouth = EAST | WEST
    expect(at('1:5', ['H-1-4'])).toEqual([{ open: mouth, bank: 'left' }])
    expect(at('1:5', ['H-1-5'])).toEqual([{ open: mouth, bank: 'right' }])
    expect(at('1:5', ['H-1-4', 'H-1-5'])).toEqual([{ open: mouth, bank: 'left' }, { open: mouth, bank: 'right' }])
  })

  it('draws nothing where no canal ends', () => {
    expect(at('1:5', [])).toBeUndefined()
    expect(at('2:2', ['H-1-1'])).toBeUndefined()
    expect(canalJoints([], riverEdgeIds).size).toBe(0)
  })
})
