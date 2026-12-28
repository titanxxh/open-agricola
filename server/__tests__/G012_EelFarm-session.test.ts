import { afterEach, expect, it } from 'vitest'
import type { FarmyardSpaceState, GameState, InteractionAnimalReorgZone, PlayerState } from '../../shared/contract/types'
import { countUnusedFarmyardSpaces } from '../../shared/domain/farmyard-usage'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { playMinor } from './_helpers/batch07-card-play'
import { playOccupation, restoreSession } from './_helpers/card-play-lifecycle'
import { confirmNextPlayer } from './_helpers/pending-confirms'
import { assertRejectedUnchanged } from './_helpers/session-assertions'
import { cardSession, disposeCardSessions, field, nextTurn, ok, settle, stock, waiting } from './_helpers/single-card-session'

const CARD = 'G012_EelFarm'
const TILES = [0, 1, 2].flatMap(row => [0, 1, 2, 3, 4].map(col => `${row}-${col}`))
const ROOMS = ['1-0', '2-0']
const CLOSED = ['0-2', '1-1', '1-3', '2-2']
const PEN = ['H-0-4', 'V-0-5', 'H-1-4', 'V-0-4']

afterEach(disposeCardSessions)

const arrow = (spaceKey: string): FarmyardSpaceState => ({
  spaceKey, sourceCardId: CARD, kind: 'blocked-farmyard-space', blocksPlacement: true, pastureBorder: true,
})
const parkBench = (spaceKey: string): FarmyardSpaceState => ({
  spaceKey, sourceCardId: 'H032_ParkBench', kind: 'blocked-farmyard-space', resources: { wood: 1 }, blocksPlacement: true,
})
const farm = (configure: (player: PlayerState, state: GameState) => void = () => {}, arrows: string[] = []) =>
  cardSession({ round: 9, reveal: ['fencing', 'sheep-market', 'cattle-market', 'cultivation'] }, (player, state) => {
    for (const entry of state.players) Object.assign(entry, { pastures: [], fenceSegments: [] })
    player.minorPlayed = [CARD]
    player.farmyardSpaceStates = arrows.map(arrow)
    configure(player, state)
  })
const own = (player: PlayerState, edges: string[]) =>
  edges.map(edge => ({ edge, type: 'fence' as const, source: { kind: 'own' as const, ownerPlayerId: player.id } }))
const arrowsOf = (player: PlayerState) => (player.farmyardSpaceStates ?? []).map(state => state.spaceKey)
const pastureScore = (response: SessionResponse) => response.scores[0]!.categories.find(category => category.key === 'pastures')?.quantity
const pasturesOf = (player: PlayerState) => player.pastures.map(pasture => pasture.tiles.map(({ row, col }) => `${row}-${col}`).sort())
const choices = (response: SessionResponse) => {
  const { request } = waiting(response)
  if (request.kind !== 'selection' || request.selection.kind !== 'farm-position') throw new Error(`Expected a farm position, got ${request.kind}`)
  return request.selection.selectablePositions.map(({ row, col }) => `${row}-${col}`)
}
const mark = (session: GameSession, spaceKey: string) => {
  ok(session.takeAction(0, 'fishing'))
  return ok(session.commitSelectionChoice(0, { positions: [spaceKey] }))
}
const passTurn = (session: GameSession, response: SessionResponse) => {
  nextTurn(session, response, 'forest')
  ok(confirmNextPlayer(session))
}
const zonesOf = (response: SessionResponse): InteractionAnimalReorgZone[] => {
  const { request } = waiting(response)
  if (request.kind !== 'animal-reorg') throw new Error(`Expected animal reorganization, got ${request.kind}`)
  return request.zones
}
const plowable = (session: GameSession) => {
  const { request } = waiting(ok(session.takeAction(0, 'farmland')))
  if (request.kind !== 'farm-select' || !('selectableTiles' in request.farm)) throw new Error(`Expected a plow, got ${request.kind}`)
  return request.farm.selectableTiles.map(({ row, col }) => `${row}-${col}`)
}
const fence = (session: GameSession, edges: string[]) => {
  ok(session.takeAction(0, 'fencing'))
  return session.commitSelectionChoice(0, { edges, palisadeEdges: [] })
}

