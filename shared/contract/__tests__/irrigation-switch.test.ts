import { expect, it } from 'vitest'
import { IRRIGATION_ENABLED } from '../irrigation'

it('opens the Irrigation switch on prerelease', () => {
  expect(IRRIGATION_ENABLED).toBe(true)
})
