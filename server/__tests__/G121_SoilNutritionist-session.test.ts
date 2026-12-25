import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { goodsOf, ok } from './_helpers/single-card-session'
import { getLogicalFields } from '../../shared/cards/helpers/card-field'
import { offersCard } from './_helpers/single-card-session'
import { resolveNonSkipChoice } from './_helpers/trigger-select'

const id = 'G121_SoilNutritionist'

it('gives two clay for a plow action', () => {
  const session = mixedSession(6, (_, p) => { p.occupationPlayed = [id]; p.resources.clay = 0 })
  ok(session.takeAction(0, 'farmland'))
  expect(goodsOf(ok(session.commitSelectionChoice(0, { tile: { row: 0, col: 1 } }))).clay).toBe(2)
})

it.each([[3, true], [3, false], [2, false]])('%i clay with three fields, accept %s', (clay, accept) => {
  const session = mixedSession(6, (_, p) => {
    p.occupationPlayed = [id]
    p.fields = [1, 2, 3].map(col => ({ row: 0, col, stacks: col === 3 ? [{ kind: 'grain', remaining: 2 }] : [] }))
    Object.assign(p.resources, { clay, grain: 1, vegetable: 1 })
  })
  const opened = ok(session.takeAction(0, 'grain-utilization'))
  if (opened.interaction.stateId === 'wait' && opened.interaction.request.kind === 'choice') ok(resolveNonSkipChoice(session, opened))
  let r = ok(session.commitSelectionChoice(0, { crops: [{ row: 0, col: 1, crop: 'grain' }, { row: 0, col: 2, crop: 'vegetable' }] }))
  expect(offersCard(r, id)).toBe(clay === 3)
  if (clay === 3) r = ok(accept ? resolveNonSkipChoice(session, r) : session.resolveChoice(0, '__skip__'))
  expect(r.state.players[0]!.fields.map(f => f.stacks[0]!.remaining)).toEqual(accept ? [4, 3, 2] : [3, 2, 2])
  expect(goodsOf(r).clay).toBe(accept ? 0 : clay)
})

it('counts Dual Field once and adds to both crops', () => {
  const session = mixedSession(6, (_, p) => {
    p.occupationPlayed = [id]
    p.minorPlayed = ['G071_DualField']
    Object.assign(p.resources, { clay: 1, grain: 1, vegetable: 1 })
  })
  const slots = session.withCtx(() => getLogicalFields(session.state.players[0]!).flatMap(f => f.slots.map(s => s.tile)))
  const opened = ok(session.takeAction(0, 'grain-utilization'))
  if (opened.interaction.stateId === 'wait' && opened.interaction.request.kind === 'choice') ok(resolveNonSkipChoice(session, opened))
  let r = ok(session.commitSelectionChoice(0, { crops: [{ ...slots[0]!, crop: 'grain' }, { ...slots[1]!, crop: 'vegetable' }] }))
  r = ok(resolveNonSkipChoice(session, r))
  expect(goodsOf(r).clay).toBe(0)
  expect(session.withCtx(() => getLogicalFields(r.state.players[0]!).flatMap(f => f.stacks.map(s => [s.kind, s.remaining])))).toEqual([['grain', 4], ['vegetable', 3]])
})
