import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { playMinor } from './_helpers/card-regression-session'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'F055_LampOil'

it.each(['first', 'later', 'discounted', 'no target'])('before occupation payment %s', mode => {
  const session = mixedSession(6, (_s, p) => {
    p.minorPlayed = mode === 'discounted' ? [id, 'F048_GoldenRose'] : [id]
    p.resources.food = 0
    if (mode !== 'first') p.occupationPlayed = ['A116_WoodCutter']
    p.occupationHand = mode === 'no target' ? ['__test_placeholder__'] : ['F114_GardeningEnthusiast']
  })
  if (mode === 'no target') {
    expect(session.takeAction(0, 'lessons').ok).toBe(false)
    expect(session.state.players[0]!.resources.food).toBe(0)
    return
  }
  const r = ok(playOccupation(session, 'F114_GardeningEnthusiast'))
  expect(r.state.players[0]!.occupationPlayed).toContain('F114_GardeningEnthusiast')
  expect(goodsOf(r).food).toBe(Number(mode !== 'later'))
})

it.each([1, 2])('counts %i sheep housed on a card', sheep => {
  const session = mixedSession(6, (_s, p) => {
    p.minorHand = [id]
    p.minorPlayed = ['B012_Stockyard']
    p.cardStates.B012_Stockyard = { extraData: { animalCounts: { sheep } } }
    p.resources.sheep = sheep
  })
  expect(playMinor(session, id).state.players[0]!.minorPlayed.includes(id)).toBe(sheep === 2)
})
