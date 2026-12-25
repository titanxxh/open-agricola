import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { loadTestCardImpls } from './_helpers/session-fixtures'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { createPartialTakeFromSpaceLeaf } from '../../shared/cards/helpers/partial-take'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'G154_SealTrainer'

it.each(['fish', 'empty', 'score', 'withdraw'])('seal %s', mode => {
  const session = mixedSession(8, (s, p) => {
    p.occupationPlayed = [id, 'redirect']
    p.cardStates[id] = { counters: { food: mode === 'empty' ? 0 : 2 } }
    s.actionSpaces.find(a => a.id === 'fishing')!.resources.food = 4
    s.actionSpaces.find(a => a.id === 'traveling-players')!.resources.food = 1
  }, 4)
  loadTestCardImpls(session, { redirect: { listeners: [{
    id: 'redirect', cardIds: ['redirect'], actionSpaces: ['fishing'], phases: ['before'],
    handler: ctx => ({ sourceCard: 'redirect', flow: { ...createPartialTakeFromSpaceLeaf({
      sourceCard: 'redirect', targetSpaceId: 'fishing', resource: 'food', amount: 1,
    }), targetPlayerId: ctx.state.players[1]!.id } }),
  }] } })
  let r = session.takeAction(0, mode === 'fish' ? 'fishing' : mode === 'withdraw' ? 'farmland' : 'traveling-players')
  if (mode === 'withdraw') r = session.takeAnytimeAction(0, id + '-withdraw')
  else if (mode !== 'empty') r = resolveNonSkipChoice(session, r)
  ok(r)
  const p = r.state.players[0]!
  expect(p.resources.food).toBe(mode === 'fish' ? 10 : 11)
  expect(p.cardStates[id]?.counters?.food).toBe(mode === 'fish' ? 5 : mode === 'empty' ? 0 : 1)
  expect(p.cardStates[id]?.counters?.bonusVp ?? 0).toBe(mode === 'score' ? 2 : 0)
  if (mode === 'fish') expect(goodsOf(r, 1).food).toBe(11)
})
