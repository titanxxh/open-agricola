import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { getStoredResource, setStoredResource } from '../../shared/cards/helpers/card-storage'
import { sessionOptions } from './_helpers/card-regression-session'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'G097_Historian'

it('can store four distinct materials only once', () => {
  const session = mixedSession(6, (_, p) => {
    p.occupationHand = [id]
    Object.assign(p.resources, { wood: 2, stone: 1, clay: 1, reed: 1 })
  })
  const r = playOccupation(session, id)
  const opts = sessionOptions(r).filter(o => o.value !== '__skip__')
  expect(opts).toHaveLength(15)
  const bought = session.resolveChoice(0, opts[14]!.value)
  ok(bought)
  expect(bought.state.players[0]!.cardStates[id]?.counters).toMatchObject({ wood: 1, stone: 1, clay: 1, reed: 1 })
  expect(goodsOf(bought)).toMatchObject({ wood: 1, stone: 0, clay: 0, reed: 0 })
})

it.each(['invalid', 'empty card', 'legal'])('harvest with %s', mode => {
  const session = mixedSession(4, (s, p) => {
    p.occupationPlayed = [id]
    p.occupationHand = [mode === 'invalid' ? 'C127_Lover' : 'A116_WoodCutter']
    if (mode === 'invalid') for (const w of p.workers) w.isActive = true
    if (mode !== 'empty card') setStoredResource(p, id, 'reed', 1)
    for (const q of s.players) markAllWorkersUsed(s, q)
  })
  const r = autoAdvanceRoundEnd(session, { onChoice: () => resolveNonSkipChoice(session, session.getState()) })
  const p = r.state.players[0]!
  expect(getStoredResource(p, id, 'reed')).toBe(Number(mode === 'invalid'))
  expect(p.occupationPlayed).toHaveLength(mode === 'legal' ? 2 : 1)
  if (mode === 'legal') expect(p.resources.food).toBe(6)
})
