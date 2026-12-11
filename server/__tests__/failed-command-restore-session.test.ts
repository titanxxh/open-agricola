import assert from 'node:assert/strict'
import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState } from '../../shared/contract/types'
import { setWorkersAtHome } from '../../shared/domain/player'
import { pushToCardStack } from '../../shared/cards/helpers/card-state'
import { createWorkSession } from './_helpers/session-fixtures'
import { assertRejectedUnchanged, getChoiceOptions } from './_helpers/session-assertions'

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const MOOR = { playerCount: 2, enableFarmersOfTheMoor: true, allowIncompleteFarmersOfTheMoorMinorDeal: true }
const GROCER_GOODS = ['vegetable', 'reed', 'clay', 'vegetable', 'stone', 'reed', 'grain', 'wood']
const TAPS_CARD = 'moor-special-1-2-market-work'
const STALE_FENCES = ['H-0-1', 'H-1-1', 'V-0-1', 'V-0-2']

const ok = (response: SessionResponse): SessionResponse => {
  assert.equal(response.ok, true, response.error)
  return response
}

const promptKeyOf = (response: SessionResponse) =>
  response.interaction.stateId === 'wait' ? response.interaction.promptKey : response.interaction.stateId

const kindOf = (response: SessionResponse) =>
  response.interaction.stateId === 'wait' ? response.interaction.request.kind : response.interaction.stateId

const clearPlayers = (state: GameState) => {
  state.round = 5
  state.currentPlayerIndex = 0
  for (const space of state.actionSpaces) space.takenBy = []
  for (const player of state.players) {
    for (const resource of Object.keys(player.resources)) Reflect.set(player.resources, resource, 0)
    player.minorHand = ['__test_placeholder__']
    player.occupationHand = ['__test_placeholder__']
    player.minorPlayed = []
    player.occupationPlayed = []
    player.improvements = []
    player.cardStates = {}
    setWorkersAtHome(state, player, 2)
  }
}

const track = (session: GameSession) => {
  sessions.push(session)
  return session
}

const failsUnchanged = (session: GameSession, command: () => SessionResponse, error: string): SessionResponse => {
  const before = session.getState()
  const response = assertRejectedUnchanged(session, command)
  expect(response.error).toBe(error)
  expect(response.durableTransition).toBeUndefined()
  expect(response.historyLength).toBe(before.historyLength)
  expect(session.getState().interaction).toEqual(before.interaction)
  return response
}

const convertOneWoodToFuel = (session: GameSession) => {
  const menu = ok(session.takeAnytimeAction(0, 'exchange'))
  const trade = getChoiceOptions(menu).find(option => option.value.startsWith('trade:') && option.sourceCard === '__basic__')
  assert.ok(trade, JSON.stringify(getChoiceOptions(menu)))
  return ok(session.resolveChoice(0, `bulk:${trade.value.split(':')[1]}=1`))
}

const cookOnlyVegetable = (session: GameSession) => {
  const menu = ok(session.takeAnytimeAction(0, 'exchange'))
  const recipe = getChoiceOptions(menu).find(option => option.sourceCard === 'Major_Fireplace1' && option.value.startsWith('trade:'))
  assert.ok(recipe, JSON.stringify(getChoiceOptions(menu)))
  const cooked = ok(session.resolveChoice(0, recipe.value))
  expect(cooked.state.players[0]!.resources).toMatchObject({ vegetable: 0, food: 2 })
  return cooked
}

const moorFencing = () => {
  const session = track(createWorkSession({ seed: 2203, options: MOOR, configure: state => {
    clearPlayers(state)
    for (const player of state.players) player.farmTerrain = []
    state.players[0]!.resources.wood = 4
  } }))
  expect(promptKeyOf(ok(session.takeAction(0, 'fencing')))).toBe('ui.interactionFenceSelect')
  return session
}

