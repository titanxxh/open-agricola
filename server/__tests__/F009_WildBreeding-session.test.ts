import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor, sessionOptions } from './_helpers/card-regression-session'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'F009_WildBreeding'

it.each(['sheep only', 'full', 'either', 'too few'])('breed and force a legal animal when %s', mode => {
  const session = mixedSession(12, (state, p) => {
    p.minorHand = [id]
    if (mode === 'sheep only') p.minorPlayed = ['E084_DollysMother']
    if (mode === 'sheep only' || mode === 'full') {
      p.resources.cattle = 1
      p.houseAnimals = { '2-0': 'cattle' }
    }
    state.actionSpaces.find(s => s.id === 'pig-market')!.resources.boar = mode === 'too few' ? 1 : 2
    state.actionSpaces.find(s => s.id === 'sheep-market')!.resources.sheep = mode === 'too few' ? 1 : 2
  })
  let r = playMinor(session, id)
  ok(r)
  expect(r.state.players[1]!.minorHand).toContain(id)
  if (mode === 'either') {
    expect(sessionOptions(r)).toHaveLength(2)
    expect(sessionOptions(r).map(o => o.value)).not.toContain('__skip__')
    r = session.resolveChoice(0, sessionOptions(r).find(o => o.effectPreview?.resourcesGained?.boar)!.value)
    ok(r)
  }
  expect(goodsOf(r)).toMatchObject({ sheep: Number(mode === 'sheep only'), boar: Number(mode === 'either') })
  expect(r.state.actionSpaces.find(s => s.id === 'pig-market')!.resources.boar)
    .toBe(mode === 'too few' ? 1 : mode === 'either' ? 2 : 3)
})

it.each(['boar', 'cattle', 'sheep'] as const)('checks Self Pasture with %s in the house after taking a sheep', animal => {
  const pasture = 'G011_SelfPasture'
  const session = mixedSession(12, (state, p) => {
    p.minorHand = [id]
    p.minorPlayed = [pasture]
    p.resources[animal] = 1
    p.houseAnimals = { '2-0': animal }
    state.actionSpaces.find(space => space.id === 'sheep-market')!.resources.sheep = 2
  })
  const r = ok(playMinor(session, id))
  expect(r.state.actionSpaces.find(space => space.id === 'sheep-market')!.resources.sheep)
    .toBe(animal === 'sheep' ? 3 : 2)
  expect(goodsOf(r).sheep).toBe(1)
  if (animal === 'sheep') {
    expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
    return
  }
  if (r.interaction.stateId !== 'wait' || r.interaction.request.kind !== 'animal-reorg') throw Error('no reorg')
  const zones = r.interaction.request.zones
  expect(zones.find(zone => zone.cardId === pasture)?.capacity).toBe(1)
  const done = ok(session.resolveChoice(0, 'confirm', { zones: [
    { id: 'card:' + pasture, zoneType: 'card', cardId: pasture, animalType: null, animalCount: 1, animalCounts: { [animal]: 1 } },
    { id: 'house:2-0', zoneType: 'house', animalType: 'sheep', animalCount: 1 },
  ] }))
  expect(goodsOf(done)).toMatchObject({ sheep: 1, [animal]: 1 })
  expect(done.state.players[0]!.houseAnimals?.['2-0']).toBe('sheep')
  expect(done.state.players[0]!.cardStates[pasture]?.extraData?.animalCounts).toEqual({ [animal]: 1 })
})