it('marks one unused space of the player when they use Fishing', () => {
  const session = farm((player, state) => {
    player.fields = [field(0, 0)]
    player.stableTiles = [{ row: 0, col: 1 }]
    stock(state, 'fishing', { food: 3 })
  })
  const pending = ok(session.takeAction(0, 'fishing'))
  const unused = TILES.filter(tile => ![...ROOMS, '0-0', '0-1'].includes(tile))
  expect(choices(pending)).toEqual(unused)
  for (const positions of [['1-0'], ['0-0'], ['0-1'], ['1-1', '1-2'], []]) {
    assertRejectedUnchanged(session, () => session.commitSelectionChoice(0, { positions }))
  }
  const marked = ok(session.commitSelectionChoice(0, { positions: ['1-2'] })).state.players[0]!
  expect(arrowsOf(marked)).toEqual(['1-2'])
  expect(marked.resources.food).toBe(3)
  expect(session.withCtx(() => countUnusedFarmyardSpaces(session.state.players[0]!))).toBe(unused.length - 1)
})

it('marks nothing when another player uses Fishing or its owner uses another space', () => {
  const session = farm((_player, state) => {
    stock(state, 'fishing', { food: 2 })
    state.currentPlayerIndex = 1
  })
  const other = ok(session.takeAction(1, 'fishing'))
  expect(other.state.players[1]!.resources.food).toBe(2)
  expect(other.state.players.map(arrowsOf)).toEqual([[], []])

  const elsewhere = farm()
  expect(arrowsOf(ok(elsewhere.takeAction(0, 'forest')).state.players[0]!)).toEqual([])
})

it('does not open an empty Fishing space', () => {
  const session = farm((_player, state) => stock(state, 'fishing', { food: 0 }))
  expect(session.getActionAvailability(0).fishing).toBe(false)
})

it('marks the last unused space without asking and none when every space is used', () => {
  const fill = (left: number) => farm((player, state) => {
    player.fields = TILES.filter(tile => !ROOMS.includes(tile)).slice(left).map(tile => field(Number(tile[0]), Number(tile[2])))
    stock(state, 'fishing', { food: 1 })
  })
  const last = ok(fill(1).takeAction(0, 'fishing')).state.players[0]!
  expect(arrowsOf(last)).toEqual(['0-0'])
  expect(last.resources.food).toBe(1)
  const full = ok(fill(0).takeAction(0, 'fishing')).state.players[0]!
  expect(arrowsOf(full)).toEqual([])
  expect(full.resources.food).toBe(1)
})

it('houses one animal of any type on a marked space and lets nothing be built there', () => {
  const session = farm((player, state) => {
    player.farmyardSpaceStates!.push(parkBench('0-4'))
    stock(state, 'sheep-market', { sheep: 2 })
  }, ['1-2'])
  const pending = ok(session.takeAction(0, 'sheep-market'))
  const [zone, ...others] = zonesOf(pending).filter(entry => entry.cardId === CARD)
  if (!zone) throw new Error('expected a place on the marked space')
  expect(others).toEqual([])
  expect(zone).toMatchObject({ capacity: 1, farmPosition: { row: 1, col: 2 } })
  assertRejectedUnchanged(session, () => session.resolveChoice(0, 'confirm', { zones: [{ ...zone, animalType: 'sheep', animalCount: 2 }] }))
  const house = zonesOf(pending).find(entry => entry.zoneType === 'house')!
  const housed = ok(session.resolveChoice(0, 'confirm', { zones: [
    { ...zone, animalType: 'sheep', animalCount: 1 }, { ...house, animalType: 'sheep', animalCount: 1 },
  ] }))
  expect(housed.state.players[0]!.resources.sheep).toBe(2)

  expect(plowable(farm(player => { player.fields = [field(1, 1)] }, ['1-2'])).toSorted()).toEqual(['0-1', '2-1'])
})