const guestRoom = () => {
  const session = track(createWorkSession({ seed: 2203, configure: state => {
    clearPlayers(state)
    state.currentPlayerIndex = 1
    const p0 = state.players[0]!
    p0.resources.vegetable = 1
    p0.improvements = ['Major_Fireplace1']
    state.availableMajorImprovements = state.availableMajorImprovements.filter(id => id !== 'Major_Fireplace1')
    p0.fields = [{ row: 0, col: 0, stacks: [] }] as never
    p0.minorPlayed = ['E022_GuestRoom']
    pushToCardStack(p0, 'E022_GuestRoom', ['food'])
  } }))
  ok(session.takeAction(1, 'forest'))
  const interaction = session.getState().interaction
  assert.ok(interaction.stateId === 'wait' && interaction.request.kind === 'confirm-next-player')
  return { session, offer: ok(session.resolveChoice(interaction.playerIndex, 'confirm')) }
}

const openGuestRoomMenu = (branch: 'guest-room' | 'ordinary') => {
  const { session, offer } = guestRoom()
  const option = getChoiceOptions(offer).find(candidate => branch === 'guest-room'
    ? candidate.sourceCard === 'E022_GuestRoom'
    : candidate.labelKey === 'actions.place-farmer.name')
  assert.ok(option, JSON.stringify(getChoiceOptions(offer)))
  const menu = ok(session.resolveChoice(0, option.value))
  expect(promptKeyOf(menu)).toBe('ui.interactionPlaceFarmerExtra')
  expect(getChoiceOptions(menu).map(candidate => candidate.value)).toContain('grain-utilization')
  return session
}

const confirmTurn = (session: GameSession) => {
  const interaction = session.getState().interaction
  assert.ok(interaction.stateId === 'wait' && interaction.request.kind === 'confirm-next-player', JSON.stringify(interaction))
  return ok(session.resolveChoice(interaction.playerIndex, 'confirm'))
}

const tapsMenu = () => {
  const session = track(createWorkSession({ seed: 57057, options: MOOR, configure: state => {
    clearPlayers(state)
    state.round = 8
    const p0 = state.players[0]!
    p0.minorPlayed = ['M057_Taps']
    p0.occupationPlayed = ['A102_Grocer']
    pushToCardStack(p0, 'A102_Grocer', GROCER_GOODS)
    p0.resources.food = 2
  } }))
  ok(session.takeAction(0, 'forest'))
  confirmTurn(session)
  ok(session.takeSpecialAction(1, TAPS_CARD, 'hiring-fair'))
  confirmTurn(session)
  ok(session.takeAction(0, 'clay-pit'))
  confirmTurn(session)
  ok(session.takeAction(1, 'reed-bank'))
  const menu = confirmTurn(session)
  expect(menu.interaction).toMatchObject({ stateId: 'wait', playerIndex: 0 })
  const borrow = getChoiceOptions(menu).find(option => option.labelKey === 'moor.specialActions.hiring-fair')
  assert.ok(borrow, JSON.stringify(getChoiceOptions(menu)))
  return { session, borrow: borrow.value }
}

const sleightBatch = () => {
  const session = track(createWorkSession({ seed: 7078, options: MOOR, configure: state => {
    clearPlayers(state)
    for (const player of state.players) player.farmTerrain = []
    const p0 = state.players[0]!
    p0.minorHand = ['E078_SleightofHand']
    p0.occupationPlayed = ['A098_StableArchitect', 'A133_Braggart', 'B098_OrganicFarmer']
    Object.assign(p0.resources, { wood: 2, clay: 1 })
  } }))
  let response = ok(session.takeAction(0, 'meeting-place'))
  for (let step = 0; step < 5 && kindOf(response) !== 'resource-batch-exchange-select'; step += 1) {
    const options = getChoiceOptions(response)
    const next = options.find(option => option.value.endsWith('E078_SleightofHand'))
      ?? options.find(option => option.value !== '__skip__' && option.value !== 'cancel')
    assert.ok(next && response.interaction.stateId === 'wait', JSON.stringify(response.interaction))
    response = ok(session.resolveChoice(response.interaction.playerIndex, next.value))
  }
  expect(kindOf(response)).toBe('resource-batch-exchange-select')
  return session
}

