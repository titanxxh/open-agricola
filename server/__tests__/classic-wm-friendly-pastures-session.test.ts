import { afterEach, describe, expect, it } from 'vitest'
import { CWM084_FriendlyPastures } from '../../shared/cards/classic/CWM/CWM084_FriendlyPastures'
import { CWM042_Remodeler } from '../../shared/cards/classic/CWM/CWM042_Remodeler'
import type { GameState, InteractionAnimalReorgZone, Pasture } from '../../shared/contract/types'
import { rehydrateState, serializeSessionSnapshot } from '../../shared/session/serialization'
import { GameSession, type SessionResponse } from '../game/authoritative-session'
import { playMinor, sessionOptions } from './_helpers/batch07-card-play'
import { assertRejectedUnchanged } from './_helpers/session-assertions'
import { createWorkSession } from './_helpers/session-fixtures'

const CARD = CWM084_FriendlyPastures.meta.id
const REMODELER = CWM042_Remodeler.meta.id
const FILLER = '__test_placeholder__'
type Counts = Partial<Record<'sheep' | 'boar' | 'cattle', number>>

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach((session) => session.dispose()))

const cellEdges = (row: number, col: number) => [`H-${row}-${col}`, `H-${row + 1}-${col}`, `V-${row}-${col}`, `V-${row}-${col + 1}`]
const pastureOf = (id: string, tiles: Pasture['tiles'], counts: Counts): Pasture => {
  const types = Object.entries(counts).filter(([, count]) => (count ?? 0) > 0)
  return {
    id, tiles,
    animalType: types.length === 1 ? types[0]![0] as 'sheep' : null,
    animalCount: types.reduce((sum, [, count]) => sum + (count ?? 0), 0),
    ...(types.length > 1 ? { animalCounts: counts } : {}),
  }
}

/**
 * Pasture A covers 0-3 and 0-4 with one stable at 0-4 (capacity 8); pasture B
 * covers 2-4 without a stable (capacity 2). The rooms are 1-0 and 2-0.
 */
