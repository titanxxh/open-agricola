import { afterEach, expect, it } from 'vitest'
import { sessionOptions } from './_helpers/card-regression-session'
import { accept, cardSession, disposeCardSessions, ok } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

it('F018 restrict the second tile against the first and stop', () => {
  const s = cardSession({ round: 5 }, player => {
    player.pastures = []

    player.minorPlayed = ['F018_RotherhamPlow']
    player.fields = [2, 3].map(col => ({ row: 0, col, stacks: [] }))
  })
  ok(s.takeAction(0, 'farmland'))
  accept(s, ok(s.commitSelectionChoice(0, { tile: { row: 0, col: 1 } })))
  expect(s.commitSelectionChoice(0, { tile: { row: 1, col: 2 } }).ok).toBe(false)
  const r = ok(s.commitSelectionChoice(0, { tile: { row: 0, col: 4 } }))
  expect(r.state.players[0]!.fields.length).toBe(4)
  expect(sessionOptions(r).some(o => o.sourceCard === 'F018_RotherhamPlow')).toBe(false)
})

it('F018 does not offer another field when every legal tile borders the first', () => {
  const session = cardSession({}, player => {
    player.minorPlayed = ['F018_RotherhamPlow']
  })
  ok(session.takeAction(0, 'farmland'))
  const response = ok(session.commitSelectionChoice(0, { tile: { row: 0, col: 1 } }))
  expect(response.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
})

it('F018 measures from the first field after Iron Plow replaces the space action', () => {
  const session = cardSession({}, player => {
    player.pastures = []
    player.minorPlayed = ['F018_RotherhamPlow', 'F020_IronPlow']
  })
  const response = ok(session.takeAction(0, 'farmland'))
  const iron = sessionOptions(response).find(option => option.sourceCard === 'F020_IronPlow')
  ok(session.resolveChoice(0, iron!.value))
  ok(session.commitSelectionChoice(0, { tile: { row: 0, col: 1 } }))
  accept(session, ok(session.commitSelectionChoice(0, { tile: { row: 0, col: 2 } })))
  expect(session.commitSelectionChoice(0, { tile: { row: 1, col: 2 } }).ok).toBe(false)
  const done = ok(session.commitSelectionChoice(0, { tile: { row: 0, col: 3 } }))
  expect(done.state.players[0]!.fields).toHaveLength(3)
})
