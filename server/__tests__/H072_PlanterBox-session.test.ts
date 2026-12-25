import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { ok } from './_helpers/single-card-session'
import { resolveNonSkipChoice } from './_helpers/trigger-select'

const id = 'H072_PlanterBox'
type Crop = { row: number; col: number; crop: 'grain' | 'vegetable' }
const sow = (crops: Crop[], configure: (p: Parameters<Parameters<typeof mixedSession>[1]>[1]) => void) => {
  const session = mixedSession(6, (_, p) => {
    p.minorPlayed = [id]
    Object.assign(p.resources, { grain: 2, vegetable: 2 })
    configure(p)
  })
  const opened = ok(session.takeAction(0, 'grain-utilization'))
  if (opened.interaction.stateId === 'wait' && opened.interaction.request.kind === 'choice') ok(resolveNonSkipChoice(session, opened))
  return ok(session.commitSelectionChoice(0, { crops }))
}

it('adds two grain or one vegetable only next to the house', () => {
  const r = sow([
    { row: 0, col: 0, crop: 'grain' }, { row: 1, col: 1, crop: 'vegetable' }, { row: 0, col: 1, crop: 'grain' }, { row: 1, col: 2, crop: 'vegetable' },
  ], p => {
    p.fields = [[0, 0], [1, 1], [0, 1], [1, 2]].map(([row, col]) => ({ row: row!, col: col!, stacks: [] }))
  })
  const at = (row: number, col: number) => r.state.players[0]!.fields.find(f => f.row === row && f.col === col)!.stacks[0]!.remaining
  expect([at(0, 0), at(1, 1), at(0, 1), at(1, 2)]).toEqual([5, 3, 3, 2])
})

it.each([[[{ row: 0, col: 1 }, { row: 1, col: 1 }], 5], [[{ row: 0, col: 1 }, { row: 0, col: 2 }], 3]] as const)(
  'a sown pasture on %j holds %i grain', (tiles, amount) => {
    const r = sow([{ ...tiles[0], crop: 'grain' }], p => {
      p.minorPlayed.push('B072_LoveforAgriculture')
      p.pastures = [{ id: 'a', animalType: null, animalCount: 0, tiles: [...tiles] }]
    })
    expect(JSON.stringify(r.state.players[0]!.cardStates.B072_LoveforAgriculture)).toContain('"remaining":' + amount)
  })
