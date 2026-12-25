import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { flOptions } from './_helpers/classic-fl'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'G132_MeticulousMen'

it('stocks eight food', () => {
  const session = mixedSession(6, (_, p) => { p.occupationHand = [id] })
  expect(playOccupation(session, id).state.players[0]!.cardStates[id]?.counters?.food).toBe(8)
})

it.each(['pair', 'triple', 'mixed', 'empty', 'linked'])('collection %s', mode => {
  const car = 'CFL008_WoodenDraisine'
  const session = mixedSession(7, (s, p) => {
    p.occupationPlayed = [id]
    if (mode === 'linked') p.minorPlayed = [car]
    p.cardStates[id] = { counters: { food: mode === 'empty' ? 0 : 1 } }
    Object.assign(s.actionSpaces.find(a => a.id === 'forest')!.resources,
      { wood: mode === 'mixed' ? 1 : mode === 'triple' ? 3 : mode === 'linked' ? 5 : 2, clay: Number(mode === 'mixed') })
    s.actionSpaces.find(a => a.id === 'clay-pit')!.resources.clay = 4
  })
  let r = session.takeAction(0, 'forest')
  if (mode === 'linked') r = session.resolveChoice(0, flOptions(r).find(o => o.sourceCard === car)!.value)
  ok(r)
  expect(goodsOf(r).food).toBe(mode === 'triple' || mode === 'empty' ? 10 : 11)
  expect(r.state.players[0]!.cardStates[id]?.counters?.food).toBe(Number(mode === 'triple'))
})
