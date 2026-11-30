import { describe, expect, it } from 'vitest'
import { createWorkSession, loadTestCardImpls } from './_helpers/session-fixtures'
import { assertRejectedUnchanged } from './_helpers/session-assertions'
import { GameSession, type SessionResponse } from '../game/authoritative-session'
import { rehydrateState, serializeSessionSnapshot } from '../../shared/session/serialization'
import { getPastureStableCount } from '../../shared/domain/pasture'
import { isFatherRequirementSatisfied } from '../../shared/parents/father-completion'
import type { CardImpl } from '../../shared/cards/registry'
import type { GameState, InteractionAnimalReorgZone, PlayerState } from '../../shared/contract/types'

// A test-only source: pastures with a stable may hold two species and keep
// their capacity. It exercises the platform without any catalog card.
const CARD = '__test_mixed_pastures__'
const mixedPastures = {
  effect: {
    id: CARD,
    onComputeAnimalZones: (player, zones) => {
      for (const zone of zones) {
        if (zone.zoneType !== 'pasture' || zone.pastureIndex === undefined) continue
        const pasture = player.pastures[zone.pastureIndex]
        if (!pasture || getPastureStableCount(player, pasture) === 0) continue
        zone.allowedAnimalType = null
        zone.maxAnimalTypes = 2
      }
    },
  },
} satisfies CardImpl

const own = (state: GameState, edge: string) => ({
  edge, type: 'fence' as const, source: { kind: 'own' as const, ownerPlayerId: state.players[0]!.id },
})
const cellEdges = (row: number, col: number) => [`H-${row}-${col}`, `H-${row + 1}-${col}`, `V-${row}-${col}`, `V-${row}-${col + 1}`]

type Setup = {
  card?: boolean
  pastureA?: Partial<Record<'sheep' | 'boar' | 'cattle', number>>
  houseCattle?: boolean
  marketSheep?: number
  wood?: number
}

/** Pasture A (0-4) has a stable and capacity 4; pasture B (2-4) has none and capacity 2. */
function setup({ card = true, pastureA = { boar: 2 }, houseCattle = false, marketSheep = 0, wood = 0 }: Setup = {}) {
  return createWorkSession({
    seed: 4242,
    cardImpls: { [CARD]: mixedPastures },
    configure(state) {
      for (const player of state.players) Object.assign(player.resources, { food: 40, sheep: 0, boar: 0, cattle: 0 })
      const player = state.players[0]!
      player.minorPlayed = card ? [CARD] : []
      player.resources.wood = wood
      player.stableTiles = [{ row: 0, col: 4 }]
      player.stableAnimals = {}
      player.fenceSegments = [...cellEdges(0, 4), ...cellEdges(2, 4)].map(edge => own(state, edge))
      const types = Object.entries(pastureA).filter(([, count]) => (count ?? 0) > 0)
      player.pastures = [
        {
          id: 'pasture-1', tiles: [{ row: 0, col: 4 }],
          animalType: types.length === 1 ? types[0]![0] as 'sheep' : null,
          animalCount: types.reduce((sum, [, count]) => sum + (count ?? 0), 0),
          ...(types.length > 1 ? { animalCounts: { ...pastureA } } : {}),
        },
        { id: 'pasture-2', tiles: [{ row: 2, col: 4 }], animalType: null, animalCount: 0 },
      ]
      for (const [type, count] of types) player.resources[type as 'sheep'] = count ?? 0
      player.houseAnimals = houseCattle ? { '2-0': 'cattle' } : {}
      if (houseCattle) player.resources.cattle = 1
      state.actionSpaces.find(space => space.id === 'sheep-market')!.resources.sheep = marketSheep
    },
  })
}

function succeeded(response: SessionResponse) {
  expect(response.ok, response.error).toBe(true)
  return response
}

function reorgZones(response: SessionResponse): InteractionAnimalReorgZone[] {
  if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'animal-reorg') {
    throw new Error(`Expected animal reorganization, got ${JSON.stringify(response.interaction)}`)
  }
  return response.interaction.request.zones
}

type Counts = Partial<Record<'sheep' | 'boar' | 'cattle', number>>
/** Submit exactly these counts; every other zone is empty. */
function assign(response: SessionResponse, byZone: Record<string, Counts>) {
  return reorgZones(response).map(({ animalCounts: _counts, ...zone }) => {
    const counts = byZone[zone.id] ?? {}
    const types = Object.entries(counts).filter(([, count]) => (count ?? 0) > 0)
    const total = types.reduce((sum, [, count]) => sum + (count ?? 0), 0)
    return {
      ...zone,
      animalType: types.length === 1 ? types[0]![0] : null,
      animalCount: total,
      ...(types.length > 1 ? { animalCounts: counts } : {}),
    }
  })
}

