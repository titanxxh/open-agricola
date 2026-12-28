import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor } from './_helpers/card-regression-session'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'G031_ScorchedEarth'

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

it.each([3, 4])('charges for the space that marks closed before the fences, %i food', food => {
  const session = mixedSession(6, (_, p) => {
    Object.assign(p, { minorPlayed: [id, 'G012_EelFarm'], pastures: [], fenceSegments: [] })
    Object.assign(p.resources, { food, wood: 4 })
    p.farmyardSpaceStates = ['0-2', '1-1', '1-3', '2-2'].map(spaceKey => ({
      spaceKey, sourceCardId: 'G012_EelFarm', kind: 'blocked-farmyard-space', blocksPlacement: true, pastureBorder: true,
    }))
  })
  ok(session.takeAction(0, 'fencing'))
  const r = session.commitSelectionChoice(0, { edges: ['H-0-4', 'V-0-5', 'H-1-4', 'V-0-4'], palisadeEdges: [] })
  expect(r.ok).toBe(food === 4)
  if (food === 4) {
    expect(goodsOf(r)).toMatchObject({ food: 0, wood: 0 })
    expect(r.state.players[0]!.pastures).toHaveLength(2)
  }
})

it.each([0, 1])('fifteen wood and %i food cannot start a new pasture', food => {
  const session = mixedSession(6, (_, p) => {
    p.minorPlayed = [id]
    Object.assign(p.resources, { food, wood: 15 })
  })
  expect(session.takeAction(0, 'fencing').ok).toBe(false)
  expect(goodsOf(session.getState())).toMatchObject({ food, wood: 15 })
})
