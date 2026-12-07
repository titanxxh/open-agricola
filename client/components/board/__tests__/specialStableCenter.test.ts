import { describe, expect, it } from 'vitest'

import {
  specialStableCenterPostKey,
  specialStableTopLeftFromCenterKey,
} from '../specialStableCenter'

describe('specialStableCenterPostKey', () => {
  it.each([
    [{ row: 0, col: 0 }, '2-2'],
    [{ row: 0, col: 1 }, '2-4'],
    [{ row: 1, col: 0 }, '4-2'],
    [{ row: 1, col: 2 }, '4-6'],
    [{ row: 2, col: 4 }, '6-10'],
  ] as const)('maps 2x2 top-left %j to center post %s', (topLeft, expected) => {
    expect(specialStableCenterPostKey(topLeft)).toBe(expected)
  })
})

describe('specialStableTopLeftFromCenterKey', () => {
  it.each([
    ['2-2', { row: 0, col: 0 }],
    ['2-4', { row: 0, col: 1 }],
    ['4-2', { row: 1, col: 0 }],
    ['4-6', { row: 1, col: 2 }],
    ['6-10', { row: 2, col: 4 }],
  ] as const)('maps center post %s back to top-left %j', (postKey, expected) => {
    expect(specialStableTopLeftFromCenterKey(postKey)).toEqual(expected)
  })

  it('round-trips every top-left through its center post', () => {
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 5; col++) {
        const topLeft = { row, col }
        expect(
          specialStableTopLeftFromCenterKey(specialStableCenterPostKey(topLeft)),
        ).toEqual(topLeft)
      }
    }
  })

  it('returns null for non-post (tile/fence) grid keys', () => {
    expect(specialStableTopLeftFromCenterKey('1-1')).toBeNull()
    expect(specialStableTopLeftFromCenterKey('2-3')).toBeNull()
    expect(specialStableTopLeftFromCenterKey('0-0')).toBeNull()
    expect(specialStableTopLeftFromCenterKey('not-a-key')).toBeNull()
  })
})
