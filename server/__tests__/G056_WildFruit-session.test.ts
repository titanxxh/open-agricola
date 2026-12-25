import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor } from './_helpers/card-regression-session'
import { goodsOf, ok } from './_helpers/single-card-session'
import { loadTestCardImpls } from './_helpers/session-fixtures'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { markAllWorkersUsed } from '../../shared/domain/player'

const id = 'G056_WildFruit'

it('stocks three food', () => {
  const session = mixedSession(6, (_, p) => { p.minorHand = [id]; p.occupationPlayed = ['a', 'b'] })
  expect(playMinor(session, id).state.players[0]!.cardStates[id]?.counters?.food).toBe(3)
})

it.each([0, 2, 3])('pays for two grain and a vegetable together from %i food', food => {
  const session = mixedSession(6, (_, p) => {
    p.minorPlayed = [id, 'extra']
    p.cardStates[id] = { counters: { food } }
  })
  loadTestCardImpls(session, { extra: { listeners: [{
    id: 'extra', cardIds: ['extra'], actionSpaces: ['day-laborer'], phases: ['after'],
    handler: () => ({ flow: { type: 'leaf', actionId: 'gain', sourceCard: 'extra', params: { grain: 2, vegetable: 1 } } }),
  }] } })
  const r = ok(session.takeAction(0, 'day-laborer'))
  expect(goodsOf(r)).toMatchObject({ grain: 2, vegetable: 1, food: 12 + food })
  expect(r.state.players[0]!.cardStates[id]?.counters?.food).toBe(0)
})

it('never pays during the harvest', () => {
  const session = mixedSession(7, (s, p) => {
    p.minorPlayed = [id]
    p.cardStates[id] = { counters: { food: 3 } }
    p.fields = [{ row: 0, col: 0, stacks: [{ kind: 'grain', remaining: 2 }] }]
    for (const actor of s.players) markAllWorkersUsed(s, actor)
  })
  const r = autoAdvanceRoundEnd(session)
  expect(goodsOf(r).grain).toBe(1)
  expect(r.state.players[0]!.cardStates[id]?.counters?.food).toBe(3)
})
