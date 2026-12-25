import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playImprovement } from './_helpers/card-play-lifecycle'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'G055_Aquavit'
const offer = (session: ReturnType<typeof mixedSession>) =>
  session.getState().interaction.anytimeActions.find(action => action.id === id)

it('gives four food and a Begging token, returned once for three food', () => {
  const session = mixedSession(6, (_, p) => {
    p.minorHand = [id]
    p.occupationPlayed = ['A116_WoodCutter', 'B121_Geologist']
    Object.assign(p.resources, { food: 2, begging: 1 })
  })
  let r = ok(playImprovement(session, id))
  expect(goodsOf(r)).toMatchObject({ food: 6, begging: 2 })
  r = ok(session.takeAnytimeAction(0, id))
  expect(goodsOf(r)).toMatchObject({ food: 3, begging: 1 })
  expect(offer(session)).toBeUndefined()
})

it.each([[2, 1, false], [3, 0, false], [3, 1, true]])('with %i food and %i tokens the return is offered: %s', (food, begging, offered) => {
  const session = mixedSession(6, (_, p) => {
    p.minorPlayed = [id]
    Object.assign(p.resources, { food, begging })
  })
  expect(!!offer(session)).toBe(offered)
})
