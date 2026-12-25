import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor, sessionOptions } from './_helpers/card-regression-session'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'G006_BarteringShack'

it.each(['horse', 'sheep', 'boar', 'cattle'] as const)('trade with %s', key => {
  const session = mixedSession(6, (s, p) => {
    s.enableFarmersOfTheMoor = true
    p.minorHand = [id]
    p.resources[key] = 1
    p.houseAnimals = { '2-0': key }
    if (key === 'boar') {
      p.resources.sheep = 1
      p.stableTiles = [{ row: 0, col: 2 }]
      p.stableAnimals = { '0-2': { animalType: 'sheep', animalCount: 1 } }
    }
  })
  const r = playMinor(session, id)
  if (key === 'horse') {
    expect(r.state.players[0]!.minorHand).toContain(id)
    expect(goodsOf(r).horse).toBe(1)
    return
  }
  const options = sessionOptions(r)
  expect(options).toHaveLength(key === 'sheep' ? 10 : key === 'boar' ? 30 : 35)
  const done = session.resolveChoice(0, options[key === 'boar' ? 10 : 0]!.value)
  ok(done)
  const p = done.state.players[0]!
  expect(p.resources[key]).toBe(0)
  expect(p.resources.wood).toBe(key === 'sheep' ? 2 : key === 'boar' ? 3 : 4)
  expect(done.state.players[1]!.minorHand).toContain(id)
  if (key === 'boar') {
    expect(p.resources.sheep).toBe(1)
    expect(p.houseAnimals).toEqual({})
    expect(p.stableAnimals?.['0-2']?.animalCount).toBe(1)
  }
})
