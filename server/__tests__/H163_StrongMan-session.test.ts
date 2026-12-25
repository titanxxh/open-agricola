import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { flOptions } from './_helpers/classic-fl'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'H163_StrongMan'

it.each([0, 1, 2, -1])('spend %i food from the space', n => {
  const space = n < 0 ? 'fishing' : 'traveling-players'
  const session = mixedSession(7, (s, p) => {
    p.occupationPlayed = [id]
    s.actionSpaces.find(a => a.id === space)!.resources.food = Math.max(1, n)
  }, 4)
  let r = session.takeAction(0, space)
  if (n >= 0) {
    const picks = flOptions(r).filter(o => !o.disabled && o.value !== '__skip__')
    expect(picks).toHaveLength(n < 2 ? 10 : 11)
    r = session.resolveChoice(0, picks.at(n === 0 ? 0 : -1)!.value)
  }
  ok(r)
  const a = goodsOf(r)
  expect(a.wood + a.clay + a.reed + a.stone).toBe(n < 0 ? 0 : 2 ** n)
  expect(a.food).toBe(n < 1 ? 11 : 10)
})
