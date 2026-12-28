import { afterEach, expect, it, vi } from 'vitest'
import type { FenceSegment, PlayerState } from '../../shared/contract/types'
import { Farmyard } from '../../shared/domain/farmyard'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { playMinor } from './_helpers/batch07-card-play'
import { assertRejectedUnchanged } from './_helpers/session-assertions'
import { cardSession, disposeCardSessions, ok, waiting } from './_helpers/single-card-session'

const CARD = 'C001_Overhaul'
const BESIDE = ['H-1-4', 'H-2-4', 'V-1-4', 'V-1-5']

afterEach(() => {
  vi.restoreAllMocks()
  disposeCardSessions()
})

const ownFence = (player: PlayerState, edge: string): FenceSegment =>
  ({ edge, type: 'fence', source: { kind: 'own', ownerPlayerId: player.id } })
const overhaul = (sheep: { pasture: number; house?: number }, configure: (player: PlayerState) => void) => {
  const session = cardSession({ round: 9 }, player => {
    player.pastures = [{ id: 'pasture-1', tiles: [{ row: 2, col: 4 }], animalType: 'sheep', animalCount: sheep.pasture }]
    player.fenceSegments = ['H-2-4', 'H-3-4', 'V-2-4', 'V-2-5']
      .map(edge => ownFence(player, edge))
    player.houseAnimals = sheep.house ? { '1-0': 'sheep' } : {}
    player.minorHand = [CARD]
    player.occupationPlayed = ['A098_Priest', 'A099_HedgeKeeper']
    Object.assign(player.resources, { wood: 1, sheep: sheep.pasture + (sheep.house ?? 0) })
    configure(player)
  })
  playMinor(session, CARD)
  return session
}
const failAfterTryingFenceLayouts = (limit: number) => {
  const canBuildFence = Farmyard.prototype.canBuildFence
  let tried = 0
  vi.spyOn(Farmyard.prototype, 'canBuildFence').mockImplementation(function (this: Farmyard, spec) {
    tried += 1
    if (tried > limit) throw new Error(`Tried more than ${limit} fence layouts`)
    return canBuildFence.call(this, spec)
  })
}
const rebuildBeside = (session: GameSession) => session.commitSelectionChoice(0, { edges: BESIDE, palisadeEdges: [] })
const confirmPrefilled = (session: GameSession, response: SessionResponse) => {
  const { request } = waiting(response)
  if (request.kind !== 'animal-reorg') throw new Error(`Expected animal reorganization, got ${request.kind}`)
  return ok(session.resolveChoice(0, 'confirm', { zones: request.zones })).state.players[0]!
}

it('rebuilds a pasture on another space when card capacity still houses every animal', () => {
  const session = overhaul({ pasture: 4 }, player => { player.minorPlayed = ['A012_DrinkingTrough'] })
  const player = confirmPrefilled(session, ok(rebuildBeside(session)))
  expect(player.pastures).toMatchObject([{ tiles: [{ row: 1, col: 4 }], animalType: 'sheep', animalCount: 4 }])
  expect(player.resources.sheep).toBe(4)
})

it('lets animals of a smaller pasture move to the house and to the stable it leaves unfenced', () => {
  const session = overhaul({ pasture: 4 }, player => { player.stableTiles = [{ row: 2, col: 4 }] })
  const player = confirmPrefilled(session, ok(rebuildBeside(session)))
  expect(player.pastures).toMatchObject([{ tiles: [{ row: 1, col: 4 }], animalType: 'sheep', animalCount: 2 }])
  expect(player.stableAnimals).toEqual({ '2-4': { animalType: 'sheep', animalCount: 1 } })
  expect(Object.values(player.houseAnimals)).toEqual(['sheep'])
  expect(player.resources.sheep).toBe(4)
})

it('still rejects fences that leave an animal without a place', () => {
  const session = overhaul({ pasture: 4, house: 1 }, player => { player.stableTiles = [{ row: 2, col: 4 }] })
  assertRejectedUnchanged(session, () => rebuildBeside(session))
})

it('starts without a long search and rebuilds three full pastures between rooms and fields', () => {
  failAfterTryingFenceLayouts(20)
  const animals = ['sheep', 'boar', 'cattle'] as const
  const fences = animals.flatMap((_, row) => [`H-${row}-4`, `V-${row}-4`, `V-${row}-5`]).concat('H-3-4')
  const session = cardSession({ round: 9 }, player => {
    player.pastures = animals.map((animalType, row) =>
      ({ id: `pasture-${row + 1}`, tiles: [{ row, col: 4 }], animalType, animalCount: 2 }))
    player.fenceSegments = fences.map(edge => ownFence(player, edge))
    player.fields = [0, 1, 2].flatMap(row => [0, 1, 2, 3].map(col => ({ row, col, stacks: [] })))
      .filter(({ row, col }) => !player.roomTiles.some(room => room.row === row && room.col === col))
    player.minorHand = [CARD]
    player.occupationPlayed = ['A098_Priest', 'A099_HedgeKeeper']
    Object.assign(player.resources, { wood: 1, sheep: 2, boar: 2, cattle: 2 })
  })
  playMinor(session, CARD)
  const player = ok(session.commitSelectionChoice(0, { edges: fences, palisadeEdges: [] })).state.players[0]!
  expect(player.pastures.map(({ animalType, animalCount }) => [animalType, animalCount]))
    .toEqual(animals.map(type => [type, 2]))
  expect(player.resources).toMatchObject({ sheep: 2, boar: 2, cattle: 2 })
})