const SLEIGHT_BATCH = { resourceBatchExchange: { discard: { wood: 2 }, receive: { stone: 2 } } }

const landConsolidation = () => {
  const session = track(createWorkSession({ seed: 2203, configure: state => {
    clearPlayers(state)
    const p0 = state.players[0]!
    p0.minorPlayed = ['C069_LandConsolidation', 'A071_ClearingSpade']
    p0.fields = [
      { row: 0, col: 0, stacks: [{ kind: 'grain', remaining: 3 }] },
      { row: 0, col: 1, stacks: [] },
    ] as never
  } }))
  expect(kindOf(ok(session.takeAnytimeAction(0, 'C69-land-consolidation-anytime')))).toBe('selection')
  return session
}

const moveOneGrainWithClearingSpade = (session: GameSession) => {
  ok(session.takeAnytimeAction(0, 'A71-clearing-spade-anytime'))
  let response = ok(session.commitSelectionChoice(0, { positions: [{ row: 0, col: 0 }] }))
  if (promptKeyOf(response) === 'ui.interactionSelection' && JSON.stringify(response.interaction).includes('"col":1') &&
    !JSON.stringify(response.interaction).includes('"col":0')) {
    response = ok(session.commitSelectionChoice(0, { positions: [{ row: 0, col: 1 }] }))
  }
  expect(JSON.stringify(response.state.players[0]!.fields)).toContain('"remaining":2')
  expect(kindOf(response)).toBe('selection')
  return response
}

const undoStepRestores = (session: GameSession, steps = 1) => {
  let undone = session.getState()
  for (let step = 0; step < steps; step += 1) undone = ok(session.undoStep())
  expect(undone.interaction.stateId).toBe('wait')
  return undone
}

describe('#2203 a failed answer leaves the game unchanged', () => {
  it('Moor fencing after converting wood to fuel', () => {
    const session = moorFencing()
    convertOneWoodToFuel(session)
    failsUnchanged(session, () => session.commitSelectionChoice(0, { edges: STALE_FENCES }), 'log.buildRoomFail')
    expect(undoStepRestores(session, 2).state.players[0]!.resources).toMatchObject({ wood: 4, fuel: 0 })
    const fenced = ok(session.commitSelectionChoice(0, { edges: STALE_FENCES }))
    expect(fenced.state.players[0]!.resources.wood).toBe(0)
  })

  it('E022_GuestRoom extra-turn placement after cooking blocks nothing', () => {
    const session = openGuestRoomMenu('guest-room')
    cookOnlyVegetable(session)
    failsUnchanged(session, () => session.resolveChoice(0, 'grain-utilization'), 'log.placeFarmerFail')
    const placed = ok(session.resolveChoice(0, 'day-laborer'))
    expect(placed.state.actionSpaces.find(space => space.id === 'day-laborer')?.takenBy).toEqual([expect.objectContaining({ playerId: placed.state.players[0]!.id })])
  })

  it('ordinary placement beside E022_GuestRoom after cooking pops no frame', () => {
    const session = openGuestRoomMenu('ordinary')
    cookOnlyVegetable(session)
    failsUnchanged(session, () => session.resolveChoice(0, 'grain-utilization'), 'log.placeFarmerFail')
    const placed = ok(session.resolveChoice(0, 'day-laborer'))
    expect(placed.state.actionSpaces.find(space => space.id === 'day-laborer')?.takenBy).toEqual([expect.objectContaining({ playerId: placed.state.players[0]!.id })])
  })

  it('M057_Taps borrow after an A102_Grocer purchase no longer soft-locks the round', () => {
    const { session, borrow } = tapsMenu()
    expect(ok(session.takeAnytimeAction(0, 'A102-grocer-anytime')).state.players[0]!.resources.food).toBe(1)
    failsUnchanged(session, () => session.resolveChoice(0, borrow), 'not enough food')
    expect(undoStepRestores(session).state.players[0]!.resources.food).toBe(2)
    const borrowed = ok(session.resolveChoice(0, borrow))
    expect(borrowed.state.players[0]!.resources.food).toBe(1)
  })

  it('E078_SleightofHand batch after converting wood to fuel', () => {
    const session = sleightBatch()
    convertOneWoodToFuel(session)
    failsUnchanged(session, () => session.commitSelectionChoice(0, SLEIGHT_BATCH), 'exchange.batch.not-enough')
    expect(undoStepRestores(session, 2).state.players[0]!.resources).toMatchObject({ wood: 2, fuel: 0 })
    expect(ok(session.commitSelectionChoice(0, SLEIGHT_BATCH)).state.players[0]!.resources).toMatchObject({ wood: 0, stone: 2 })
  })

  it('C069_LandConsolidation field after A071_ClearingSpade moved grain away', () => {
    const session = landConsolidation()
    moveOneGrainWithClearingSpade(session)
    failsUnchanged(session, () => session.commitSelectionChoice(0, { positions: [{ row: 0, col: 0 }] }), 'log.actionFail')
    const undone = undoStepRestores(session)
    expect(JSON.stringify(undone.state.players[0]!.fields)).not.toContain('"remaining":2')
  })
})

