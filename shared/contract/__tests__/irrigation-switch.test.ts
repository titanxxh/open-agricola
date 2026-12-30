import { expect, it } from 'vitest'
import { IRRIGATION_ENABLED } from '../irrigation'

it('keeps new Irrigation games off until the expansion is complete', () => {
  expect(IRRIGATION_ENABLED).toBe(false)
})
