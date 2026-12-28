import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor } from './_helpers/card-regression-session'
import { queueFutureMeeples, resolveFutureMeepleRequests } from '../../shared/actions/effects/internal/future-meeples'
import { withActiveRegistry } from '../../shared/cards/active-registry'
import { createOfficialCardRegistry } from '../../shared/cards/__tests__/card-environment'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'G015_UndergroundShed'
const registry = createOfficialCardRegistry()

it.each([0, 1, 2])('returns one well with %i pledges', n => {
  const session = mixedSession(6, (s, p) => {
    p.improvements = ['Major_Well', 'Major_Well2']
    p.minorHand = [id]
    p.resources.wood = 1
    p.improvements.forEach((cardId, i) => {
      if (i < n) p.cardStates[cardId] = { pledge: { sourceCardId: 'fixture' } }
      queueFutureMeeples(s, { cardId, playerId: p.id, startRound: 7, count: 3, resources: { food: 1 } })
      withActiveRegistry(registry, () => resolveFutureMeepleRequests(s))
    })
  })
  let r = playMinor(session, id)
  if (n === 2) {
    expect(r.state.players[0]!.minorHand).toContain(id)
    expect(r.state.futureMeeples).toHaveLength(6)
    return
  }
  if (!n) r = resolveNonSkipChoice(session, r)
  ok(r)
  const kept = n === 0 ? 'Major_Well2' : 'Major_Well'
  expect(r.state.players[0]!.improvements).toEqual([kept])
  expect(r.state.futureMeeples.map(m => m.cardId)).toEqual([kept, kept, kept])
  r = resolveNonSkipChoice(session, r)
  ok(r)
  const done = session.commitSelectionChoice(0, { stables: [1, 2, 3, 4].map(col => ({ row: 0, col })) })
  ok(done)
  expect(done.state.players[0]!.stableTiles).toHaveLength(4)
  expect(goodsOf(done).wood).toBe(0)
})
