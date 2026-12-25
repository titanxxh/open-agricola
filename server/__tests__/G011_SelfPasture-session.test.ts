import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor } from './_helpers/card-regression-session'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'G011_SelfPasture'

it.each([0, 2, 3])('mixed capacity for %i sheep', sheep => {
  const session = mixedSession(6, (s, p) => {
    p.minorPlayed = [id, 'B012_Stockyard']
    p.resources.sheep = sheep
    p.cardStates.B012_Stockyard = { extraData: { animalCounts: { sheep } } }
    Object.assign(s.actionSpaces.find(a => a.id === 'sheep-market')!.resources, { sheep: 0, boar: 2, cattle: 1 })
  })
  const r = session.takeAction(0, 'sheep-market')
  if (r.interaction.stateId !== 'wait' || r.interaction.request.kind !== 'animal-reorg') throw Error('no reorg')
  const zone = r.interaction.request.zones.find(z => z.cardId === id)
  expect(zone?.capacity ?? 0).toBe(sheep)
  if (sheep) expect(zone?.allowedAnimalTypes).toEqual(['boar', 'cattle'])
})

it('expels one of two boar and a cow after spending a sheep', () => {
  const session = mixedSession(6, (_s, p) => {
    p.minorPlayed = [id]
    p.minorHand = ['A009_YoungAnimalMarket']
    p.pastures = [{ id: 'p1', tiles: [{ row: 0, col: 1 }, { row: 0, col: 2 }], animalType: 'sheep', animalCount: 3 }]
    Object.assign(p.resources, { sheep: 3, boar: 2, cattle: 1 })
    p.cardStates[id] = { extraData: { animalCounts: { boar: 2, cattle: 1 } } }
  })
  const r = playMinor(session, 'A009_YoungAnimalMarket')
  expect(goodsOf(r).sheep).toBe(2)
  if (r.interaction.stateId !== 'wait' || r.interaction.request.kind !== 'animal-reorg') throw Error('no reorg')
  const zone = r.interaction.request.zones.find(z => z.cardId === id)
  expect(zone?.capacity).toBe(2)
  const assign = (boar: number) => session.resolveChoice(0, 'confirm', { zones: [{
    id: 'card:' + id, zoneType: 'card', cardId: id, animalType: null, animalCount: boar + 1, animalCounts: { boar, cattle: 1 },
  }, ...r.interaction.stateId === 'wait' && r.interaction.request.kind === 'animal-reorg'
    ? r.interaction.request.zones.filter(z => z.zoneType === 'pasture') : []] })
  expect(assign(2).ok).toBe(false)
  const done = assign(1)
  ok(done)
  expect(done.state.players[0]!.cardStates[id]?.extraData?.animalCounts).toEqual({ boar: 1, cattle: 1 })
})