it('closes the side of a pasture next to a marked space without a fence', () => {
  const build = (arrows: string[], wood: number) => farm(player => { player.resources.wood = wood }, arrows)
  const edges = ['H-0-4', 'V-0-5', 'H-1-4']

  const bordered = build(['0-3'], 3)
  expect(bordered.getActionAvailability(0).fencing).toBe(true)
  const built = ok(fence(bordered, edges)).state.players[0]!
  expect(pasturesOf(built)).toEqual([['0-4']])
  expect(built.fenceSegments).toHaveLength(3)
  expect(built.resources.wood).toBe(0)
  expect(built.pastures[0]!.tiles).toHaveLength(1)

  expect(build([], 3).getActionAvailability(0).fencing).toBe(false)
  const open = build([], 4)
  ok(open.takeAction(0, 'fencing'))
  assertRejectedUnchanged(open, () => open.commitSelectionChoice(0, { edges, palisadeEdges: [] }))
})

it('is not itself part of a pasture', () => {
  const session = farm(player => { player.resources.wood = 6 }, ['0-3'])
  ok(session.takeAction(0, 'fencing'))
  assertRejectedUnchanged(session, () =>
    session.commitSelectionChoice(0, { edges: ['H-0-3', 'H-1-3', 'V-0-3', 'V-0-4'], palisadeEdges: [] }))
  const around = ok(session.commitSelectionChoice(0, {
    edges: ['H-0-3', 'H-0-4', 'H-1-3', 'H-1-4', 'V-0-3', 'V-0-5'], palisadeEdges: [],
  }))
  expect(pasturesOf(around.state.players[0]!)).toEqual([['0-4']])
})

it('makes a space that marks close a pasture only when its player next builds fences', () => {
  const session = farm((player, state) => {
    player.resources.wood = 4
    player.stableTiles = [{ row: 1, col: 2 }]
    player.stableAnimals = { '1-2': { animalType: 'sheep', animalCount: 1 } }
    player.resources.sheep = 1
    stock(state, 'fishing', { food: 1 })
  }, ['0-2', '1-3', '2-2'])
  const closed = mark(session, '1-1')
  const before = closed.state.players[0]!
  expect(before.pastures).toEqual([])
  expect(before.stableAnimals).toEqual({ '1-2': { animalType: 'sheep', animalCount: 1 } })
  expect(pastureScore(closed)).toBe(0)

  passTurn(session, closed)
  const fenced = settle(session, ok(fence(session, PEN)))
  const after = fenced.state.players[0]!
  expect(pasturesOf(after).toSorted()).toEqual([['0-4'], ['1-2']])
  const closedByMarks = after.pastures.find(pasture => pasture.tiles[0]!.row === 1)!
  expect(after.pastures.reduce((sum, pasture) => sum + pasture.animalCount, 0)).toBe(1)
  expect(after.stableAnimals).toEqual({})
  expect(after.resources.sheep).toBe(1)
  expect(fenced.pastureCapacities?.[after.id]?.[closedByMarks.id]).toBe(4)
  expect(pastureScore(fenced)).toBe(2)
})

it('leaves a space that marks close unused until fences are built', () => {
  const open = (player: PlayerState) => TILES.filter(tile => ![...ROOMS, ...CLOSED, ...pasturesOf(player).flat()].includes(tile))
  const untouched = farm((_player, state) => stock(state, 'fishing', { food: 1 }), CLOSED)
  expect(choices(ok(untouched.takeAction(0, 'fishing')))).toContain('1-2')
  expect(untouched.withCtx(() => countUnusedFarmyardSpaces(untouched.state.players[0]!))).toBe(9)

  const plow = farm(() => {}, CLOSED)
  expect(plowable(plow).toSorted()).toEqual(open(plow.state.players[0]!))
  expect(ok(plow.commitSelectionChoice(0, { tile: { row: 1, col: 2 } })).state.players[0]!.fields).toMatchObject([{ row: 1, col: 2 }])

  const pasture = farm(player => {
    player.pastures = [{ id: 'pasture-1', tiles: [{ row: 1, col: 2 }], animalType: null, animalCount: 0 }]
  }, CLOSED)
  expect(plowable(pasture).toSorted()).toEqual(open(pasture.state.players[0]!))
  assertRejectedUnchanged(pasture, () => pasture.commitSelectionChoice(0, { tile: { row: 1, col: 2 } }))
})