function recover(session: GameSession) {
  const saved = session.withCtx(() => serializeSessionSnapshot(session.state, session))
  return loadTestCardImpls(new GameSession(rehydrateState(JSON.parse(JSON.stringify(saved)))), { [CARD]: mixedPastures })
}

const pasture = (player: PlayerState, id: string) => player.pastures.find(entry => entry.id === id)!

describe('Pastures that hold two species', () => {
  it('stores two species in a stabled pasture, sharing its capacity, through confirmation and recovery', () => {
    const session = setup({ marketSheep: 2 })
    const pending = succeeded(session.takeAction(0, 'sheep-market'))
    expect(reorgZones(pending).find(zone => zone.id === 'pasture-1')).toMatchObject({
      capacity: 4, allowedAnimalType: null, maxAnimalTypes: 2,
    })
    expect(reorgZones(pending).find(zone => zone.id === 'pasture-2')).toMatchObject({ capacity: 2 })
    expect(reorgZones(pending).find(zone => zone.id === 'pasture-2')!.maxAnimalTypes).toBeUndefined()

    const accepted = succeeded(session.resolveChoice(0, 'confirm', {
      zones: assign(pending, { 'pasture-1': { sheep: 2, boar: 2 } }),
    }))
    for (const state of [accepted.state, recover(session).getState().state]) {
      const player = state.players[0]!
      expect(pasture(player, 'pasture-1')).toEqual({
        id: 'pasture-1', tiles: [{ row: 0, col: 4 }], animalType: null, animalCount: 4, animalCounts: { sheep: 2, boar: 2 },
      })
      expect(player.resources).toMatchObject({ sheep: 2, boar: 2 })
    }
    expect(accepted.state.events.some(event => event.type === 'farm.animalDiscarded')).toBe(false)
    expect(accepted.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'confirm-next-player' } })
  })

  it('rejects over capacity, a third species and mixing without a stable, before and after recovery', () => {
    let session = setup({ marketSheep: 3, houseCattle: true })
    succeeded(session.takeAction(0, 'sheep-market'))
    for (const restored of [false, true]) {
      if (restored) session = recover(session)
      const pending = session.getState()
      for (const byZone of [
        { 'pasture-1': { sheep: 3, boar: 2 }, 'house:2-0': { cattle: 1 } },
        { 'pasture-1': { sheep: 1, boar: 2, cattle: 1 }, 'pasture-2': { sheep: 2 } },
        { 'pasture-1': { sheep: 2, boar: 1 }, 'pasture-2': { sheep: 1, boar: 1 }, 'house:2-0': { cattle: 1 } },
      ] as Record<string, Counts>[]) {
        assertRejectedUnchanged(session, () => session.resolveChoice(0, 'confirm', { zones: assign(pending, byZone) }))
      }
    }
    const accepted = succeeded(session.resolveChoice(0, 'confirm', { zones: assign(session.getState(), {
      'pasture-1': { sheep: 2, boar: 2 }, 'pasture-2': { sheep: 1 }, 'house:2-0': { cattle: 1 },
    }) }))
    const player = accepted.state.players[0]!
    expect(pasture(player, 'pasture-1').animalCounts).toEqual({ sheep: 2, boar: 2 })
    expect(pasture(player, 'pasture-2')).toMatchObject({ animalType: 'sheep', animalCount: 1 })
    expect(player.resources).toMatchObject({ sheep: 3, boar: 2, cattle: 1 })
  })

  it('keeps single-species pastures without the source', () => {
    const session = setup({ card: false, marketSheep: 2 })
    const pending = succeeded(session.takeAction(0, 'sheep-market'))
    expect(reorgZones(pending).find(zone => zone.id === 'pasture-1')!.allowedAnimalType).toBeUndefined()
    assertRejectedUnchanged(session, () => session.resolveChoice(0, 'confirm', {
      zones: assign(pending, { 'pasture-1': { sheep: 2, boar: 2 } }),
    }))
  })

  it('prompts reorganization without losing animals when a stored mix loses its permission', () => {
    const session = setup({ card: false, pastureA: { sheep: 2, boar: 2 } })
    const response = succeeded(session.takeAction(0, 'day-laborer'))
    expect(reorgZones(response).find(zone => zone.id === 'pasture-1')!.allowedAnimalType).toBeUndefined()
    expect(response.state.players[0]!.resources).toMatchObject({ sheep: 2, boar: 2 })
    const accepted = succeeded(session.resolveChoice(0, 'confirm', {
      zones: assign(response, { 'pasture-1': { boar: 2 }, 'pasture-2': { sheep: 2 } }),
    }))
    const player = accepted.state.players[0]!
    expect(pasture(player, 'pasture-1')).toMatchObject({ animalType: 'boar', animalCount: 2 })
    expect(pasture(player, 'pasture-1').animalCounts).toBeUndefined()
    expect(player.resources).toMatchObject({ sheep: 2, boar: 2 })
  })

  it('keeps an unchanged mixed pasture when another pasture is fenced', () => {
    const session = setup({ pastureA: { sheep: 2, boar: 2 }, wood: 3 })
    succeeded(session.takeAction(0, 'fencing'))
    const fenced = succeeded(session.commitSelectionChoice(0, { edges: ['H-2-3', 'H-3-3', 'V-2-3'] }))
    const player = fenced.state.players[0]!
    const mixed = player.pastures.find(entry => entry.tiles.some(tile => tile.row === 0 && tile.col === 4))!
    expect(mixed).toMatchObject({ animalType: null, animalCount: 4, animalCounts: { sheep: 2, boar: 2 } })
    expect(player.pastures).toHaveLength(3)
    expect(player.resources).toMatchObject({ sheep: 2, boar: 2, wood: 0 })
    expect(fenced.state.events.some(event => event.type === 'farm.animalDiscarded')).toBe(false)
  })

  it('houses every animal when a fence divides a pasture next to a retained one', () => {
    // 7 sheep in a two-tile pasture with one stable (capacity 8), 1 sheep in an unchanged
    // one-tile pasture (capacity 2). Dividing the first leaves capacities 4, 2 and 2.
    const session = createWorkSession({ seed: 4242, configure(state) {
      for (const player of state.players) Object.assign(player.resources, { food: 40, sheep: 0, boar: 0, cattle: 0 })
      const player = state.players[0]!
      player.minorPlayed = []
      player.resources.wood = 1
      player.stableTiles = [{ row: 0, col: 4 }]
      player.stableAnimals = {}
      player.houseAnimals = {}
      player.fenceSegments = ['H-0-3', 'H-0-4', 'H-1-3', 'H-1-4', 'V-0-3', 'V-0-5', ...cellEdges(2, 4)].map(edge => own(state, edge))
      player.pastures = [
        { id: 'pasture-1', tiles: [{ row: 0, col: 3 }, { row: 0, col: 4 }], animalType: 'sheep', animalCount: 7 },
        { id: 'pasture-2', tiles: [{ row: 2, col: 4 }], animalType: 'sheep', animalCount: 1 },
      ]
      player.resources.sheep = 8
    } })
    succeeded(session.takeAction(0, 'fencing'))
    const fenced = succeeded(session.commitSelectionChoice(0, { edges: ['V-0-4'] }))
    const player = fenced.state.players[0]!
    expect(player.pastures).toHaveLength(3)
    expect(player.pastures.reduce((sum, entry) => sum + entry.animalCount, 0)).toBe(8)
    expect(player.resources.sheep).toBe(8)
  })

  it('keeps animals a smaller fence layout cannot hold and lets the player decide in a reorganization', () => {
    // 8 sheep in a two-tile pasture with one stable (capacity 8). Dividing it leaves
    // capacities 2 and 4, plus 1 in the house: one sheep has no room.
    const session = createWorkSession({ seed: 4242, configure(state) {
      for (const player of state.players) Object.assign(player.resources, { food: 40, sheep: 0, boar: 0, cattle: 0 })
      const player = state.players[0]!
      player.minorPlayed = []
      player.resources.wood = 1
      player.stableTiles = [{ row: 0, col: 4 }]
      player.stableAnimals = {}
      player.houseAnimals = {}
      player.fenceSegments = ['H-0-3', 'H-0-4', 'H-1-3', 'H-1-4', 'V-0-3', 'V-0-5'].map(edge => own(state, edge))
      player.pastures = [{ id: 'pasture-1', tiles: [{ row: 0, col: 3 }, { row: 0, col: 4 }], animalType: 'sheep', animalCount: 8 }]
      player.resources.sheep = 8
    } })
    succeeded(session.takeAction(0, 'fencing'))
    const fenced = succeeded(session.commitSelectionChoice(0, { edges: ['V-0-4'] }))
    expect(fenced.state.players[0]!.resources.sheep).toBe(8)
    expect(fenced.state.events.some(event => event.type === 'farm.animalDiscarded')).toBe(false)
    const zones = reorgZones(fenced)
    const byTile = (col: number) => fenced.state.players[0]!.pastures.find(entry => entry.tiles.some(tile => tile.col === col))!.id
    const houseZone = zones.find(zone => zone.zoneType === 'house')!.id
    // Discarding is the player's explicit choice in the reorganization.
    const accepted = succeeded(session.resolveChoice(0, 'confirm', { zones: assign(fenced, {
      [byTile(3)]: { sheep: 2 }, [byTile(4)]: { sheep: 4 }, [houseZone]: { sheep: 1 },
    }) }))
    expect(accepted.state.players[0]!.resources.sheep).toBe(7)
    expect(accepted.state.events.filter(event => event.type === 'farm.animalDiscarded'))
      .toEqual([expect.objectContaining({ animals: { sheep: 1 }, reason: 'noRoom' })])
  })

  it('counts each species of a mixed pasture for father requirements', () => {
    const session = setup({ pastureA: { sheep: 3, boar: 1 } })
    const state = session.state
    const player = state.players[0]!
    const satisfied = (requirement: Parameters<typeof isFatherRequirementSatisfied>[2]) =>
      session.withCtx(() => isFatherRequirementSatisfied(state, player, requirement))
    expect(satisfied({ type: 'animal-type-count-at-least', amount: 2 })).toBe(true)
    expect(satisfied({ type: 'same-animal-type-at-least', amount: 3 })).toBe(true)
    expect(satisfied({ type: 'animal-at-least', animal: 'boar', amount: 1 })).toBe(true)
    expect(satisfied({ type: 'same-animal-type-at-least', amount: 4 })).toBe(false)
  })

  it('restores a pre-change pending reorganization and accepts a mixed assignment as the next command', () => {
    const session = setup({ pastureA: { boar: 2 }, marketSheep: 2 })
    succeeded(session.takeAction(0, 'sheep-market'))
    const saved = JSON.parse(JSON.stringify(session.withCtx(() => serializeSessionSnapshot(session.state, session))))
    // A save written before per-species pasture counts has no `animalCounts` key.
    expect(Object.keys(saved.state.players[0].pastures[0]).sort()).toEqual(['animalCount', 'animalType', 'id', 'tiles'])
    const restored = loadTestCardImpls(new GameSession(rehydrateState(saved)), { [CARD]: mixedPastures })
    expect(restored.state.players[0]!.pastures[0]).toEqual({
      id: 'pasture-1', tiles: [{ row: 0, col: 4 }], animalType: 'boar', animalCount: 2,
    })
    const accepted = succeeded(restored.resolveChoice(0, 'confirm', {
      zones: assign(restored.getState(), { 'pasture-1': { sheep: 2, boar: 2 } }),
    }))
    expect(accepted.state.players[0]!.pastures[0]!.animalCounts).toEqual({ sheep: 2, boar: 2 })
  })
})

