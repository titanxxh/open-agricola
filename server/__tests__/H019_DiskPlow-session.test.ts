import { loadTestCardImpls } from './_helpers/session-fixtures'
import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { ok } from './_helpers/single-card-session'

const id = 'H019_DiskPlow'

const edges = ['H-0-1', 'H-1-1', 'V-0-1', 'V-0-2']

it.each([2, 3, 4])('field at column %i', col => {
  const session = mixedSession(6, (_, p) => {
    p.minorPlayed = [id]
    p.fields = [{ row: 0, col, stacks: [] }]
    p.resources.wood = 4
  })
  expect(session.takeAction(0, 'fencing').ok).toBe(true)
  let r = session.commitSelectionChoice(0, { edges, palisadeEdges: [] })
  if (col === 3) {
    r = resolveNonSkipChoice(session, r)
    ok(r)
    expect(session.commitSelectionChoice(0, { tile: { row: 0, col: 4 } }).ok).toBe(false)
    r = session.commitSelectionChoice(0, { tile: { row: 0, col: 2 } })
    ok(r)
  }
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  expect(r.state.players[0]!.fields).toHaveLength(col === 3 ? 2 : 1)
})

it('excludes a second fence from a reaction', () => {
  const session = mixedSession(6, (_, p) => {
    p.minorPlayed = [id, 'extra']
    p.fields = [{ row: 0, col: 4, stacks: [] }]
    p.resources.wood = 7
  })
  loadTestCardImpls(session, { extra: { listeners: [{
    id: 'extra', cardIds: ['extra'], actions: ['fence'], phases: ['immediatelyAfter'],
    handler: ctx => ctx.sourceCard === 'extra' ? undefined : {
      sourceCard: 'extra', flow: { type: 'leaf', actionId: 'fence', sourceCard: 'extra' },
    },
  }] } })
  expect(session.takeAction(0, 'fencing').ok).toBe(true)
  const first = session.commitSelectionChoice(0, { edges, palisadeEdges: [] })
  ok(first)
  const r = session.commitSelectionChoice(0, { edges: ['H-0-2', 'H-1-2', 'V-0-3'], palisadeEdges: [] })
  ok(r)
  expect(r.state.players[0]!.pastures).toHaveLength(2)
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
})
