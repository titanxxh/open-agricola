import { describe, expect, it } from 'vitest'
import { GameSession, type SessionResponse } from '../game/authoritative-session'
import type { GameState, InteractionFarmSelection, PlayerState } from '../../shared/contract/types'
import type { InitialStateOptions } from '../../shared/session/state-bootstrap'
import { serializeSessionSnapshot, rehydrateState } from '../../shared/session/serialization'
import { eventsToLogEntries } from '../../shared/events/log-mapper'
import { createWorkSession, forkSession } from './_helpers/session-fixtures'

const irrigationGame = (options: InitialStateOptions = {}, configure?: (state: GameState) => void) =>
  createWorkSession({ options: { enableIrrigation: true, ...options }, configure })

const moor: InitialStateOptions = {
  enableFarmersOfTheMoor: true,
  allowIncompleteFarmersOfTheMoorMinorDeal: true,
}

const player = (session: GameSession, seat = 0): PlayerState => session.state.players[seat]!

const canalRequest = (resp: SessionResponse): Extract<InteractionFarmSelection, { farmType: 'canal' }> => {
  expect(resp.ok, resp.error).toBe(true)
  if (resp.interaction.stateId !== 'wait' || resp.interaction.request.kind !== 'farm-select'
    || resp.interaction.request.farm.farmType !== 'canal') throw new Error('expected a canal selection')
  expect(resp.interaction.promptKey).toBe('ui.interactionCanalSelect')
  return resp.interaction.request.farm
}

describe.each([
  ['Irrigation alone', {}],
  ['Irrigation with Farmers of the Moor', moor],
])('canals: %s', (_, options) => {
  it('gives every player an empty canal network and the Irrigation space', () => {
    const session = irrigationGame(options)
    expect(session.state.enableIrrigation).toBe(true)
    expect(session.state.players.map(entry => entry.canals)).toEqual([[], []])
    expect(session.state.actionSpaces.some(space => space.id === 'irrigation')).toBe(true)
    expect(session.state.actionSpaces.some(space => space.id === 'trenching')).toBe(false)
  })

  it('builds connected canals for one wood each and gains one clay', () => {
    const session = irrigationGame(options, state => { state.players[0]!.resources.wood = 5 })
    const farm = canalRequest(session.takeAction(0, 'irrigation'))
    expect(farm.maxSelections).toBe(3)
    const done = session.commitSelectionChoice(0, { edges: ['H-1-4', 'H-1-3'] })
    expect(done.ok, done.error).toBe(true)
    expect(player(session).canals).toEqual(['H-1-4', 'H-1-3'])
    expect(player(session).resources).toMatchObject({ wood: 3, clay: 1 })
    expect(player(session, 1).canals).toEqual([])
    expect(session.state.events).toContainEqual(expect.objectContaining({
      type: 'farm.canalsBuilt', edges: ['H-1-4', 'H-1-3'], actorPlayerId: player(session).id,
    }))
    const details = eventsToLogEntries(session.state.events, { playerNames: {} })
      .filter(entry => entry.key === 'log.actionDetail')
    expect(details).toContainEqual(expect.objectContaining({
      params: expect.objectContaining({ detailParts: expect.objectContaining({ costs: { wood: 2 }, effects: { buildCanals: 2 } }) }),
    }))
  })

  it('limits the selection to the wood at hand and needs at least one canal', () => {
    const session = irrigationGame(options, state => { state.players[0]!.resources.wood = 1 })
    expect(canalRequest(session.takeAction(0, 'irrigation')).maxSelections).toBe(1)
    for (const edges of [[], ['H-1-4', 'H-2-4'], ['H-1-2'], ['V-0-5']]) {
      expect(session.commitSelectionChoice(0, { edges }).ok).toBe(false)
    }
    expect(player(session).canals).toEqual([])
    expect(player(session).resources.wood).toBe(1)
    expect(session.commitSelectionChoice(0, { edges: ['H-2-4'] }).ok).toBe(true)
    expect(player(session).canals).toEqual(['H-2-4'])
  })

  it('cannot be used without wood', () => {
    const session = irrigationGame(options, state => { state.players[0]!.resources.wood = 0 })
    expect(session.takeAction(0, 'irrigation').ok).toBe(false)
    expect(player(session).resources.clay).toBe(0)
  })

  it('cannot be used when the supply has no canal left', () => {
    const session = irrigationGame(options, state => {
      state.players[0]!.resources.wood = 5
      state.players[1]!.canals = Array.from({ length: 60 }, (_, index) => `H-${index}-0`)
    })
    expect(session.takeAction(0, 'irrigation').ok).toBe(false)
  })

  it('keeps canals and an open canal selection when a saved game is restored', () => {
    const session = irrigationGame(options, state => {
      state.players[0]!.resources.wood = 5
      state.players[1]!.canals = ['H-1-4']
    })
    canalRequest(session.takeAction(0, 'irrigation'))
    const fork = forkSession(session)
    canalRequest(fork.getState())
    expect(fork.commitSelectionChoice(0, { edges: ['H-2-4'] }).ok).toBe(true)
    expect(fork.state.players.map(entry => entry.canals)).toEqual([['H-2-4'], ['H-1-4']])
    const stored = rehydrateState(JSON.parse(JSON.stringify(fork.withCtx(() => serializeSessionSnapshot(fork.state, fork)))))
    expect(stored.state.enableIrrigation).toBe(true)
    expect(stored.state.players.map(entry => entry.canals)).toEqual([['H-2-4'], ['H-1-4']])
  })

  it('takes built canals back on undo', () => {
    const session = irrigationGame(options, state => { state.players[0]!.resources.wood = 5 })
    session.takeAction(0, 'irrigation')
    expect(session.commitSelectionChoice(0, { edges: ['H-1-4'] }).ok).toBe(true)
    expect(session.undoStep(0).ok).toBe(true)
    expect(player(session).canals).toEqual([])
    expect(player(session).resources).toMatchObject({ wood: 5, clay: 0 })
  })

  it('does not build a room behind a canal', () => {
    const session = irrigationGame(options, state => {
      const [first] = state.players
      first!.resources.wood = 10
      first!.resources.reed = 4
      if (first!.farmTerrain) first!.farmTerrain = []
      first!.canals = ['H-1-4', 'H-1-3', 'H-1-2', 'H-1-1', 'V-1-1']
    })
    const resp = session.takeAction(0, 'farm-expansion')
    expect(resp.ok, resp.error).toBe(true)
    const choice = session.state.players[0]!
    expect(choice.rooms).toBe(2)
    if (resp.interaction.stateId !== 'wait') throw new Error('expected an interaction')
    let farmResp: SessionResponse = resp
    if (resp.interaction.request.kind === 'choice') {
      const construct = resp.interaction.request.options.find(option => option.value.includes('construct') || option.labelKey === 'actions.construct.name')
      farmResp = session.resolveChoice(0, construct!.value)
    }
    if (farmResp.interaction.stateId !== 'wait' || farmResp.interaction.request.kind !== 'farm-select'
      || farmResp.interaction.request.farm.farmType !== 'room') throw new Error('expected a room selection')
    const keys = farmResp.interaction.request.farm.selectableTiles.map(tile => `${tile.row}-${tile.col}`)
    expect(keys).not.toContain('1-1')
    expect(keys).toEqual(expect.arrayContaining(['0-0', '2-1']))
    expect(session.commitSelectionChoice(0, { rooms: [{ row: 1, col: 1 }] }).ok).toBe(false)
    expect(session.commitSelectionChoice(0, { rooms: [{ row: 2, col: 1 }, { row: 1, col: 1 }] }).ok).toBe(false)
    expect(session.commitSelectionChoice(0, { rooms: [{ row: 2, col: 1 }] }).ok).toBe(true)
  })
})

