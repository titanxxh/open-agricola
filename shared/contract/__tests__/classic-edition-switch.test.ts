import { expect, it } from 'vitest'
import { CLASSIC_EDITION_ENABLED } from '../card-edition'

it('opens the classic edition switch on prerelease', () => {
  expect(CLASSIC_EDITION_ENABLED).toBe(true)
})