describe('pending animals count only what each holder may keep', () => {
  const withReserve = (animalCounts: Counts) => createWorkSession({
    seed: 4242,
    configure(state) {
      for (const player of state.players) Object.assign(player.resources, { food: 40, sheep: 0, boar: 0, cattle: 0 })
      const player = state.players[0]!
      player.minorPlayed = ['C011_WildlifeReserve']
      player.pastures = []
      player.fenceSegments = []
      player.houseAnimals = {}
      player.stableAnimals = {}
      player.cardStates.C011_WildlifeReserve = { extraData: { animalCounts } }
      Object.assign(player.resources, animalCounts)
    },
  })

  it('prompts when a card holder stores a composition its card rejects', () => {
    const response = succeeded(withReserve({ sheep: 2 }).takeAction(0, 'day-laborer'))
    expect(reorgZones(response).find(zone => zone.id === 'card:C011_WildlifeReserve')).toMatchObject({ animalCount: 1 })
    expect(response.state.players[0]!.resources.sheep).toBe(2)
  })

  it('does not prompt for a legal composition', () => {
    const response = succeeded(withReserve({ sheep: 1, boar: 1 }).takeAction(0, 'day-laborer'))
    expect(response.interaction.stateId === 'wait' && response.interaction.request.kind).not.toBe('animal-reorg')
    expect(response.state.players[0]!.resources).toMatchObject({ sheep: 1, boar: 1 })
  })
})
