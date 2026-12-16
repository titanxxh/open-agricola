import assert from 'node:assert/strict'
import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState } from '../../shared/contract/types'
import { setWorkersAtHome } from '../../shared/domain/player'
import { getCardStack, pushToCardStack } from '../../shared/cards/helpers/card-state'
import { createWorkSession, forkSession, revealRoundSpaces } from './_helpers/session-fixtures'
import { acceptCard, work } from './_helpers/standard-solo-cards'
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

const expectUnavailable = (response: SessionResponse, value: string) => {
  expect(getChoiceOptions(response).find(option => option.value === value)).toMatchObject({
    disabled: true, disabledReasonKey: 'ui.interactionTriggerUnavailable',
  })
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

const guestRoom = (withGrocer: boolean) => {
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
    if (withGrocer) {
      p0.occupationPlayed = ['A102_Grocer']
      pushToCardStack(p0, 'A102_Grocer', GROCER_GOODS.slice(0, -1))
    }
  } }))
  ok(session.takeAction(1, 'forest'))
  const interaction = session.getState().interaction
  assert.ok(interaction.stateId === 'wait' && interaction.request.kind === 'confirm-next-player')
  return { session, offer: ok(session.resolveChoice(interaction.playerIndex, 'confirm')) }
}

const openGuestRoomMenu = (branch: 'guest-room' | 'ordinary', withGrocer = false) => {
  const { session, offer } = guestRoom(withGrocer)
  const option = getChoiceOptions(offer).find(candidate => branch === 'guest-room'
    ? candidate.sourceCard === 'E022_GuestRoom'
    : candidate.labelKey === 'actions.place-farmer.name')
  assert.ok(option, JSON.stringify(getChoiceOptions(offer)))
  const menu = ok(session.resolveChoice(0, option.value))
  expect(promptKeyOf(menu)).toBe('ui.interactionPlaceFarmerExtra')
  const sow = getChoiceOptions(menu).find(candidate => candidate.value === 'grain-utilization')
  assert.ok(sow && !sow.disabled)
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
  expect(borrow.disabled).toBeFalsy()
  return { session, borrow: borrow.value }
}

