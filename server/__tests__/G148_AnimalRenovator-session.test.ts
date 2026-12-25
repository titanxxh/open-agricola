import { confirmTurns } from './_helpers/classic-fl'
import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'G148_AnimalRenovator'

it.each(['wood', 'clay', 'stone', 'short'] as const)('renovation from %s', house => {
  const session = mixedSession(6, (_, p) => {
    p.occupationHand = [id]
    p.houseType = house === 'short' ? 'wood' : house
    Object.assign(p.resources, { clay: 2, reed: Number(house !== 'short'), stone: 2 })
  })
  let r = playOccupation(session, id)
  if (house === 'wood') r = resolveNonSkipChoice(session, r)
  ok(r)
  expect(r.state.players[0]!.houseType).toBe(house === 'short' ? 'wood' : house === 'wood' ? 'clay' : house)
  expect(goodsOf(r).clay).toBe(house === 'wood' ? 0 : 2)
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
})

it.each(['wood', 'clay', 'stone', 'same'] as const)('mixed animal zone in %s', house => {
  const session = mixedSession(6, (state, p) => {
    p.occupationPlayed = [id]
    p.houseType = house === 'same' ? 'clay' : house
    Object.assign(state.actionSpaces.find(s => s.id === 'sheep-market')!.resources, { sheep: 2, boar: 2 })
  })
  const r = session.takeAction(0, 'sheep-market')
  if (r.interaction.stateId !== 'wait' || r.interaction.request.kind !== 'animal-reorg') throw Error('missing reorg')
  const zone = r.interaction.request.zones.find(z => z.cardId === id)
  if (house === 'wood') {
    expect(zone).toBeUndefined()
    return
  }
  const n = house === 'stone' ? 2 : 1
  expect(zone?.capacity).toBe(n * 2)
  const kept = session.resolveChoice(0, 'confirm', { zones: [{
    id: 'card:' + id, zoneType: 'card', cardId: id, animalType: null, animalCount: 2 * n, animalCounts: house === 'same' ? { sheep: 2 } : { sheep: n, boar: n },
  }] })
  ok(kept)
  expect(goodsOf(kept)).toMatchObject(house === 'same' ? { sheep: 2, boar: 0 } : { sheep: n, boar: n })
})

it('expands an occupied clay zone after paying for stone renovation', () => {
  const session = mixedSession(14, (s, p) => {
    p.houseType = 'clay'
    p.occupationPlayed = [id]
    p.cardStates[id] = { extraData: { animalCounts: { sheep: 1, boar: 1 } } }
    Object.assign(p.resources, { stone: 2, reed: 1, sheep: 1, boar: 1 })
    Object.assign(s.actionSpaces.find(a => a.id === 'sheep-market')!.resources, { sheep: 1, boar: 1 })
    s.availableMajorImprovements = []
  })
  const renovation = confirmTurns(session, session.takeAction(0, 'house-redevelopment'))
  expect(renovation.state.players[0]!.houseType).toBe('stone')
  confirmTurns(session, session.takeAction(1, 'day-laborer'))
  const r = session.takeAction(0, 'sheep-market')
  if (r.interaction.stateId !== 'wait' || r.interaction.request.kind !== 'animal-reorg') throw Error('missing reorg')
  expect(r.interaction.request.zones.find(z => z.cardId === id)?.capacity).toBe(4)
  const kept = session.resolveChoice(0, 'confirm', { zones: [{
    id: 'card:' + id, zoneType: 'card', cardId: id, animalType: null, animalCount: 4, animalCounts: { sheep: 2, boar: 2 },
  }] })
  ok(kept)
  expect(goodsOf(kept)).toMatchObject({ stone: 0, reed: 0, sheep: 2, boar: 2 })
})