it('needs only one fence to make a space that marks close a pasture', () => {
  const build = (arrows: string[]) => farm(player => {
    player.occupationPlayed = ['B124_Trimmer']
    player.resources.wood = 1
  }, arrows)
  expect(build(CLOSED.slice(2)).getActionAvailability(0).fencing).toBe(false)
  const session = build(CLOSED)
  expect(session.getActionAvailability(0).fencing).toBe(true)
  const player = ok(fence(session, ['V-1-2'])).state.players[0]!
  expect(pasturesOf(player)).toEqual([['1-2']])
  expect(player.resources).toMatchObject({ wood: 0, stone: 2 })
})

it('needs only one palisade when no fence is left to make a space that marks close a pasture', () => {
  const build = (arrows: string[]) => farm(player => {
    player.minorPlayed.push('B030_WoodPalisades')
    player.supplyTokensConsumed = { fence: 15 }
    player.resources.wood = 2
  }, arrows)
  expect(build([]).getActionAvailability(0).fencing).toBe(false)
  const session = build(CLOSED)
  expect(session.getActionAvailability(0).fencing).toBe(true)
  ok(session.takeAction(0, 'fencing'))
  expect(pasturesOf(ok(session.commitSelectionChoice(0, { edges: [], palisadeEdges: ['H-0-4'] })).state.players[0]!)).toEqual([['1-2']])
})

it('makes a space that marks close a pasture when fences are built along all its sides', () => {
  const session = farm(player => { player.resources.wood = 4 }, CLOSED)
  const player = ok(fence(session, ['H-1-2', 'H-2-2', 'V-1-2', 'V-1-3'])).state.players[0]!
  expect(pasturesOf(player)).toEqual([['1-2']])
})

it('closes the spaces on both sides of the last mark', () => {
  const session = farm((player, state) => {
    player.roomTiles = [{ row: 0, col: 0 }, { row: 2, col: 0 }]
    player.resources.wood = 2
    stock(state, 'fishing', { food: 1 })
  }, ['1-0', '0-1', '2-1', '0-3', '2-3', '1-4'])
  const closed = mark(session, '1-2')
  expect(pasturesOf(closed.state.players[0]!)).toEqual([])
  passTurn(session, closed)
  const player = ok(fence(session, ['H-0-4', 'V-0-5'])).state.players[0]!
  expect(pasturesOf(player).toSorted()).toEqual([['0-4'], ['1-1'], ['1-3']])
  expect(new Set(player.pastures.map(pasture => pasture.id)).size).toBe(3)
})

it.each<[string, (player: PlayerState) => void]>([
  ['a room', player => { player.roomTiles = [{ row: 1, col: 0 }, { row: 1, col: 2 }] }],
  ['terrain', player => { player.farmTerrain = [{ row: 1, col: 2, kind: 'forest' }] }],
  ['a space another card blocks', player => { player.farmyardSpaceStates!.push(parkBench('1-2')) }],
  ['a space with crops', player => {
    player.farmyardSpaceStates!.push({ spaceKey: '1-2', sourceCardId: 'M111_NoTillFarming', kind: 'non-field-crop-space', crop: { kind: 'grain', remaining: 2 } })
  }],
])('closes no pasture around %s', (_name, occupy) => {
  const session = farm((player, state) => {
    occupy(player)
    player.resources.wood = 2
    stock(state, 'fishing', { food: 1 })
  }, ['0-2', '1-3', '2-2'])
  passTurn(session, mark(session, '1-1'))
  expect(pasturesOf(ok(fence(session, ['H-0-3', 'V-0-4'])).state.players[0]!)).toEqual([['0-3']])
})