describe('#2203 not triggered: answers without the anytime spend and designed blocks', () => {
  it('Moor fencing completes', () => {
    const session = moorFencing()
    expect(ok(session.commitSelectionChoice(0, { edges: STALE_FENCES })).state.players[0]!.resources.wood).toBe(0)
  })

  it('E022_GuestRoom placements on Grain Utilization complete', () => {
    for (const branch of ['guest-room', 'ordinary'] as const) {
      const session = openGuestRoomMenu(branch)
      const placed = ok(session.resolveChoice(0, 'grain-utilization'))
      expect(placed.state.actionSpaces.find(space => space.id === 'grain-utilization')?.takenBy).toEqual([expect.objectContaining({ playerId: placed.state.players[0]!.id })])
    }
  })

  it('M057_Taps borrow completes', () => {
    const { session, borrow } = tapsMenu()
    expect(ok(session.resolveChoice(0, borrow)).state.players[0]!.resources.food).toBe(1)
  })

  it('E078_SleightofHand batch completes', () => {
    const session = sleightBatch()
    expect(ok(session.commitSelectionChoice(0, SLEIGHT_BATCH)).state.players[0]!.resources).toMatchObject({ wood: 0, stone: 2 })
  })

  it('C069_LandConsolidation field completes', () => {
    const session = landConsolidation()
    ok(session.commitSelectionChoice(0, { positions: [{ row: 0, col: 0 }] }))
  })

  it('D014_HammerCrusher designed block still returns ok and engine-blocked', () => {
    const session = track(createWorkSession({ seed: 7, configure: state => {
      state.round = 6
      state.currentPlayerIndex = 0
      const actor = state.players[0]!
      actor.houseType = 'clay'
      actor.rooms = 2
      actor.roomTiles = [{ row: 1, col: 0 }, { row: 2, col: 0 }]
      Object.assign(actor.resources, { clay: 3, reed: 1, stone: 3 })
      actor.minorPlayed.push('D014_HammerCrusher')
      setWorkersAtHome(state, actor, 2)
    } }))
    const construct = getChoiceOptions(ok(session.takeAction(0, 'house-redevelopment'))).find(option => option.value !== '__skip__')
    assert.ok(construct)
    const rooms = ok(session.resolveChoice(0, construct.value))
    assert.ok(rooms.interaction.stateId === 'wait' && rooms.interaction.request.kind === 'farm-select')
    const blocked = ok(session.commitSelectionChoice(0, { rooms: [rooms.interaction.request.farm.selectableTiles[0]!] }))
    expect(kindOf(blocked)).toBe('engine-blocked')
    expect(blocked.interaction.allowedCommands).toEqual(['undoStep', 'undoAction'])
    expect(blocked.state.players[0]).toMatchObject({ houseType: 'clay', rooms: 3 })
  })
})
