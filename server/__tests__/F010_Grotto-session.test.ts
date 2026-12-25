import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { playMinor } from './_helpers/card-regression-session'
import { resolveNonSkipChoice, resolveTriggerIfPresent } from './_helpers/trigger-select'
import { loadTestCardImpls } from './_helpers/session-fixtures'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'F010_Grotto'

it('stocks both materials on purchase', () => {
  const session = mixedSession(3, (_, p) => {
    p.minorHand = [id]
    p.occupationPlayed = ['A098_StableArchitect', 'A100_Curator']
  })
  expect(playMinor(session, id).state.players[0]!.cardStates[id]?.counters).toMatchObject({ clay: 3, stone: 2 })
})

it.each([1, 2, 0])('buy from %i remaining stone and grow in same window', stone => {
  const session = mixedSession(3, (state, p) => {
    p.minorPlayed = [id]
    p.occupationPlayed = ['fixture-growth']
    p.resources.clay = 1
    p.cardStates[id] = { counters: { clay: 0, stone } }
    for (const q of state.players) markAllWorkersUsed(state, q)
  })
  loadTestCardImpls(session, {
    'fixture-growth': { effect: {
      id: 'fixture-growth',
      onReturnHome: () => ({ type: 'leaf', actionId: 'family-growth', sourceCard: 'fixture-growth', optional: true }),
    } },
  })
  let r = session.performRoundEnd()
  if (stone) {
    r = resolveTriggerIfPresent(session, r, id)
    if (r.interaction.stateId === 'wait' && r.interaction.request.kind === 'choice' && r.interaction.sourceCard === id) r = resolveNonSkipChoice(session, r)
  }
  expect(goodsOf(r).stone).toBe(Number(stone > 0))
  if (stone < 2) {
    expect(r.state.roundPhase, JSON.stringify(r.interaction).slice(0, 260)).toBe('returning-home')
    r = resolveTriggerIfPresent(session, r, 'fixture-growth')
    if (r.interaction.stateId === 'wait' && r.interaction.request.kind === 'choice' && r.interaction.sourceCard === 'fixture-growth') r = resolveNonSkipChoice(session, r)
    ok(r)
  }
  expect(r.state.players[0]!.workers.filter(w => w.isActive)).toHaveLength(stone < 2 ? 3 : 2)
})

it('cannot buy for one food', () => {
  const session = mixedSession(2, (state, p) => {
    p.minorPlayed = [id]
    p.resources.food = 1
    p.cardStates[id] = { counters: { clay: 1, stone: 2 } }
    for (const q of state.players) markAllWorkersUsed(state, q)
  })
  expect(autoAdvanceRoundEnd(session).state.players[0]!.cardStates[id]?.counters).toMatchObject({ clay: 1, stone: 2 })
})