it('keeps terrain with a fence on each side out of the pastures when more fences are built', () => {
  const session = farm(player => {
    player.farmTerrain = [{ row: 1, col: 2, kind: 'forest' }]
    player.pastures = [{ id: 'pasture-1', tiles: [{ row: 1, col: 3 }], animalType: null, animalCount: 0 }]
    player.fenceSegments = own(player, ['H-1-2', 'H-2-2', 'V-1-2', 'V-1-3', 'H-1-3', 'H-2-3', 'V-1-4'])
    player.resources.wood = 2
  }, ['0-2', '1-1', '2-2'])
  expect(pasturesOf(ok(fence(session, ['H-0-3', 'V-0-4'])).state.players[0]!).toSorted()).toEqual([['0-3'], ['1-3']])
})

it('closes no pasture around a field and still lets the space beside the field be plowed', () => {
  const ring = ['0-2', '0-3', '2-2', '2-3', '1-1']
  const session = farm((player, state) => {
    player.fields = [field(1, 2)]
    player.resources.wood = 2
    stock(state, 'fishing', { food: 1 })
  }, ring)
  passTurn(session, mark(session, '1-4'))
  expect(pasturesOf(ok(fence(session, ['H-0-4', 'V-0-5'])).state.players[0]!)).toEqual([['0-4']])

  const plow = farm(player => { player.fields = [field(1, 2)] }, [...ring, '1-4'])
  ok(plow.takeAction(0, 'farmland'))
  expect(ok(plow.commitSelectionChoice(0, { tile: { row: 1, col: 3 } })).state.players[0]!.fields).toHaveLength(2)

  const beside = farm(player => {
    player.fields = [field(1, 2)]
    player.resources.wood = 1
  }, [...ring, '1-4'])
  expect(pasturesOf(ok(fence(beside, ['V-1-3'])).state.players[0]!)).toEqual([['1-3']])
})

it('keeps marks, the spaces they close and the pastures they close after a restore', () => {
  const session = farm((player, state) => {
    player.resources.wood = 4
    stock(state, 'fishing', { food: 1 })
  }, ['0-2', '1-3', '2-2'])
  mark(session, '1-1')
  const marked = restoreSession(session)
  const player = marked.state.players[0]!
  expect(arrowsOf(player)).toEqual(['0-2', '1-3', '2-2', '1-1'])
  expect(player.farmyardSpaceStates!.every(state => state.pastureBorder)).toBe(true)
  expect(pasturesOf(player)).toEqual([])

  passTurn(marked, marked.getState())
  ok(fence(marked, PEN))
  const fenced = restoreSession(marked)
  expect(pasturesOf(fenced.state.players[0]!).toSorted()).toEqual([['0-4'], ['1-2']])
  marked.dispose()
  fenced.dispose()
})

it('counts a marked space as closed for cards that fence a pasture of a fixed size', () => {
  const setup = (arrows: string[], fences: number, hand: Partial<PlayerState>) => farm(player => {
    Object.assign(player, hand, { supplyTokensConsumed: { fence: 15 - fences } })
    Object.assign(player.resources, { food: 2, wood: 2 })
  }, arrows)
  const miniPasture = (arrows: string[]) => {
    const session = setup(arrows, 3, { minorHand: ['B002_MiniPasture'] })
    const played = playMinor(session, 'B002_MiniPasture')
    return played.interaction.stateId === 'wait' && played.interaction.sourceCard === 'B002_MiniPasture'
      ? pasturesOf(ok(session.commitSelectionChoice(0, { edges: ['H-0-4', 'V-0-5', 'H-1-4'], palisadeEdges: [] })).state.players[0]!)
      : []
  }
  expect(miniPasture(['0-3'])).toEqual([['0-4']])
  expect(miniPasture([])).toEqual([])
  expect(miniPasture(['0-3', ...CLOSED]).toSorted()).toEqual([['0-4'], ['1-2']])

  const openAir = (arrows: string[]) => setup(arrows, 5, { occupationHand: ['B149_OpenAirFarmer'] })
  expect(openAir([]).getActionAvailability(0).lessons).toBe(false)
  const fenced = (arrows: string[], edges: string[]) => {
    const farmer = openAir(arrows)
    playOccupation(farmer, 'B149_OpenAirFarmer')
    return pasturesOf(ok(farmer.commitSelectionChoice(0, { edges, palisadeEdges: [] })).state.players[0]!).toSorted()
  }
  expect(fenced(['0-2'], ['H-0-3', 'H-0-4', 'V-0-5', 'H-1-3', 'H-1-4'])).toEqual([['0-3', '0-4']])
  expect(fenced(CLOSED, ['H-0-3', 'H-0-4', 'V-0-5', 'H-1-4'])).toEqual([['0-3', '0-4'], ['1-2']])
})