function setup(configure: (state: GameState) => void = () => {}, pastureA: Counts = {}) {
  const session = createWorkSession({
    seed: 84,
    configure(state) {
      state.round = 5
      for (const player of state.players) {
        player.minorHand = [FILLER]
        player.occupationHand = [FILLER]
        Object.assign(player.resources, { wood: 0, clay: 0, reed: 0, food: 20, sheep: 0, boar: 0, cattle: 0 })
      }
      const player = state.players[0]!
      player.minorPlayed = [CARD]
      player.stableTiles = [{ row: 0, col: 4 }]
      player.stableAnimals = {}
      player.houseAnimals = {}
      player.fenceSegments = ['H-0-3', 'H-0-4', 'H-1-3', 'H-1-4', 'V-0-3', 'V-0-5', ...cellEdges(2, 4)]
        .map(edge => ({ edge, type: 'fence' as const, source: { kind: 'own' as const, ownerPlayerId: player.id } }))
      player.pastures = [
        pastureOf('pasture-1', [{ row: 0, col: 3 }, { row: 0, col: 4 }], pastureA),
        pastureOf('pasture-2', [{ row: 2, col: 4 }], {}),
      ]
      Object.assign(player.resources, pastureA)
      configure(state)
    },
  })
  sessions.push(session)
  return session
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
function assign(response: SessionResponse, byZone: Record<string, Counts>) {
  return reorgZones(response).map(({ animalCounts: _counts, ...zone }) => {
    const counts = byZone[zone.id] ?? {}
    const types = Object.entries(counts).filter(([, count]) => (count ?? 0) > 0)
    return {
      ...zone,
      animalType: types.length === 1 ? types[0]![0] : null,
      animalCount: types.reduce((sum, [, count]) => sum + (count ?? 0), 0),
      ...(types.length > 1 ? { animalCounts: counts } : {}),
    }
  })
}
const score = (response: SessionResponse, key: string) =>
  response.scores[0]!.categories.find(category => category.key === key)?.total ?? 0

describe('CWM084_FriendlyPastures session', () => {
  it('is played for 2 wood and scores its printed point', () => {
    const session = setup((state) => {
      const player = state.players[0]!
      player.minorPlayed = []
      player.minorHand = [CARD]
      player.resources.wood = 2
    })
    const before = score(session.getState(), 'cards')
    const played = playMinor(session, CARD)
    expect(played.ok, played.error).toBe(true)
    expect(played.state.players[0]!.minorPlayed).toContain(CARD)
    expect(played.state.players[0]!.resources.wood).toBe(0)
    expect(score(played, 'cards') - before).toBe(1)
  })

  it('lets only a pasture with a stable hold two species, within its capacity', () => {
    let session = setup((state) => {
      state.actionSpaces.find(space => space.id === 'sheep-market')!.resources.sheep = 3
      state.players[0]!.resources.cattle = 2
      state.players[0]!.houseAnimals = { '2-0': 'cattle' }
    }, { boar: 4, cattle: 1 })
    const pending = succeeded(session.takeAction(0, 'sheep-market'))
    expect(reorgZones(pending).find(zone => zone.id === 'pasture-1')).toMatchObject({ capacity: 8, allowedAnimalType: null, maxAnimalTypes: 2 })
    expect(reorgZones(pending).find(zone => zone.id === 'pasture-2')!.maxAnimalTypes).toBeUndefined()

    for (const restored of [false, true]) {
      if (restored) {
        const saved = session.withCtx(() => serializeSessionSnapshot(session.state, session))
        session = new GameSession(rehydrateState(JSON.parse(JSON.stringify(saved))))
        sessions.push(session)
      }
      const current = session.getState()
      for (const byZone of [
        // a third species in the stabled pasture
        { 'pasture-1': { sheep: 3, boar: 4, cattle: 1 }, 'house:2-0': { cattle: 1 } },
        // two species without a stable
        { 'pasture-1': { boar: 4, cattle: 1 }, 'pasture-2': { sheep: 1, cattle: 1 }, 'house:2-0': { sheep: 1 } },
        // shared capacity: 9 animals in a pasture for 8
        { 'pasture-1': { sheep: 3, boar: 4, cattle: 2 } },
      ] as Record<string, Counts>[]) {
        assertRejectedUnchanged(session, () => session.resolveChoice(0, 'confirm', { zones: assign(current, byZone) }))
      }
    }

    const accepted = succeeded(session.resolveChoice(0, 'confirm', { zones: assign(session.getState(), {
      'pasture-1': { sheep: 3, boar: 4 }, 'pasture-2': { cattle: 1 }, 'house:2-0': { cattle: 1 },
    }) }))
    const player = accepted.state.players[0]!
    expect(player.pastures[0]).toMatchObject({ animalType: null, animalCount: 7, animalCounts: { sheep: 3, boar: 4 } })
    expect(player.pastures[1]).toMatchObject({ animalType: 'cattle', animalCount: 1 })
    expect(player.resources).toMatchObject({ sheep: 3, boar: 4, cattle: 2 })
    expect(accepted.state.events.some(event => event.type === 'farm.animalDiscarded')).toBe(false)
    expect(score(accepted, 'sheeps')).toBe(1)
    expect(score(accepted, 'boars')).toBe(2)
  })

  it('asks to reorganize when the stable of a mixed pasture is returned, keeping every animal until then', () => {
    const session = setup((state) => {
      state.roundActionOrder[0] = 'house-redevelopment'
      const player = state.players[0]!
      player.occupationPlayed = [REMODELER]
      Object.assign(player.resources, { clay: 3, reed: 1 })
    }, { sheep: 2, boar: 2 })
    let response = succeeded(session.takeAction(0, 'house-redevelopment'))
    const select = sessionOptions(response).find(option => option.labelKey === 'actions.selection.name')
    expect(select, JSON.stringify(response.interaction)).toBeDefined()
    response = succeeded(session.resolveChoice(0, select!.value))
    response = succeeded(session.commitSelectionChoice(0, { positions: ['0-4'] }))
    response = succeeded(session.commitSelectionChoice(0, { rooms: [{ row: 0, col: 0 }] }))
    for (let step = 0; step < 6; step++) {
      const options = sessionOptions(response).filter(option => !option.disabled)
      if (options.length !== 1 || options[0]!.labelKey !== 'actions.pay.name') break
      response = succeeded(session.resolveChoice(0, options[0]!.value))
    }
    expect(response.state.players[0]!.stableTiles).toEqual([])
    // Capacity 4 still holds the 4 animals; only the second species lost its permission.
    const zone = reorgZones(response).find(entry => entry.id === 'pasture-1')!
    expect(zone).toMatchObject({ capacity: 4 })
    expect(zone.allowedAnimalType).toBeUndefined()
    expect(response.state.players[0]!.resources).toMatchObject({ sheep: 2, boar: 2 })

    const accepted = succeeded(session.resolveChoice(0, 'confirm', { zones: assign(response, {
      'pasture-1': { boar: 2 }, 'pasture-2': { sheep: 2 },
    }) }))
    expect(accepted.state.players[0]!.pastures[0]).toMatchObject({ animalType: 'boar', animalCount: 2 })
    expect(accepted.state.players[0]!.pastures[0]!.animalCounts).toBeUndefined()
    expect(accepted.state.players[0]!.resources).toMatchObject({ sheep: 2, boar: 2 })
  })
})

describe('CWM084_FriendlyPastures when a fence divides a mixed pasture', () => {
  it('keeps every animal and lets the player rebuild the mix in the stabled part', () => {
    const session = setup((state) => {
      state.players[0]!.resources.wood = 1
    }, { sheep: 3, boar: 3 })
    succeeded(session.takeAction(0, 'fencing'))
    const fenced = succeeded(session.commitSelectionChoice(0, { edges: ['V-0-4'] }))
    expect(fenced.state.players[0]!.resources).toMatchObject({ sheep: 3, boar: 3 })
    expect(fenced.state.events.some(event => event.type === 'farm.animalDiscarded')).toBe(false)
    const pastureAt = (col: number, row = 0) => fenced.state.players[0]!.pastures
      .find(entry => entry.tiles.some(tile => tile.row === row && tile.col === col))!.id
    expect(reorgZones(fenced).find(zone => zone.id === pastureAt(4))).toMatchObject({ capacity: 4, allowedAnimalType: null })

    const accepted = succeeded(session.resolveChoice(0, 'confirm', { zones: assign(fenced, {
      [pastureAt(3)]: { sheep: 2 }, [pastureAt(4)]: { sheep: 1, boar: 3 },
    }) }))
    const player = accepted.state.players[0]!
    expect(player.pastures.find(entry => entry.id === pastureAt(4))).toMatchObject({ animalCounts: { sheep: 1, boar: 3 } })
    expect(player.resources).toMatchObject({ sheep: 3, boar: 3 })
    expect(accepted.state.events.some(event => event.type === 'farm.animalDiscarded')).toBe(false)
  })
})
