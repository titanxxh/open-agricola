import { playMinor } from './_helpers/card-regression-session'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { createPartialTakeFromSpaceLeaf } from '../../shared/cards/helpers/partial-take'
import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { flOptions } from './_helpers/classic-fl'
import { loadTestCardImpls } from './_helpers/session-fixtures'
import { goodsOf } from './_helpers/single-card-session'

const id = 'H103_Pieceworker'

it.each([0, 1, 4])('mixed riverbank with %i food', food => {
  const session = mixedSession(7, (s, p) => {
    p.occupationPlayed = [id, 'fixture']
    p.resources.food = food
    Object.assign(s.actionSpaces.find(a => a.id === 'riverbank-forest-56')!.resources, { wood: 2, reed: 1, vegetable: 1 })
  }, 5)
  loadTestCardImpls(session, { fixture: { listeners: [{
    id: 'gift', cardIds: ['fixture'], actionSpaces: ['riverbank-forest-56'], phases: ['before'],
    handler: () => ({ sourceCard: 'fixture', flow: { type: 'leaf', actionId: 'gain', sourceCard: 'fixture', params: { clay: 1 } } }),
  }] } })
  let r = session.takeAction(0, 'riverbank-forest-56')
  if (food) {
    const opts = flOptions(r).filter(o => o.value !== '__skip__')
    expect(opts).toHaveLength(food === 1 ? 2 : 7)
    r = session.resolveChoice(0, (food === 1 ? opts[0] : opts.at(-1))!.value)
  }
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  expect(goodsOf(r)).toMatchObject({ food: 0, wood: 2 + Number(food > 0), clay: 1, reed: 2 + Number(food === 4), vegetable: 1 + Number(food === 4) })
})

it('buys once for a partial collection without using the forest', () => {
  const sourceCard = 'H004_BuildingMaterial'
  const session = mixedSession(6, (s, p) => {
    p.occupationPlayed = [id]
    p.minorHand = [sourceCard]
    s.actionSpaces.find(a => a.id === 'forest')!.resources.wood = 3
  })
  loadTestCardImpls(session, { [sourceCard]: { effect: { id: sourceCard, onBuy: () =>
    createPartialTakeFromSpaceLeaf({ sourceCard, targetSpaceId: 'forest', resource: 'wood' }) } } })
  const start = playMinor(session, sourceCard)
  expect(goodsOf(start).wood).toBe(1)
  const r = resolveNonSkipChoice(session, start)
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  expect(goodsOf(r)).toMatchObject({ wood: 2, food: 9 })
  expect(r.state.actionSpaces.find(a => a.id === 'forest')!.resources.wood).toBe(2)
})
