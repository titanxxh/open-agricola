import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { deriveVirtualTileCol } from '../../shared/cards/helpers/card-field'
import { ok } from './_helpers/single-card-session'

const id = 'H115_Fieldsman'

it.each([[0, 2], [1, 1], [2, 0]])('one dual plus %i fields adds %i to each slot', (extra, delta) => {
  const dual = 'G071_DualField'
  const session = mixedSession(6, (_, p) => {
    p.occupationPlayed = [id]
    p.minorPlayed = [dual]
    p.fields = Array.from({ length: extra }, (_, col) => ({ row: 0, col, stacks: [] }))
    Object.assign(p.resources, { grain: extra + 1, vegetable: 1 })
  })
  ok(session.takeAction(0, 'grain-utilization'))
  const r = ok(session.commitSelectionChoice(0, { crops: [
    { row: -1, col: deriveVirtualTileCol(dual, 0), crop: 'grain' },
    { row: -1, col: deriveVirtualTileCol(dual, 1), crop: 'vegetable' },
    ...Array.from({ length: extra }, (_, col) => ({ row: 0, col, crop: 'grain' as const })),
  ] }))
  const p = r.state.players[0]!
  expect(p.cardStates[dual]!.extraData!.cardFieldStacks).toMatchObject([
    { crop: 'grain', remaining: 3 + delta }, { crop: 'vegetable', remaining: 2 + delta },
  ])
  for (const field of p.fields) expect(field.stacks[0]!.remaining).toBe(3 + delta)
})