describe('Trenching', () => {
  const fivePlayers: InitialStateOptions = { playerCount: 5 }

  it('builds one free canal and gains two food', () => {
    const session = irrigationGame(fivePlayers)
    const food = player(session).resources.food
    let resp = session.takeAction(0, 'trenching')
    if (resp.interaction.stateId === 'wait' && resp.interaction.request.kind === 'choice') {
      resp = session.resolveChoice(0, resp.interaction.request.options.find(option => option.value !== 'skip')!.value)
    }
    expect(canalRequest(resp).maxSelections).toBe(1)
    expect(session.commitSelectionChoice(0, { edges: ['H-3-4'] }).ok).toBe(true)
    expect(player(session).canals).toEqual(['H-3-4'])
    expect(player(session).resources).toMatchObject({ wood: 0, food: food + 2 })
  })

  it('gains two food without a canal', () => {
    const session = irrigationGame(fivePlayers, state => {
      state.players[1]!.canals = Array.from({ length: 60 }, (_, index) => `H-${index}-0`)
    })
    const food = player(session).resources.food
    expect(session.takeAction(0, 'trenching').ok).toBe(true)
    expect(player(session).canals).toEqual([])
    expect(player(session).resources.food).toBe(food + 2)
  })
})

it('leaves games without the variant unchanged', () => {
  const session = createWorkSession()
  expect(session.state.enableIrrigation).toBeUndefined()
  expect(session.state.players.every(entry => entry.canals === undefined)).toBe(true)
  expect(session.state.actionSpaces.some(space => ['irrigation', 'trenching'].includes(space.id))).toBe(false)
  expect(session.takeAction(0, 'irrigation').ok).toBe(false)
})
