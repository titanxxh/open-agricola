import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { bonusScore } from './_helpers/card-play-lifecycle'
import { ok } from './_helpers/single-card-session'

const id = 'F100_CloisterDweller'

it.each([false, true])('fills both field columns with a sown pasture %s', planted => {
  const session = mixedSession(7, (_, p) => {
    const love = 'B072_LoveforAgriculture'
    p.occupationPlayed = [id]
    p.minorPlayed = [love]
    p.roomTiles.push({ row: 0, col: 0 })
    p.rooms = 3
    p.fields = [1, 2].flatMap(col => [0, 1].map(row => ({ row, col, stacks: [] })))
    p.pastures = [
      [{ row: 2, col: 1 }, { row: 2, col: 2 }],
      [0, 1, 2].map(row => ({ row, col: 3 })),
      [{ row: 0, col: 4 }], [{ row: 1, col: 4 }, { row: 2, col: 4 }],
    ].map((tiles, i) => ({ id: String(i), tiles, animalType: null, animalCount: 0 }))
    if (planted) p.cardStates[love] = { extraData: { farmyardFields: [
      { row: 2, col: 1, stacks: [{ kind: 'grain', remaining: 1 }] },
    ] } }
  })
  expect(bonusScore(ok(session.takeAction(0, 'day-laborer')), id)).toBe(planted ? 4 : 2)
})
