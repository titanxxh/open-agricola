import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { goodsOf } from './_helpers/single-card-session'

const id = 'H084_GrasshopperBundles'

it.each([0, 3, 4, 7, 8, -1])('counts %i grain below vegetables, or only regular breeding in a harvest', grain => {
  const session = mixedSession(grain < 0 ? 7 : 6, (s, p) => {
    p.minorPlayed = [id]
    p.resources.grain = 10
    if (grain > 0) p.fields = [{ row: 0, col: 0, stacks: [{ kind: 'grain', remaining: grain }, { kind: 'vegetable', remaining: 2 }] }]
    p.pastures = (['sheep', 'boar', 'cattle'] as const).map((animalType, i) => {
      p.resources[animalType] = 2
      return { id: animalType, animalType, animalCount: 2, tiles: [{ row: i, col: 3 }, { row: i, col: 4 }] }
    })
    for (const actor of s.players) markAllWorkersUsed(s, actor)
  })
  const r = autoAdvanceRoundEnd(session)
  expect(goodsOf(r)).toMatchObject({
    sheep: grain < 4 ? 3 : 2, boar: grain < 0 || (grain >= 4 && grain < 8) ? 3 : 2,
    cattle: grain < 0 || grain >= 8 ? 3 : 2,
  })
})
