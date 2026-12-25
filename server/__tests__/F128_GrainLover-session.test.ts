import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playOccupation, bonusScore } from './_helpers/card-play-lifecycle'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { ok } from './_helpers/single-card-session'

const id = 'F128_GrainLover'

it.each([[7, 1], [7, 0], [6, 1], [8, 1]])('plow and sow in round %i with %i grain', (round, grain) => {
  const session = mixedSession(round, (_, p) => {
    p.occupationHand = [id]
    p.resources.grain = grain
    p.fields = [{ row: 0, col: 1, stacks: [] }]
  }, 3)
  let r = ok(playOccupation(session, id))
  const use = round === 7 && grain > 0
  if (use) {
    ok(resolveNonSkipChoice(session, r))
    r = ok(session.commitSelectionChoice(0, { tile: { row: 0, col: 2 } }))
    expect(r.state.players[0]!.fields[1]!.stacks).toMatchObject([{ kind: 'grain', remaining: 3 }])
    expect(r.state.players[0]!.resources.grain).toBe(0)
  }
  expect(r.state.players[0]!.fields[0]!.stacks).toEqual([])
  expect(r.state.players[0]!.fields).toHaveLength(use ? 2 : 1)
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
