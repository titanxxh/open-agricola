import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor } from './_helpers/card-regression-session'
import { ok } from './_helpers/single-card-session'
import { resolveNonSkipChoice } from './_helpers/trigger-select'

const id = 'H020_Plots'

it('uses the first new field as the neighbor for the second', () => {
  const session = mixedSession(6, (_, p) => {
    p.minorHand = [id]
    p.fields = [{ row: 0, col: 1, stacks: [] }]
    Object.assign(p.resources, { wood: 1, vegetable: 1 })
  })
  ok(resolveNonSkipChoice(session, playMinor(session, id)))
  expect(session.commitSelectionChoice(0, { tile: { row: 0, col: 2 } }).ok).toBe(false)
  expect(session.commitSelectionChoice(0, { tile: { row: 2, col: 1 } }).ok).toBe(false)
  const first = ok(session.commitSelectionChoice(0, { tile: { row: 1, col: 1 } }))
  ok(resolveNonSkipChoice(session, first))
  const last = ok(session.commitSelectionChoice(0, { tile: { row: 2, col: 1 } }))
  expect(last.state.players[0]!.fields).toHaveLength(3)
  expect(last.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
})

it('requires an existing field tile', () => {
  const session = mixedSession(6, (_, p) => {
    p.minorHand = [id]
    Object.assign(p.resources, { wood: 1, vegetable: 1 })
  })
  expect(playMinor(session, id).state.players[0]!.minorPlayed).not.toContain(id)
})
