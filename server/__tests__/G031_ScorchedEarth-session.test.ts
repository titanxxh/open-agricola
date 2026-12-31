import { afterEach, expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor } from './_helpers/card-regression-session'
import { cardSession, disposeCardSessions, goodsOf, ok } from './_helpers/single-card-session'

const id = 'G031_ScorchedEarth'
afterEach(disposeCardSessions)

it.each([3, 4])('round %i prerequisite', round => {
  const session = mixedSession(round, (_, p) => { p.minorHand = [id] })
  expect(playMinor(session, id).state.players[0]!.minorPlayed.includes(id)).toBe(round === 3)
})

it.each([3, 4])('charges for net two pastures after splitting and adding, %i food', food => {
  const session = mixedSession(6, (_, p) => {
    p.minorPlayed = [id]
    Object.assign(p.resources, { food, wood: 4 })
    p.fenceSegments = ['H-0-1', 'H-1-1', 'H-0-2', 'H-1-2', 'V-0-1', 'V-0-3'].map(edge => ({ type: 'fence', edge }))
    p.pastures = [{ id: 'pen', animalType: null, animalCount: 0, tiles: [1, 2].map(col => ({ row: 0, col })) }]
  })
  ok(session.takeAction(0, 'fencing'))
  const r = session.commitSelectionChoice(0, { edges: ['V-0-2', 'H-0-3', 'H-1-3', 'V-0-4'], palisadeEdges: [] })
  expect(r.ok).toBe(food === 4)
  if (food === 4) {
    expect(goodsOf(r)).toMatchObject({ food: 0, wood: 0 })
    expect(r.state.players[0]!.pastures).toHaveLength(3)
  }
})

it.each([
  { kind: 'forest', food: 1, col: 0 },
  { kind: 'moor', food: 3, col: 0 },
  { kind: 'moor', food: 1, col: 1 },
] as const)('does not charge for enclosing a $kind beside column $col with Nature Reserve at $food food', ({ kind, food, col }) => {
  const session = cardSession({ round: 8, moor: true }, player => {
    player.minorPlayed = [id]
    player.minorHand = ['M038_NatureReserve']
    player.resources.food = food
    player.farmTerrain = [{ row: 0, col: col + 1, kind }]
    player.fenceSegments = [`H-0-${col}`, `H-1-${col}`, `V-0-${col}`, `V-0-${col + 1}`].map(edge => ({ type: 'fence', edge }))
    player.pastures = [{ id: 'pen', animalType: null, animalCount: 0, tiles: [{ row: 0, col }] }]
  })
  const offer = ok(playMinor(session, 'M038_NatureReserve'))
  expect(offer.interaction).toMatchObject({ request: { kind: 'farm-select' } })
  const built = ok(session.commitSelectionChoice(0, { edges: [`H-0-${col + 1}`, `H-1-${col + 1}`, `V-0-${col + 2}`] }))
  expect(goodsOf(built)).toMatchObject({ food: food - 1, wood: 0 })
  expect(built.state.players[0]!.pastures).toHaveLength(1)
  expect(built.state.players[0]!.fenceSegments).toHaveLength(7)
})

it.each([0, 1])('fifteen wood and %i food cannot start a new pasture', food => {
  const session = mixedSession(6, (_, p) => {
    p.minorPlayed = [id]
    Object.assign(p.resources, { food, wood: 15 })
  })
  expect(session.takeAction(0, 'fencing').ok).toBe(false)
  expect(goodsOf(session.getState())).toMatchObject({ food, wood: 15 })
})
