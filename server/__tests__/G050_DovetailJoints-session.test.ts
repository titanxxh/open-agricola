import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playImprovement } from './_helpers/card-play-lifecycle'
import { playMinor } from './_helpers/card-regression-session'
import { goodsOf } from './_helpers/single-card-session'

const id = 'G050_DovetailJoints'

it.each(['Major_Joinery', 'Major_Joinery2'])('free build via minor with only %s', card => {
  const session = mixedSession(5, (state, p) => {
    p.minorPlayed = [id]
    state.availableMajorImprovements = [card]
  })
  const r = playImprovement(session, card, 'meeting-place')
  expect(r.state.players[0]!.improvements).toContain(card)
  expect(goodsOf(r)).toMatchObject({ wood: 0, stone: 0 })
})

it.each([1, 2])('play with %i stables', n => {
  const session = mixedSession(5, (_, p) => {
    p.minorHand = [id]
    p.resources.wood = 1
    p.stableTiles = [2, 3].slice(0, n).map(col => ({ row: 0, col }))
  })
  const p = playMinor(session, id).state.players[0]!
  expect(p.minorPlayed.includes(id)).toBe(n === 2)
  expect(p.resources.food).toBe(n === 2 ? 12 : 10)
})
