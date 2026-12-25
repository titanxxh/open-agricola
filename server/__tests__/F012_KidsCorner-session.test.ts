import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { canAccommodateAnimalTotals } from '../../shared/domain/animal-zones'

const id = 'F012_KidsCorner'

it.each([
  [[], { sheep: 1, boar: 1 }, false],
  [[id], { sheep: 1, boar: 1 }, true],
  [[id], { sheep: 2 }, true],
  [[id], { sheep: 1, boar: 1, cattle: 1 }, false],
  [[id, 'A086_AnimalTamer'], { sheep: 1, boar: 1, cattle: 1 }, true],
  [[id, 'A086_AnimalTamer'], { sheep: 2, boar: 1, cattle: 1 }, false],
  [[id, 'D012_MilkingPlace'], { sheep: 1 }, false],
] as const)('%j house %j: %s', (cards, animals, fits) => {
  const session = mixedSession(6, (_, p) => {
    p.minorPlayed = cards.filter(card => card !== 'A086_AnimalTamer')
    p.occupationPlayed = cards.filter(card => card === 'A086_AnimalTamer')
    p.pastures = []
    Object.assign(p.resources, { sheep: 0, boar: 0, cattle: 0 }, animals)
  })
  expect(session.withCtx(() => canAccommodateAnimalTotals(session.state, session.state.players[0]!, animals))).toBe(fits)
})