const sleightBatch = (grocerTop?: 'wood' | 'grain') => {
  const session = track(createWorkSession({ seed: 7078, options: grocerTop ? {} : MOOR, configure: state => {
    clearPlayers(state)
    for (const player of state.players) player.farmTerrain = []
    const p0 = state.players[0]!
    p0.minorHand = ['E078_SleightofHand']
    p0.occupationPlayed = ['A098_StableArchitect', 'A133_Braggart', 'B098_OrganicFarmer']
    Object.assign(p0.resources, { wood: 2, clay: 1 })
    if (grocerTop) {
      p0.occupationPlayed[0] = 'A102_Grocer'
      pushToCardStack(p0, 'A102_Grocer', grocerTop === 'wood' ? GROCER_GOODS : GROCER_GOODS.slice(0, -1))
      Object.assign(p0.resources, { wood: 1, food: 1 })
    }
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

const grainField = (col: number) => ({ row: 0, col, stacks: [{ kind: 'grain' as const, remaining: 3 }] })
const origin = { row: 0, col: 0 }
const destination = { row: 0, col: 1 }
const otherField = { row: 0, col: 2 }

const expectTiles = (response: SessionResponse, positions: typeof origin[]) => {
  assert.ok(response.interaction.stateId === 'wait' && response.interaction.request.kind === 'selection')
  expect(response.interaction.request.selection).toMatchObject({ kind: 'farm-position', selectablePositions: positions })
}

const fieldSession = (secondSource: boolean) => track(createWorkSession({ seed: 2203, configure: state => {
  clearPlayers(state)
  const p0 = state.players[0]!
  p0.minorPlayed = ['C069_LandConsolidation', 'A071_ClearingSpade']
  p0.fields = [
    grainField(0),
    { ...destination, stacks: [] },
    ...(secondSource ? [grainField(2)] : []),
  ]
} }))

const landConsolidation = (secondSource = false) => {
  const session = fieldSession(secondSource)
  const request = ok(session.takeAnytimeAction(0, 'C69-land-consolidation-anytime'))
  expectTiles(request, secondSource ? [origin, otherField] : [origin])
  return session
}

const chooseSpadeSource = (session: GameSession) => {
  ok(session.takeAnytimeAction(0, 'A71-clearing-spade-anytime'))
  const target = ok(session.commitSelectionChoice(0, { positions: [origin] }))
  expectTiles(target, [destination])
}

const moveToDestination = (session: GameSession) => {
  const response = ok(session.commitSelectionChoice(0, { positions: [destination] }))
  expect(response.state.players[0]!.fields[0]!.stacks[0]?.remaining).toBe(2)
  return response
}

const undoStepRestores = (session: GameSession, steps = 1) => {
  let undone = session.getState()
  for (let step = 0; step < steps; step += 1) undone = ok(session.undoStep())
  expect(undone.interaction.stateId).toBe('wait')
  return undone
}

describe('#2218 returning to a pending prompt after an anytime action', () => {
  it('re-enables sowing after buying grain without spending the E022 payment again', () => {
    const session = openGuestRoomMenu('guest-room', true)
    const cooked = cookOnlyVegetable(session)
    expectUnavailable(cooked, 'grain-utilization')
    const bought = ok(session.takeAnytimeAction(0, 'A102-grocer-anytime'))
    const sow = getChoiceOptions(bought).filter(option => option.value === 'grain-utilization')
    expect(sow).toHaveLength(1)
    expect(sow[0]!.disabled).toBeFalsy()
    expect(sow[0]!.disabledReasonKey).toBeUndefined()
    expect(getCardStack(bought.state.players[0]!, 'E022_GuestRoom')).toEqual([])
    expect(bought.state.players[0]!.resources).toMatchObject({ food: 1, grain: 1 })
    ok(session.resolveChoice(0, 'grain-utilization'))
  })

  it('reads and restores an issued E078 request without recalculating it outside an anytime return', () => {
    const session = sleightBatch('wood')
    const before = session.getState().interaction
    assert.ok(before.stateId === 'wait')
    const edited = ok(session.devSetResources(0, { wood: 3 }))
    expect(edited.state.players[0]!.resources.wood).toBe(3)
    const restored = track(forkSession(session))
    expect(restored.getState().interaction).toMatchObject({ requestKey: before.requestKey, request: before.request })
    const bought = ok(restored.takeAnytimeAction(0, 'A102-grocer-anytime'))
    expect(bought.interaction).toMatchObject({ request: { discardAvailableByResource: { wood: 4 } } })
  })

  it('M054 disables borrowing if A102 spends the required food after plowing', () => {
    const session = track(work({ seed: 1293, round: 7, playerCount: 2, configure: state => {
      const p0 = state.players[0]!
      p0.minorPlayed = ['M054_AgriculturalImplement']
      p0.occupationPlayed = ['A102_Grocer']
      pushToCardStack(p0, 'A102_Grocer', GROCER_GOODS)
      p0.resources.food = 2
      const card = state.farmersOfTheMoor!.specialActionCards.find(entry => entry.actions.includes('hiring-fair'))!
      card.location = { kind: 'playerFaceUp', playerId: state.players[1]!.id }
    } }))
    ok(session.takeAction(0, 'farmland'))
    const plowed = ok(session.commitSelectionChoice(0, { tile: { row: 0, col: 2 } }))
    const menu = ok(acceptCard(session, plowed, 'M054_AgriculturalImplement'))
    const borrow = getChoiceOptions(menu).find(option => option.labelKey === 'moor.specialActions.hiring-fair')
    assert.ok(borrow && !borrow.disabled)
    const bought = ok(session.takeAnytimeAction(0, 'A102-grocer-anytime'))
    expect(bought.state.players[0]!.resources.food).toBe(1)
    expectUnavailable(bought, borrow.value)
  })

  it('resumes the chosen A071 source after restore and keeps only the other qualifying C069 field', () => {
    const session = landConsolidation(true)
    chooseSpadeSource(session)
    const restored = track(forkSession(session))
    expectTiles(restored.getState(), [destination])
    expectTiles(moveToDestination(restored), [otherField])
    const swapped = ok(restored.commitSelectionChoice(0, { positions: [otherField] }))
    expect(swapped.state.players[0]!.fields.map(field => field.stacks)).toEqual([
      [{ kind: 'grain', remaining: 2 }], [{ kind: 'grain', remaining: 1 }], [{ kind: 'vegetable', remaining: 1 }],
    ])
  })

  it('does not redirect an A071 move to another field when C069 changes its chosen source', () => {
    const session = fieldSession(true)
    chooseSpadeSource(session)
    ok(session.takeAnytimeAction(0, 'C69-land-consolidation-anytime'))
    const swapped = ok(session.commitSelectionChoice(0, { positions: [origin] }))
    expectTiles(swapped, [])
    failsUnchanged(session, () => session.commitSelectionChoice(0, { positions: [destination] }), 'invalid selection position')
    expectTiles(undoStepRestores(session), [origin, otherField])
  })

  it('E078 keeps the same request when A102 supplies grain', () => {
    const session = sleightBatch('grain')
    const before = session.getState().interaction
    assert.ok(before.stateId === 'wait')
    const bought = ok(session.takeAnytimeAction(0, 'A102-grocer-anytime'))
    expect(bought.state.players[0]!.resources.grain).toBe(1)
    assert.ok(bought.interaction.stateId === 'wait')
    expect(bought.interaction.requestKey).toBe(before.requestKey)
    expect(bought.interaction.request).toEqual(before.request)
  })

  it('E078 accepts both wood after buying the second one with A102', () => {
    const session = sleightBatch('wood')
    expect(session.getState().interaction).toMatchObject({ request: { discardAvailableByResource: { wood: 1 } } })
    const bought = ok(session.takeAnytimeAction(0, 'A102-grocer-anytime'))
    expect(bought.state.players[0]!.resources.wood).toBe(2)
    expect(bought.interaction).toMatchObject({ request: { discardAvailableByResource: { wood: 2 } } })
    expect(ok(session.commitSelectionChoice(0, SLEIGHT_BATCH)).state.players[0]!.resources).toMatchObject({ wood: 0, stone: 2 })
  })
})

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
    expectUnavailable(cookOnlyVegetable(session), 'grain-utilization')
    failsUnchanged(session, () => session.resolveChoice(0, 'grain-utilization'), 'choice disabled')
    const placed = ok(session.resolveChoice(0, 'day-laborer'))
    expect(placed.state.actionSpaces.find(space => space.id === 'day-laborer')?.takenBy).toEqual([expect.objectContaining({ playerId: placed.state.players[0]!.id })])
  })

  it('ordinary placement beside E022_GuestRoom after cooking pops no frame', () => {
    const session = openGuestRoomMenu('ordinary')
    expectUnavailable(cookOnlyVegetable(session), 'grain-utilization')
    failsUnchanged(session, () => session.resolveChoice(0, 'grain-utilization'), 'choice disabled')
    const placed = ok(session.resolveChoice(0, 'day-laborer'))
    expect(placed.state.actionSpaces.find(space => space.id === 'day-laborer')?.takenBy).toEqual([expect.objectContaining({ playerId: placed.state.players[0]!.id })])
  })

  it('M057_Taps borrow after an A102_Grocer purchase no longer soft-locks the round', () => {
    const { session, borrow } = tapsMenu()
    const bought = ok(session.takeAnytimeAction(0, 'A102-grocer-anytime'))
    expect(bought.state.players[0]!.resources.food).toBe(1)
    expectUnavailable(bought, borrow)
    failsUnchanged(session, () => session.resolveChoice(0, borrow), 'choice disabled')
    expect(undoStepRestores(session).state.players[0]!.resources.food).toBe(2)
    const borrowed = ok(session.resolveChoice(0, borrow))
    expect(borrowed.state.players[0]!.resources.food).toBe(1)
  })

  it('E078_SleightofHand batch after converting wood to fuel', () => {
    const session = sleightBatch()
    const converted = convertOneWoodToFuel(session)
    expect(converted.interaction).toMatchObject({ request: { discardAvailableByResource: { wood: 1, clay: 1 } } })
    failsUnchanged(session, () => session.commitSelectionChoice(0, SLEIGHT_BATCH), 'resource-batch.error.invalid-discard-wood')
    expect(undoStepRestores(session, 2).state.players[0]!.resources).toMatchObject({ wood: 2, fuel: 0 })
    expect(ok(session.commitSelectionChoice(0, SLEIGHT_BATCH)).state.players[0]!.resources).toMatchObject({ wood: 0, stone: 2 })
  })

  it('C069_LandConsolidation field after A071_ClearingSpade moved grain away', () => {
    const session = landConsolidation()
    chooseSpadeSource(session)
    expectTiles(moveToDestination(session), [])
    failsUnchanged(session, () => session.commitSelectionChoice(0, { positions: [origin] }), 'invalid selection position')
    const undone = undoStepRestores(session)
    expect(undone.state.players[0]!.fields[0]!.stacks[0]?.remaining).toBe(3)
    expectTiles(undone, [destination])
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
      revealRoundSpaces(state, 'house-redevelopment')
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
