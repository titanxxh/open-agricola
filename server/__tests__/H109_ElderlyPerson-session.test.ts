import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { endRound, goodsOf, offers, offersCard, ok, storedOn } from './_helpers/single-card-session'

const id = 'H109_ElderlyPerson'
const start = (stored: number, grain = 0) => mixedSession(5, (s, p) => {
  p.occupationPlayed = [id]
  p.improvements = grain ? ['Major_ClayOven'] : []
  p.cardStates[id] = { counters: { food: stored } }
  Object.assign(p.resources, { food: 0, grain })
  s.actionSpaces.find(a => a.id === 'fishing')!.resources.food = 3
})

it('stores two food that can be taken at any time', () => {
  const session = mixedSession(5, (_, p) => { p.occupationHand = [id] })
  let r = ok(playOccupation(session, id))
  expect(storedOn(r, id, 'food')).toBe(2)
  const action = r.interaction.anytimeActions.find(a => a.id.includes(id))!
  r = ok(session.takeAnytimeAction(0, action.id))
  expect(offers(r)).toHaveLength(2)
  r = ok(session.resolveChoice(0, offers(r)[0]!.value))
  expect(storedOn(r, id, 'food')).toBe(1)
})

it.each([['fishing', 0, 3], ['bake-bread', 1, 5]])('spends one stored food after returning home for %s', (value, grain, food) => {
  const session = start(2, grain)
  const r = endRound(session, interaction => {
    const option = interaction.request.options!.find(o => o.labelKey?.includes(value)) ?? interaction.request.options!.find(o => o.value !== '__skip__')!
    return session.resolveChoice(interaction.playerIndex, option.value)
  })
  expect(storedOn(r, id, 'food')).toBe(1)
  expect(goodsOf(r)).toMatchObject({ food, grain: 0 })
})

it('offers nothing without stored food', () => {
  const r = endRound(start(0, 1))
  expect(offersCard(r, id)).toBe(false)
  expect(goodsOf(r)).toMatchObject({ food: 0, grain: 1 })
})