it('does not count a space that marks close as the pasture a card fences', () => {
  const session = farm(player => {
    Object.assign(player, { minorHand: ['B002_MiniPasture'], supplyTokensConsumed: { fence: 14 } })
    player.resources.food = 2
  }, CLOSED)
  playMinor(session, 'B002_MiniPasture')
  expect(session.state.players[0]!.minorHand).toEqual(['B002_MiniPasture'])
  expect(session.state.players[0]!.pastures).toEqual([])
})

it('still needs a fence between a marked space and terrain that a card fences in', () => {
  const session = farm(player => {
    player.minorHand = ['M038_NatureReserve']
    player.resources.food = 1
    player.farmTerrain = [{ row: 1, col: 2, kind: 'forest' }]
    player.pastures = [{ id: 'pasture-1', tiles: [{ row: 1, col: 3 }], animalType: null, animalCount: 0 }]
    player.fenceSegments = own(player, ['H-1-3', 'H-2-3', 'V-1-3', 'V-1-4'])
  }, ['0-2'])
  playMinor(session, 'M038_NatureReserve')
  assertRejectedUnchanged(session, () => session.commitSelectionChoice(0, { edges: ['H-2-2', 'V-1-2'], palisadeEdges: [] }))
  const fenced = ok(session.commitSelectionChoice(0, { edges: ['H-1-2', 'H-2-2', 'V-1-2'], palisadeEdges: [] })).state.players[0]!
  expect(fenced.fenceSegments).toHaveLength(7)
  expect(pasturesOf(fenced)).toEqual([['1-3']])
})

it('keeps a pasture that marked spaces close through an Overhaul', () => {
  const session = farm(player => {
    player.minorHand = ['C001_Overhaul']
    player.occupationPlayed = ['A098_Priest', 'A099_HedgeKeeper']
    player.resources.wood = 1
    player.resources.sheep = 2
    player.pastures = [
      { id: 'pasture-1', tiles: [{ row: 1, col: 2 }], animalType: 'sheep', animalCount: 2 },
      { id: 'pasture-2', tiles: [{ row: 2, col: 4 }], animalType: null, animalCount: 0 },
    ]
    player.fenceSegments = own(player, ['H-2-4', 'H-3-4', 'V-2-4', 'V-2-5'])
  }, ['0-2', '1-3', '2-2', '1-1'])
  playMinor(session, 'C001_Overhaul')
  const rebuilt = ok(session.commitSelectionChoice(0, { edges: ['H-0-4', 'V-0-5', 'H-1-4', 'V-0-4'], palisadeEdges: [] })).state.players[0]!
  expect(pasturesOf(rebuilt).toSorted()).toEqual([['0-4'], ['1-2']])
  expect(rebuilt.resources.sheep).toBe(2)
  expect(rebuilt.pastures.find(pasture => pasture.tiles[0]!.row === 1)).toMatchObject({ animalType: 'sheep', animalCount: 2 })
})

it('makes a space that marks close a pasture when an Overhaul rebuilds the fences', () => {
  const session = farm(player => {
    player.minorHand = ['C001_Overhaul']
    player.occupationPlayed = ['A098_Priest', 'A099_HedgeKeeper']
    player.resources.wood = 1
    player.pastures = [{ id: 'pasture-1', tiles: [{ row: 2, col: 4 }], animalType: null, animalCount: 0 }]
    player.fenceSegments = own(player, ['H-2-4', 'H-3-4', 'V-2-4', 'V-2-5'])
  }, CLOSED)
  playMinor(session, 'C001_Overhaul')
  expect(pasturesOf(ok(session.commitSelectionChoice(0, { edges: PEN, palisadeEdges: [] })).state.players[0]!).toSorted()).toEqual([['0-4'], ['1-2']])
})
