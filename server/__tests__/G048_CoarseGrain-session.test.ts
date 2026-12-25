import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor } from './_helpers/card-regression-session'
import { flOptions } from './_helpers/classic-fl'
import { ok, goodsOf } from './_helpers/single-card-session'

const id = 'G048_CoarseGrain'

it('retains either printed rate after a full discount', () => {
  const rates = [0, 1].map(index => {
    const session = mixedSession(6, (s, p) => {
      p.resources.grain = 1
      p.occupationPlayed = ['F156_Prosecutor']
      p.minorHand = [id]
      for (const q of s.players.slice(1)) q.minorPlayed = ['G071_DualField']
    }, 4)
    const options = flOptions(playMinor(session, id))
    expect(options).toHaveLength(2)
    const paid = ok(session.resolveChoice(0, options[index]!.value))
    expect(goodsOf(paid)).toMatchObject({ wood: 0, clay: 0 })
    const box = paid.state.players[0]!.cardStates[id]!.counters!
    return [box.wood ?? 0, box.clay ?? 0]
  })
  expect(rates).toEqual(expect.arrayContaining([[2, 0], [0, 2]]))
})

it.each(['wood', 'clay'] as const)('uses only the printed %s rate', material => {
  const session = mixedSession(6, (_, p) => {
    p.minorHand = [id]
    p.resources.grain = 1
    p.resources[material] = 2
  })
  const paid = ok(playMinor(session, id))
  expect(paid.state.players[0]!.cardStates[id]?.counters?.[material]).toBe(2)
  const exchange = mixedSession(7, (_, p) => {
    p.minorPlayed = [id]
    p.cardStates[id] = paid.state.players[0]!.cardStates[id]!
    Object.assign(p.resources, { wood: 2, clay: 2 })
  })
  const options = flOptions(ok(exchange.takeAnytimeAction(0, 'exchange'))).filter(o => o.sourceCard === id)
  expect(options).toHaveLength(1)
  const r = ok(exchange.resolveChoice(0, 'bulk:' + options[0]!.value.split(':')[1] + '=1'))
  expect(goodsOf(r)).toMatchObject({ wood: material === 'wood' ? 0 : 2, clay: material === 'clay' ? 0 : 2, food: 13 })
})

it('cannot play without grain', () => {
  const session = mixedSession(6, (_, p) => { p.minorHand = [id]; p.resources.wood = 2 })
  expect(playMinor(session, id).state.players[0]!.minorPlayed).not.toContain(id)
})
