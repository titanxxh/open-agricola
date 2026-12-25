import { flOptions } from './_helpers/classic-fl'
import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor } from './_helpers/card-regression-session'
import { createPartialTakeFromSpaceLeaf } from '../../shared/cards/helpers/partial-take'
import { loadTestCardImpls } from './_helpers/session-fixtures'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { goodsOf } from './_helpers/single-card-session'

const id = 'G040_HeavyCart'

it.each(['twice', 'both', 'gift'])('card acquisition %s', mode => {
  const sourceCard = 'H004_BuildingMaterial'
  const session = mixedSession(8, (s, p) => {
    p.minorPlayed = [id]
    p.minorHand = [sourceCard]
    Object.assign(s.actionSpaces.find(a => a.id === 'forest')!.resources, { wood: 4, clay: 1 })
  })
  const take = createPartialTakeFromSpaceLeaf({ sourceCard, targetSpaceId: 'forest', resources: mode === 'both' ? { wood: 2, clay: 1 } : { wood: 1 } })
  loadTestCardImpls(session, { [sourceCard]: { effect: { id: sourceCard, onBuy: () => mode === 'gift'
    ? { type: 'leaf', actionId: 'gain', sourceCard, params: { wood: 1 } }
    : { type: 'seq', children: mode === 'both' ? [take] : [take, take] } } } })
  let r = playMinor(session, sourceCard)
  if (mode === 'both') {
    expect(flOptions(r)).toHaveLength(2)
    r = resolveNonSkipChoice(session, r)
  }
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  const resources = goodsOf(r)
  expect(resources.wood + resources.clay).toBe(mode === 'gift' ? 1 : 4)
})
