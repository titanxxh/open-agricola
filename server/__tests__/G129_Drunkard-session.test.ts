import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { goodsOf } from './_helpers/single-card-session'

const id = 'G129_Drunkard'

it('prepays next use', () => {
  const session = mixedSession(2, (s, p) => {
    p.occupationPlayed = [id]
    for (const q of s.players) markAllWorkersUsed(s, q)
  })
  const p = autoAdvanceRoundEnd(session, { onChoice: () => resolveNonSkipChoice(session, session.getState()) }).state.players[0]!
  expect(p.cardStates[id]?.extraData?.paid).toBe(3)
  expect(p.resources.food).toBe(9)
})

it.each(['placed', 'linked', 'recalled', 'full', 'unpaid'])('work end %s', mode => {
  const session = mixedSession(2, (s, p, q) => {
    p.occupationPlayed = [id]
    p.cardStates[id] = { extraData: { paid: mode === 'unpaid' ? 1 : 2 } }
    const ref = { playerId: p.id, workerId: '1' }
    if (mode !== 'recalled') s.actionSpaces.find(a => a.id === 'grain-seeds')!.takenBy = [ref]
    if (mode === 'linked') s.actionSpaces.find(a => a.id === 'forest')!.takenBy = [ref]
    if (mode === 'full') for (const space of s.actionSpaces) if (!space.takenBy.length) space.takenBy = [{ playerId: q.id, workerId: '1' }]
    for (const other of s.players) markAllWorkersUsed(s, other)
  })
  let jumps = 0
  const r = autoAdvanceRoundEnd(session, { onChoice: i => {
    const target = i.request.options?.find(o => o.labelKey === 'actions.day-laborer.name')
    if (target) jumps++
    return session.resolveChoice(0, target?.value ?? '__skip__')
  } })
  const uses = Number(mode === 'placed' || mode === 'linked')
  expect(jumps).toBe(uses)
  expect(goodsOf(r).food).toBe(10 + 2 * uses)
})
