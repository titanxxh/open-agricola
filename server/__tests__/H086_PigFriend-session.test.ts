import { expect, it } from 'vitest'
import { deriveVirtualTileCol, getLogicalFields, mutateLogicalFields } from '../../shared/cards/helpers/card-field'
import { positionKey } from '../../shared/domain/farm'
import { markAllWorkersUsed } from '../../shared/domain/player'
import type { Field, GameState, PlayerState } from '../../shared/contract/types'
import type { SessionResponse } from '../game/authoritative-session'
import { playOccupation } from './_helpers/card-regression-session'
import { mixedSession } from './_helpers/classic-mixed-session'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'H086_PigFriend'
const field = (col: number, remaining: number, kind: 'grain' | 'vegetable' = 'grain'): Field => ({ row: 0, col, stacks: [{ kind, remaining }] })
const start = (fields: Field[], { round = 4, owned = true, held = {} as Record<string, number>, prepare = (_s: GameState, _p: PlayerState) => {} } = {}) => mixedSession(round, (s, p) => {
  if (owned) p.occupationPlayed = [id]
  p.fields = fields
  p.pastures = []
  prepare(s, p)
  p.resources.boar = Object.values(held).reduce((sum, n) => sum + n, 0)
  p.cardStates[id] = { extraData: { animalCountsByZone: Object.fromEntries(Object.entries(held).map(([key, n]) =>
    [`card:${id}@${key}`, { animalType: 'boar', animalCount: n, animalCounts: { boar: n } }])) } }
})
const zonesIn = (r: SessionResponse) => {
  if (r.interaction.stateId !== 'wait' || r.interaction.request.kind !== 'animal-reorg') throw Error(JSON.stringify(r.interaction).slice(0, 300))
  return r.interaction.request.zones
}
const grain = (r: SessionResponse) => getLogicalFields(r.state.players[0]!).map(({ stacks }) => stacks.map(stack => stack.remaining).join())

it('gives a wood and a grain when played', () => {
  const session = mixedSession(4, (_, p) => { p.occupationHand = [id] })
  const before = { ...session.getState().state.players[0]!.resources }
  const after = goodsOf(playOccupation(session, id))
  expect([after.wood - before.wood, after.grain - before.grain]).toEqual([1, 1])
})

const enterHarvest = (session: ReturnType<typeof start>) => {
  for (const player of session.state.players) markAllWorkersUsed(session.state, player)
  return ok(session.performRoundEnd())
}

it('holds two, three and four pigs on fields with one, two and three grain, before the harvest starts', () => {
  const session = start([field(1, 1), field(2, 2), field(3, 3), field(4, 2, 'vegetable'), { row: 1, col: 1, stacks: [] }], { held: { '0-1': 2, '0-2': 3, '0-3': 4 } })
  const r = enterHarvest(session)
  expect(zonesIn(r).filter(zone => zone.cardId === id).map(({ capacity, animalCount, allowedAnimalType, farmPosition }) =>
    [farmPosition!.col, capacity, animalCount, allowedAnimalType])).toEqual([[1, 2, 2, 'boar'], [2, 3, 3, 'boar'], [3, 4, 4, 'boar']])
  expect(goodsOf(autoAdvanceRoundEnd(session, { initialResponse: r })).boar).toBeGreaterThanOrEqual(9)
})

it('does not harvest a field with pigs', () => {
  const session = start([field(1, 2), field(2, 2)], { held: { '0-1': 2 } })
  expect(grain(autoAdvanceRoundEnd(session, { initialResponse: enterHarvest(session) }))).toEqual(['2', '1'])
})

it('harvests the field when its pig is moved away first', () => {
  const session = start([field(1, 2)], { held: { '0-1': 1 } })
  const zones = zonesIn(enterHarvest(session)).map(zone => {
    const boar = zone.zoneType === 'house' && zone.farmPosition!.row === 1 ? 1 : 0
    return { ...zone, animalType: boar ? 'boar' : null, animalCount: boar, animalCounts: { boar } }
  })
  expect(grain(autoAdvanceRoundEnd(session, { initialResponse: ok(session.resolveChoice(0, 'confirm', { zones })) }))).toEqual(['1'])
})

it('treats a card that counts as a field the same way', () => {
  const card = 'E070_CropRotationField'
  const position = { row: -1, col: deriveVirtualTileCol(card, 0) }
  const session = start([], { held: { [positionKey(position)]: 4 }, prepare: (s, p) => {
    p.minorPlayed = [card]
    mutateLogicalFields(s, p).place(position, 'grain', 3)
  } })
  const r = enterHarvest(session)
  expect(zonesIn(r).find(zone => zone.cardId === id)).toMatchObject({ capacity: 4, animalCount: 4 })
  expect(grain(autoAdvanceRoundEnd(session, { initialResponse: r }))).toEqual(['3'])
})

it.each([[true, {}], [false, {}]])('harvests normally with owned %s and pigs %j', (owned, held) => {
  const session = start([field(1, 2)], { owned, held })
  expect(grain(autoAdvanceRoundEnd(session, { initialResponse: enterHarvest(session) }))).toEqual(['1'])
})
