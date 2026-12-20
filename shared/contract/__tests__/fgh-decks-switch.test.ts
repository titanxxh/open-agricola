import { expect, it } from 'vitest'
import { FGH_DECKS_ENABLED } from '../fgh-decks'

it('keeps the F/G/H deck switch off on main', () => {
  expect(FGH_DECKS_ENABLED).toBe(false)
})
