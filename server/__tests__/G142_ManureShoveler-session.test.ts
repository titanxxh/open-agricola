import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'G142_ManureShoveler'

it.each([[2, 0], [2, 1], [4, 1], [6, 1], [1, 0]])('sow with %i animals and restricted field %i', (animals, restricted) => {
  const session = mixedSession(6, (_, p) => {
    p.occupationPlayed = [id]
    p.resources.sheep = animals
    if (restricted) p.minorPlayed = ['E069_MelonPatch']
    else p.fields = [{ row: 0, col: 2, stacks: [] }]
  })
  const r = session.takeAction(0, 'grain-utilization')
  const legal = animals >= 4 || (animals === 2 && !restricted)
  expect(r.ok, r.error).toBe(legal)
  if (!legal) {
    expect(goodsOf(r)).toMatchObject({ grain: 0, vegetable: 0 })
    return
  }
  expect(goodsOf(r)).toMatchObject({ grain: Number(animals !== 4), vegetable: Number(animals >= 4) })
  const result = session.commitSelectionChoice(0, {
    crops: [restricted ? { row: -1, col: 5069, crop: 'vegetable' } : { row: 0, col: 2, crop: 'grain' }],
  })
  ok(result)
  expect(goodsOf(result)).toMatchObject({ grain: Number(animals === 6), vegetable: 0 })
})
