import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { goodsOf, offers, ok, playMinor, waiting } from './_helpers/single-card-session'
import type { Field } from '../../shared/contract/types'

const id = 'G001_CropCrib'
const field = (col: number, kind: 'grain' | 'vegetable', remaining: number): Field => ({ row: 0, col, stacks: [{ kind, remaining }] })
const start = (fields: Field[]) => mixedSession(5, (_, p) => {
  p.minorHand = [id]
  Object.assign(p.resources, { grain: 1, wood: 1 })
  p.fields = fields
})

it.each([true, false])('returns a field with three grain and offers a free Room (built %s)', built => {
  const session = start([field(2, 'grain', 3), field(3, 'grain', 2), field(4, 'grain', 3)])
  let r = ok(playMinor(session, id))
  expect(waiting(r).request).toMatchObject({ selection: { selectablePositions: [{ row: 0, col: 2 }, { row: 0, col: 4 }] } })
  expect(session.commitSelectionChoice(0, { positions: [{ row: 0, col: 3 }] }).ok).toBe(false)
  r = ok(session.commitSelectionChoice(0, { positions: [{ row: 0, col: 2 }] }))
  expect(r.state.players[0]!.fields.map(entry => entry.col)).toEqual([3, 4])
  expect(goodsOf(r)).toMatchObject({ grain: 0, wood: 0 })
  if (built) {
    if (waiting(r).request.kind === 'choice') ok(session.resolveChoice(0, offers(r).find(offer => offer.value !== '__skip__')!.value))
    r = ok(session.commitSelectionChoice(0, { rooms: [{ row: 0, col: 0 }] }))
  } else r = ok(session.resolveChoice(0, '__skip__'))
  expect(r.state.players[0]!.rooms).toBe(built ? 3 : 2)
  expect(goodsOf(r)).toMatchObject({ wood: 0, reed: 0 })
})

it('does nothing without a field that holds three grain', () => {
  const session = start([field(2, 'grain', 2), field(3, 'vegetable', 2)])
  const r = playMinor(session, id)
  expect(r.state.players[1]!.minorHand).toContain(id)
  expect(r.state.players[0]!.rooms).toBe(2)
  expect(r.state.players[0]!.fields).toHaveLength(2)
})

it('needs two planted fields', () => {
  const session = start([field(2, 'grain', 3), { row: 0, col: 3, stacks: [] }])
  const r = session.takeAction(0, 'major-improvement')
  expect(offers(r).some(offer => offer.value === id)).toBe(false)
  expect(r.state.players[0]!.minorPlayed).toEqual([])
})
