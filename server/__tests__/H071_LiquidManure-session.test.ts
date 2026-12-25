import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor } from './_helpers/card-regression-session'
import { deriveVirtualTileCol } from '../../shared/cards/helpers/card-field'
import { ok } from './_helpers/single-card-session'

const id = 'H071_LiquidManure'

it.each([true, false])('a dual field gets one extra crop in each slot when active %s', active => {
  const dual = 'G071_DualField'
  const session = mixedSession(6, (_, p) => {
    p.minorPlayed = active ? [id, dual] : [dual]
    Object.assign(p.resources, { grain: 1, vegetable: 1 })
  })
  ok(session.takeAction(0, 'grain-utilization'))
  const r = ok(session.commitSelectionChoice(0, { crops: [
    { row: -1, col: deriveVirtualTileCol(dual, 0), crop: 'grain' },
    { row: -1, col: deriveVirtualTileCol(dual, 1), crop: 'vegetable' },
  ] }))
  expect(r.state.players[0]!.cardStates[dual]!.extraData!.cardFieldStacks).toMatchObject([
    { crop: 'grain', remaining: 3 + Number(active) }, { crop: 'vegetable', remaining: 2 + Number(active) },
  ])
})

it.each([3, 4])('requires four animals with %i sheep', sheep => {
  const session = mixedSession(6, (_, p) => {
    p.minorHand = [id]
    p.resources.sheep = sheep
    p.pastures = [{ id: 'a', animalType: 'sheep', animalCount: sheep, tiles: [{ row: 0, col: 0 }, { row: 0, col: 1 }] }]
  })
  expect(playMinor(session, id).state.players[0]!.minorPlayed.includes(id)).toBe(sheep === 4)
})
