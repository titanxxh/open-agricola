import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { flOptions } from './_helpers/classic-fl'
import { goodsOf } from './_helpers/single-card-session'

const id = 'F103_SailboatConstructor'

it.each([1, 5, 15])('shop with %i food', food => {
  const buy = mixedSession(2, (_, p) => { p.occupationHand = [id] })
  const stock = playOccupation(buy, id).state.players[0]!.cardStates[id]!
  expect(stock.counters).toMatchObject({ wood: 3, clay: 3, stone: 2, grain: 1, vegetable: 1 })
  const session = mixedSession(4, (s, p) => {
    p.occupationPlayed = [id]
    p.cardStates[id] = stock
    p.resources.food = food
    for (const q of s.players) markAllWorkersUsed(s, q)
  })
  const order = [3, 1]
  const r = autoAdvanceRoundEnd(session, { onChoice: () => {
    const options = flOptions(session.getState()).filter(o => o.value !== '__skip__')
    const pick = order.shift()
    return session.resolveChoice(0, pick === undefined ? '__skip__' : options[pick]!.value)
  } })
  const p = r.state.players[0]!
  expect(p.resources).toMatchObject({ grain: Number(food > 1), vegetable: Number(food > 1), clay: food > 1 ? 3 : 0, wood: 0 })
  if (food === 15) {
    expect(p.resources.food).toBe(6)
    const again = mixedSession(7, (s, a) => {
      a.occupationPlayed = [id]
      a.cardStates[id] = p.cardStates[id]!
      a.resources.food = 6
      for (const q of s.players) markAllWorkersUsed(s, q)
    })
    const next = autoAdvanceRoundEnd(again, { onChoice: () => again.resolveChoice(0,
      goodsOf(again).wood ? '__skip__' : flOptions(again.getState())[0]!.value) })
    expect(goodsOf(next)).toMatchObject({ wood: 3, food: 0 })
  }
})

it.each([true, false])('rechecks food after buying wood with Shaving Horse %s', horse => {
  const session = mixedSession(4, (s, p) => {
    p.occupationPlayed = [id]
    p.minorPlayed = horse ? ['A048_ShavingHorse'] : []
    p.cardStates[id] = { counters: { wood: 3, clay: 3, stone: 2, grain: 1, vegetable: 1 } }
    Object.assign(p.resources, { wood: 4, food: 2 })
    for (const player of s.players) markAllWorkersUsed(s, player)
  })
  let offers = 0
  const r = autoAdvanceRoundEnd(session, { onChoice: () => {
    offers++
    return session.resolveChoice(0, flOptions(session.getState())[0]!.value)
  } })
  expect(goodsOf(r)).toMatchObject({ wood: horse ? 6 : 7, clay: horse ? 3 : 0, food: 0 })
  expect(r.state.players[0]!.cardStates[id]!.counters).toMatchObject({ wood: 0, clay: horse ? 0 : 3, stone: 2 })
  expect(offers).toBe(horse ? 2 : 1)
})
