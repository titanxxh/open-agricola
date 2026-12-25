import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor } from './_helpers/card-regression-session'
import { ok, goodsOf } from './_helpers/single-card-session'

const id = 'G002_BorrowedPlow'

it.each([1, 2, 3])('pays one wood right or to supply with %i seats and plows twice', seats => {
  const session = mixedSession(6, (_, p) => {
    p.minorHand = [id]
    p.occupationPlayed = ['a', 'b', 'c']
    p.resources.wood = 1
  }, seats)
  const first = ok(playMinor(session, id))
  expect(goodsOf(first)).toMatchObject({ wood: 0, food: 7 })
  if (seats > 1) expect(first.state.players[seats - 1]!.resources.wood).toBe(1)
  ok(session.commitSelectionChoice(0, { tile: { row: 0, col: 0 } }))
  const last = ok(session.commitSelectionChoice(0, { tile: { row: 0, col: 1 } }))
  expect(last.state.players[0]!.fields).toHaveLength(2)
  if (seats > 1) expect(last.state.players[1]!.minorHand).toContain(id)
})

it.each(['wood', 'space', 'occupations'])('cannot commit without %s', missing => {
  const session = mixedSession(6, (_, p) => {
    p.minorHand = [id]
    p.occupationPlayed = missing === 'occupations' ? ['a', 'b'] : ['a', 'b', 'c']
    p.resources.wood = Number(missing !== 'wood')
    if (missing === 'space') p.fields = [0, 1, 2].flatMap(row => [0, 1, 2, 3, 4]
      .filter(col => col > 0 || row === 0).map(col => ({ row, col, stacks: [] }))).slice(0, 12)
  })
  const r = playMinor(session, id)
  expect(goodsOf(r).food).toBe(10)
  expect(r.state.players[0]!.minorHand).toContain(id)
})
