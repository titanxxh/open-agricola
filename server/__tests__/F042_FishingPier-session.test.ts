import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { resolveNonSkipChoice, resolveSkipChoice } from './_helpers/trigger-select'
import { goodsOf, ok } from './_helpers/single-card-session'
import { isAccumulationSpace } from '../../shared/cards/helpers/action-space-categories'

const id = 'F042_FishingPier'

it.each(['accept', 'skip', 'wrong space'])('additional stone on a sheep market %s', mode => {
  const session = mixedSession(8, (s, p) => {
    p.minorPlayed = [id]
    for (const a of s.actionSpaces) if (isAccumulationSpace(a)) a.resources = {}
    s.actionSpaces.find(a => a.id === 'sheep-market')!.resources.stone = 2
    s.actionSpaces.find(a => a.id === 'fishing')!.resources = { food: 1, clay: 1 }
    s.actionSpaces.find(a => a.id === 'grain-seeds')!.resources.reed = 1
  })
  let r = ok(session.takeAction(0, mode === 'wrong space' ? 'day-laborer' : 'fishing'))
  if (mode !== 'wrong space') r = ok(mode === 'skip' ? resolveSkipChoice(session, r) : resolveNonSkipChoice(session, r))
  expect(goodsOf(r).stone).toBe(Number(mode === 'accept'))
  expect(r.state.actionSpaces.find(a => a.id === 'sheep-market')!.resources.stone).toBe(mode === 'accept' ? 1 : 2)
  expect(goodsOf(r).clay).toBe(Number(mode !== 'wrong space'))
})
