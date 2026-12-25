import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { loadTestCardImpls } from './_helpers/session-fixtures'
import { flOptions } from './_helpers/classic-fl'
import { payLeaf } from '../../shared/cards/helpers/pay-gain-node'
import { goodsOf } from './_helpers/single-card-session'

const id = 'F160_PearPeeler'

it.each([0, 1, 3])('spend %i wood after removing all collected wood', wood => {
  const session = mixedSession(6, (s, p) => {
    p.occupationPlayed = [id, 'redirect']
    p.resources.wood = wood
    s.actionSpaces.find(a => a.id === 'forest')!.resources.wood = 2
  })
  loadTestCardImpls(session, { redirect: { listeners: [{
    id: 'redirect', cardIds: ['redirect'], actions: ['collect'], phases: ['immediatelyAfter'],
    handler: () => ({ sourceCard: 'redirect', flow: payLeaf({ cardId: 'redirect', cost: { wood: 2 } }) }),
  }] } })
  let r = session.takeAction(0, 'forest')
  if (wood) r = session.resolveChoice(0, flOptions(r).filter(o => o.value !== '__skip__').at(-1)!.value)
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  expect(goodsOf(r)).toMatchObject({ wood: 0, grain: Number(wood > 0), vegetable: Number(wood === 3) })
  expect(r.state.actionSpaces.find(a => a.id === 'forest')!.resources.wood).toBe(wood)
})
