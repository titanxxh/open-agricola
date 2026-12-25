import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor } from './_helpers/card-regression-session'
import { ok } from './_helpers/single-card-session'

const id = 'F008_WateringCan'

it.each([0, 1])('adds both crops once per logical field with %i food', food => {
  const session = mixedSession(6, (_s, p) => {
    p.minorHand = [id]
    p.resources.food = food
    p.minorPlayed = ['G071_DualField']
    p.cardStates.G071_DualField = { extraData: { cardFieldStacks: [
      { crop: 'grain', remaining: 1 }, { crop: 'vegetable', remaining: 2 },
    ] } }
    p.fields = [
      { row: 0, col: 1, stacks: [{ kind: 'grain', remaining: 1 }, { kind: 'vegetable', remaining: 2 }] },
      { row: 0, col: 2, stacks: [] },
    ]
  })
  const r = ok(playMinor(session, id))
  const p = r.state.players[0]!
  expect(p.fields[0]!.stacks.map(s => s.remaining)).toEqual([1 + food, 2 + food])
  expect(p.fields[1]!.stacks).toEqual([])
  expect(p.cardStates.G071_DualField?.extraData?.cardFieldStacks).toMatchObject([{ remaining: 1 + food }, { remaining: 2 + food }])
  expect(p.resources.food).toBe(0)
  expect(r.state.players[1]!.minorHand.includes(id)).toBe(Boolean(food))
})
