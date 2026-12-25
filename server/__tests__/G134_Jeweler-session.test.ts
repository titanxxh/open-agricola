import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { resolveNonSkipChoice, resolveSkipChoice } from './_helpers/trigger-select'
import { goodsOf } from './_helpers/single-card-session'

const id = 'G134_Jeweler'

it.each(['accept', 'decline', 'short', 'ordinary round'])('field exchange %s', mode => {
  const stone = mode === 'short' ? 1 : 4
  const session = mixedSession(mode === 'ordinary round' ? 3 : 4, (state, p) => {
    p.occupationPlayed = [id]
    p.resources.stone = stone
    for (const q of state.players) markAllWorkersUsed(state, q)
  })
  const r = autoAdvanceRoundEnd(session, { onChoice: () =>
    (mode === 'decline' ? resolveSkipChoice : resolveNonSkipChoice)(session, session.getState()) })
  const traded = Number(mode === 'accept')
  expect(goodsOf(r)).toMatchObject({ stone: stone - 2 * traded, food: mode === 'ordinary round' ? 10 : 6 + 3 * traded })
  expect(r.state.players[0]!.cardStates[id]?.counters?.bonusVp ?? 0).toBe(traded)
  expect(r.state.events.filter(e => e.type === 'resource.exchanged' && e.exchangeSource === id)).toHaveLength(traded)
})
