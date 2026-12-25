import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor } from './_helpers/card-regression-session'
import { flOptions } from './_helpers/classic-fl'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'G004_ExecutiveBoar'

it.each(['grow', 'fence', 'short', 'no room'])('boar pick %s', mode => {
  const session = mixedSession(7, (_, p) => {
    p.minorHand = [id]
    p.occupationPlayed = ['E151_DeliveryNurse', 'A088_HedgeKeeper']
    Object.assign(p.resources, { boar: 2, cattle: 1, sheep: 1, wood: mode === 'short' ? 3 : 4 })
    if (mode !== 'no room') { p.rooms = 3; p.roomTiles.push({ row: 0, col: 0 }) }
  })
  let r = playMinor(session, id)
  const options = () => flOptions(r).filter(o => !o.disabled)
  expect(options()).toHaveLength(mode === 'short' || mode === 'no room' ? 3 : 4)
  const fence = () => {
    r = session.commitSelectionChoice(0, { edges: ['H-0-1', 'H-1-1', 'V-0-1', 'V-0-2'], palisadeEdges: [] })
    ok(r)
  }
  const firstFence = mode === 'fence' || mode === 'no room'
  r = session.resolveChoice(0, options()[firstFence ? 2 : options().length - 1]!.value)
  if (firstFence) fence()
  expect(options()).toHaveLength(mode === 'short' || mode === 'no room' ? 2 : 3)
  r = session.resolveChoice(0, options().at(-1)!.value)
  if (mode === 'grow') fence()
  expect(goodsOf(r).wood).toBe(mode === 'short' ? 3 : 0)
  expect(r.state.players[0]!.workers.filter(w => w.isActive)).toHaveLength(mode === 'no room' ? 2 : 3)
  expect(r.state.players[0]!.pastures).toHaveLength(Number(mode !== 'short'))
})

it('spends four wood to split a pasture with the final fence', () => {
  const session = mixedSession(6, (_, p) => {
    p.minorHand = [id]
    Object.assign(p.resources, { wood: 4, boar: 1 })
    p.supplyTokensConsumed = { fence: 8 }
    p.pastures = [{ id: 'old', tiles: [{ row: 0, col: 1 }, { row: 0, col: 2 }], animalType: null, animalCount: 0 }]
    p.fenceSegments = ['H-0-1', 'H-0-2', 'H-1-1', 'H-1-2', 'V-0-1', 'V-0-3'].map(edge =>
      ({ edge, type: 'fence', source: { kind: 'own', ownerPlayerId: p.id } }))
  })
  let r = playMinor(session, id)
  expect(flOptions(r).filter(o => !o.disabled)).toHaveLength(3)
  r = session.resolveChoice(0, flOptions(r)[2]!.value)
  ok(r)
  r = session.commitSelectionChoice(0, { edges: ['V-0-2'], palisadeEdges: [] })
  ok(r)
  expect(flOptions(r)).toHaveLength(2)
  r = session.resolveChoice(0, flOptions(r)[0]!.value)
  expect(r.state.players[0]!.pastures).toHaveLength(2)
  expect(goodsOf(r)).toMatchObject({ wood: 0, vegetable: 1 })
})

it.each([true, false])('checks the new extra room after fencing next to the room %s', adjacent => {
  const session = mixedSession(7, (_, p) => {
    p.occupationPlayed = ['A085_Homekeeper']
    p.minorHand = [id]
    p.houseType = 'clay'
    p.fields = [{ row: 0, col: 0, stacks: [] }]
    p.pastures = []
    Object.assign(p.resources, { wood: 4, boar: 1 })
  })
  let r = playMinor(session, id)
  const available = () => flOptions(r).filter(option => !option.disabled)
  expect(available()).toHaveLength(3)
  r = ok(session.resolveChoice(0, available()[2]!.value))
  const col = adjacent ? 1 : 2
  r = ok(session.commitSelectionChoice(0, {
    edges: ['H-1-' + col, 'H-2-' + col, 'V-1-' + col, 'V-1-' + (col + 1)], palisadeEdges: [],
  }))
  expect(available()).toHaveLength(adjacent ? 3 : 2)
  r = ok(session.resolveChoice(0, available().at(-1)!.value))
  expect(r.state.players[0]!.workers.filter(w => w.isNewborn)).toHaveLength(Number(adjacent))
  expect(goodsOf(r)).toMatchObject({ wood: 0, boar: 0, food: adjacent ? 10 : 13 })
})
