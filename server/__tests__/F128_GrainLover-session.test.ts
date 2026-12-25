import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playOccupation, bonusScore } from './_helpers/card-play-lifecycle'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { ok } from './_helpers/single-card-session'

const id = 'F128_GrainLover'

const start = (round: number, grain: number) => mixedSession(round, (_, p) => {
  p.occupationHand = [id]
  p.resources.grain = grain
  p.fields = [{ row: 0, col: 1, stacks: [] }]
}, 3)

it.each([[1, true], [1, false], [0, false]])('in round 7 with %i grain plows, then sows: %s', (grain, sow) => {
  const session = start(7, grain)
  ok(resolveNonSkipChoice(session, ok(playOccupation(session, id))))
  let r = ok(session.commitSelectionChoice(0, { tile: { row: 0, col: 2 } }))
  if (grain) r = ok(sow ? resolveNonSkipChoice(session, r) : session.resolveChoice(0, '__skip__'))
  const p = r.state.players[0]!
  expect(p.fields).toHaveLength(2)
  expect(p.fields[0]!.stacks).toEqual([])
  expect(p.fields[1]!.stacks).toMatchObject(sow ? [{ kind: 'grain', remaining: 3 }] : [])
  expect(p.resources.grain).toBe(sow ? 0 : grain)
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
})

it.each([6, 8])('does nothing in round %i', round => {
  const r = ok(playOccupation(start(round, 1), id))
  expect(r.state.players[0]!.fields).toHaveLength(1)
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
})

it('includes buried grain and shares ties across players', () => {
  const session = mixedSession(8, (s, p, q) => {
    p.occupationPlayed = [id]
    p.resources.grain = 2
    q.fields = [{ row: 0, col: 0, stacks: [{ kind: 'grain', remaining: 3 }, { kind: 'vegetable', remaining: 2 }] }]
    s.players[2]!.resources.grain = 3
  }, 3)
  const r = ok(session.takeAction(0, 'day-laborer'))
  expect([0, 1, 2].map(i => bonusScore(r, id, i))).toEqual([0, 2, 2])
})
