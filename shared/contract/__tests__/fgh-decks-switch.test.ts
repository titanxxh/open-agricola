import { expect, it } from 'vitest'
import { FGH_DECKS_ENABLED } from '../fgh-decks'

it('opens the F/G/H deck switch on prerelease', () => {
  expect(FGH_DECKS_ENABLED).toBe(true)
})
