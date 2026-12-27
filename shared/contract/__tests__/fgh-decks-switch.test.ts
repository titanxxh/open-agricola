import { expect, it } from 'vitest'
import { FGH_DECKS_ENABLED } from '../fgh-decks'

it('keeps the F/G/H decks open in every release', () => {
  expect(FGH_DECKS_ENABLED).toBe(true)
})
