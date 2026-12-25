import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor } from './_helpers/card-regression-session'
import { ok } from './_helpers/single-card-session'
import { resolveNonSkipChoice, resolveSkipChoice } from './_helpers/trigger-select'

const id = 'H017_OxTeam'

it.each([[6, 3], [11, 2], [13, 1], [14, 0]])('round %i accepts %i fields', (round, count) => {
  const session = mixedSession(round, (_, p) => {
    p.minorHand = [id]
    Object.assign(p.resources, { wood: 3, cattle: 2 })
    p.pastures = [{ id: 'a', animalType: 'cattle', animalCount: 2, tiles: [{ row: 2, col: 4 }] }]
  })
  let r = ok(playMinor(session, id))
  expect(r.state.players[0]!.minorPlayed).toContain(id)
  for (let col = 0; col < count; col++) {
    ok(resolveNonSkipChoice(session, r))
    r = ok(session.commitSelectionChoice(0, { tile: { row: 0, col } }))
  }
  if (round === 11) r = ok(resolveSkipChoice(session, r))
  expect(r.state.players[0]!.fields).toHaveLength(count)
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
})

it('requires both cattle', () => {
  const session = mixedSession(9, (_, p) => {
    p.minorHand = [id]
    Object.assign(p.resources, { wood: 3, cattle: 1 })
  })
  expect(playMinor(session, id).state.players[0]!.minorPlayed).not.toContain(id)
})

it('finishes after the two remaining plowable tiles with three complete rounds left', () => {
  const session = mixedSession(11, (_, p) => {
    p.minorHand = [id]
    Object.assign(p.resources, { wood: 3, cattle: 2 })
    p.pastures = [{ id: 'a', animalType: 'cattle', animalCount: 2, tiles: [{ row: 2, col: 4 }] }]
    p.fields = [0, 1, 2].flatMap(row => [0, 1, 2, 3, 4].flatMap(col =>
      (row === 0 ? col < 3 : col > 0 && (row === 1 || col < 4)) ? [{ row, col, stacks: [] }] : []))
  })
  let r = ok(playMinor(session, id))
  for (const col of [3, 4]) {
    ok(resolveNonSkipChoice(session, r))
    r = ok(session.commitSelectionChoice(0, { tile: { row: 0, col } }))
  }
  expect(r.state.players[0]!.fields).toHaveLength(12)
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
})
