import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor } from './_helpers/card-regression-session'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'H077_FoldingShovel'

it.each([true, false])('counts a potter twice %s, then takes one clay immediately', potter => {
  const session = mixedSession(6, (_, p) => {
    p.minorHand = [id]
    p.resources.wood = 1
    if (potter) p.occupationPlayed = ['H140_Potter']
  }, 3)
  const r = ok(playMinor(session, id))
  expect(goodsOf(r).clay).toBe(Number(potter))
  expect(r.state.players[0]!.cardStates[id]?.counters?.clay ?? 0).toBe(Number(potter))
})

it.each(['forest', 'clay-pit', 'empty'])('takes once from the pile on %s', mode => {
  const session = mixedSession(6, (_, p) => {
    p.minorPlayed = [id]
    p.cardStates[id] = { counters: { clay: mode === 'empty' ? 0 : 2 } }
  })
  const r = ok(session.takeAction(0, mode === 'empty' ? 'forest' : mode))
  expect(r.state.players[0]!.cardStates[id]?.counters?.clay).toBe(mode === 'empty' ? 0 : mode === 'forest' ? 1 : 2)
  if (mode === 'forest') expect(goodsOf(r).clay).toBe(1)
})
