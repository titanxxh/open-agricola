import { afterEach, expect, it } from 'vitest'
import { familySize } from '../../shared/domain/player'
import { playOccupation, sessionOptions } from './_helpers/card-regression-session'
import { accept, cardSession, disposeCardSessions, ok } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

it.each([true, false])('G127 fourth category %s', four => {
  const id = 'G127_ZealousFarmer'
  const s = cardSession({ round: 5 }, player => {
    player.occupationHand = [id]
    Object.assign(player.resources, { grain: 8, vegetable: 4, sheep: 6, boar: four ? 5 : 4 })
    player.pastures = [
      {
        id: 'pasture-1',
        tiles: [
          { row: 0, col: 1 },
          { row: 0, col: 2 },
          { row: 0, col: 3 },
        ],
        animalCount: 6,
        animalType: 'sheep',
      },
      {
        id: 'pasture-2',
        tiles: [
          { row: 1, col: 1 },
          { row: 1, col: 2 },
          { row: 1, col: 3 },
        ],
        animalCount: four ? 5 : 4,
        animalType: 'boar',
      },
    ]
  })
  const r = ok(playOccupation(s, id))
  expect(sessionOptions(r).some(o => o.value === '__skip__')).toBe(four)
  if (four) expect(familySize(accept(s, r).state.players[0]!)).toBe(3)
})
