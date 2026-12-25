import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { resolveNonSkipChoice, resolveSkipChoice } from './_helpers/trigger-select'
import { playOccupation } from './_helpers/card-regression-session'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'F086_TurkeyBreeder'

it.each(['none', 'only stable', 'build', 'skip'])('admission %s', mode => {
  const session = mixedSession(6, (_, p) => {
    p.occupationHand = [id]
    if (mode === 'none') p.stableTiles = [1, 2, 3, 4].map(col => ({ row: 0, col }))
    if (mode === 'only stable') p.supplyTokensConsumed = { fence: 15 }
  })
  let r = playOccupation(session, id)
  if (mode === 'none') { expect(r.state.players[0]!.occupationHand).toContain(id); return }
  if (mode === 'build') {
    r = resolveNonSkipChoice(session, r)
    ok(r)
    r = session.commitSelectionChoice(0, { edges: ['H-0-1', 'H-1-1', 'V-0-1', 'V-0-2'], palisadeEdges: [] })
  }
  if (mode === 'skip') r = resolveSkipChoice(session, r)
  expect(r.interaction).toMatchObject({ request: { kind: 'farm-select', farm: { farmType: 'stable' } } })
  r = session.commitSelectionChoice(0, { stables: [{ row: 0, col: 1 }] })
  expect(r.state.players[0]!.stableTiles).toHaveLength(1)
  expect(r.state.players[0]!.fenceSegments).toHaveLength(mode === 'build' ? 4 : 0)
})

it.each([0, 2, 5])('settles debt with %i wood', wood => {
  const session = mixedSession(14, (s, p) => {
    p.occupationPlayed = [id]
    p.resources.wood = wood
    for (const q of s.players) markAllWorkersUsed(s, q)
  })
  const r = autoAdvanceRoundEnd(session)
  expect(goodsOf(r)).toMatchObject({ wood: Math.max(0, wood - 4), begging: Math.max(0, 4 - wood) })
})
