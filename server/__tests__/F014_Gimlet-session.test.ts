import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { loadTestCardImpls } from './_helpers/session-fixtures'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'F014_Gimlet'

it.each(['wood', 'clay', 'stone'] as const)('discounts both %s rooms', material => {
  const session = mixedSession(6, (_, p) => {
    p.minorPlayed = [id]
    p.houseType = material
    p.resources[material] = 8
    p.resources.reed = 4
  })
  let r = ok(session.takeAction(0, 'farm-expansion'))
  const build = r.interaction.request.options?.find(o => o.labelKey === 'actions.construct.name')
  if (build) ok(session.resolveChoice(0, build.value))
  r = ok(session.commitSelectionChoice(0, { rooms: [{ row: 1, col: 1 }, { row: 2, col: 1 }] }))
  expect(r.state.players[0]!.rooms).toBe(4)
  expect(goodsOf(r)[material]).toBe(0)
})

it.each([1, 2, 3])('discounts up to two in the first batch of %i and none in the second', count => {
  const session = mixedSession(6, (_, p) => {
    p.minorPlayed = [id, 'extra']
    p.resources.wood = 8
  })
  loadTestCardImpls(session, { extra: { listeners: [{
    id: 'extra', cardIds: ['extra'], actions: ['stables'], phases: ['after'],
    handler: ctx => ctx.sourceCard === 'extra' ? undefined : {
      sourceCard: 'extra', flow: { type: 'leaf', actionId: 'stables', sourceCard: 'extra' },
    },
  }] } })
  ok(session.takeAction(0, 'farm-expansion'))
  const first = ok(session.commitSelectionChoice(0, { stables: Array.from({ length: count }, (_, col) => ({ row: 0, col })) }))
  const left = 8 - 2 * count + Math.min(count, 2)
  expect(goodsOf(first).wood).toBe(left)
  const second = ok(session.commitSelectionChoice(0, { stables: [{ row: 1, col: 1 }] }))
  expect(goodsOf(second).wood).toBe(left - 2)
})
