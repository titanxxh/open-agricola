import { emptyResources } from '../../shared/contract/state-constants'
import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { choose } from './_helpers/card-play-lifecycle'
import { flOptions } from './_helpers/classic-fl'
import { goodsOf } from './_helpers/single-card-session'

const id = 'F151_SundayWorker'

it.each([7, 8, 14])('linked partial collections in round %i', round => {
  const car = 'CFL008_WoodenDraisine'
  const session = mixedSession(round, (s, p) => {
    p.minorPlayed = [car]
    p.occupationPlayed = [id]
    for (const space of s.actionSpaces) space.resources = { ...emptyResources }
    s.actionSpaces.find(a => a.id === 'forest')!.resources.wood = 5
    s.actionSpaces.find(a => a.id === 'clay-pit')!.resources.clay = 4
  })
  let r = session.takeAction(0, 'forest')
  r = choose(session, r, flOptions(r).find(o => o.sourceCard === car)!.value)
  if (round !== 8) r = choose(session, r, flOptions(r).find(o => o.sourceCard === id)!.value)
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  expect(goodsOf(r)).toMatchObject(round === 8 ? { wood: 3, clay: 2, food: 10 } : { wood: 6, clay: 4, food: 9 })
  expect(r.state.actionSpaces.find(a => a.id === 'forest')!.resources.wood).toBe(2)
  expect(r.state.actionSpaces.find(a => a.id === 'clay-pit')!.resources.clay).toBe(2)
})
