import { expect, it } from 'vitest'
import { CLASSIC_EDITION_ENABLED } from '../card-edition'

it('keeps the classic edition switch off on main', () => {
  expect(CLASSIC_EDITION_ENABLED).toBe(false)
})
