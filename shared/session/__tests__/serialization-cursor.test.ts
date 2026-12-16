import { describe, expect, it } from 'vitest'
import { GameSession } from '../../../server/game/authoritative-session'
import { setWorkersAtHome } from '../../domain/player'
import { rehydrateState, serializeSessionSnapshot } from '../serialization'
import { stabilizeRandomHands } from '../../../server/__tests__/_helpers/stabilize-random-hands'
import { revealRoundSpaces } from '../../../server/__tests__/_helpers/session-fixtures'

describe('serialization cursor round-trip', () => {
  const restoredChoiceSession = (
    options: { value: string; labelKey: string }[],
    promptKey = 'ui.cursorTestChoice',
    actionContext?: Record<string, unknown>,
  ) => {
    const session = new GameSession()
    stabilizeRandomHands(session.state.players)
    const state = session.getState().state
    state.players = state.players.slice(0, 2)
    state.currentPlayerIndex = 0
    state.round = 1
    state.roundPhase = 'work'

    const flow = { type: 'leaf' as const, actionId: 'gain', params: { wood: 1 } }
    const nodeId = 'action-gain-0'
    const serialized = serializeSessionSnapshot(state, session)
    serialized.sessionCursor.engineStackCursor = {
      frames: [{
        source: { kind: 'flow', flow },
        engineSnapshot: {
          nodeStates: [{ id: nodeId, state: 'ready' }],
          pendingData: [{
            nodeId,
            pending: {
              hostNodeId: nodeId,
              request: { kind: 'choice', options },
              choices: options,
              promptKey,
              pendingActionId: 'gain',
              effectiveOwnerPlayerId: state.players[0]!.id,
              ...(actionContext ? { contextSnapshot: { actionContext } } : {}),
            },
          }],
          compositeEmit: null,
        },
        ownerPlayerIndex: 0,
        spaceId: 'day-laborer',
        stageResume: null,
        deferredPlayerSwitch: null,
        reason: 'top-level',
      }],
    }

    return new GameSession(rehydrateState(JSON.parse(JSON.stringify(serialized))))
  }

  it('restored one-option ActionNode pending envelope remains pending', () => {
    const session = new GameSession()
    stabilizeRandomHands(session.state.players)
    const state = session.getState().state
    state.players = state.players.slice(0, 2)
    state.currentPlayerIndex = 0
    state.round = 1
    state.roundPhase = 'work'
    state.players[0]!.resources.wood = 0

    const flow = { type: 'leaf' as const, actionId: 'gain', params: { wood: 1 } }
    const nodeId = 'action-gain-0'
    const serialized = serializeSessionSnapshot(state, session)
    serialized.sessionCursor.engineStackCursor = {
      frames: [{
        source: { kind: 'flow', flow },
        engineSnapshot: {
          nodeStates: [{ id: nodeId, state: 'ready' }],
          pendingData: [{
            nodeId,
            pending: {
              hostNodeId: nodeId,
              request: {
                kind: 'choice',
                options: [{ value: 'confirm', labelKey: 'ui.cursorTestConfirm' }],
              },
              choices: [{ value: 'confirm', labelKey: 'ui.cursorTestConfirm' }],
              promptKey: 'ui.interactionOptionalAction',
              promptParams: { source: 'pendingData' },
              sourceCard: 'T7_SourceCard',
              pendingActionId: 'gain',
              contextSnapshot: { params: { wood: 1 } },
              syntheticKind: 'interaction-only',
            },
          }],
          compositeEmit: null,
        },
        ownerPlayerIndex: 0,
        spaceId: 'day-laborer',
        stageResume: null,
        deferredPlayerSwitch: null,
        reason: 'top-level',
      }],
    }

    const restored = new GameSession(rehydrateState(JSON.parse(JSON.stringify(serialized))))
    const restoredEnvelope = restored.getEngineStack().peekPendingEnvelope()
    expect(restoredEnvelope?.request.kind).toBe('choice')
    expect(restoredEnvelope?.hostNodeId).toBe(nodeId)
    expect(restoredEnvelope?.promptParams).toEqual({ source: 'pendingData' })
    expect(restoredEnvelope?.sourceCard).toBe('T7_SourceCard')
    expect(restoredEnvelope?.syntheticKind).toBe('interaction-only')
    expect(restored.getEngineStack().depth()).toBe(1)
    expect(restored.getState().state.players[0]!.resources.wood).toBe(0)
  })

  it('rejects invalid finite choice values before dispatch', () => {
    const session = new GameSession()
    stabilizeRandomHands(session.state.players)
    const state = session.getState().state
    state.players = state.players.slice(0, 2)
    state.currentPlayerIndex = 0
    state.round = 1
    state.roundPhase = 'work'

    const flow = { type: 'leaf' as const, actionId: 'gain', params: { wood: 1 } }
    const nodeId = 'action-gain-0'
    const serialized = serializeSessionSnapshot(state, session)
    serialized.sessionCursor.engineStackCursor = {
      frames: [{
        source: { kind: 'flow', flow },
        engineSnapshot: {
          nodeStates: [{ id: nodeId, state: 'ready' }],
          pendingData: [{
            nodeId,
            pending: {
              hostNodeId: nodeId,
              request: {
                kind: 'choice',
                options: [{ value: 'confirm', labelKey: 'ui.cursorTestConfirm' }],
              },
              choices: [{ value: 'confirm', labelKey: 'ui.cursorTestConfirm' }],
              promptKey: 'ui.interactionOptionalAction',
              pendingActionId: 'gain',
              effectiveOwnerPlayerId: state.players[0]!.id,
            },
          }],
          compositeEmit: null,
        },
        ownerPlayerIndex: 0,
        spaceId: 'day-laborer',
        stageResume: null,
        deferredPlayerSwitch: null,
        reason: 'top-level',
      }],
    }

    const restored = new GameSession(rehydrateState(JSON.parse(JSON.stringify(serialized))))
    const rejected = restored.resolveChoice(0, 'not-a-real-option')

    expect(rejected.ok).toBe(false)
    expect(rejected.error).toBe('invalid choice value')
    expect(restored.getEngineStack().peekPendingEnvelope()?.request.kind).toBe('choice')
  })

  it('rejects ok shortcut when not advertised option', () => {
    const restored = restoredChoiceSession([
      { value: 'confirm', labelKey: 'ui.cursorTestConfirm' },
    ])

    const rejected = restored.resolveChoice(0, 'ok')

    expect(rejected.ok).toBe(false)
    expect(rejected.error).toBe('invalid choice value')
    expect(restored.getEngineStack().peekPendingEnvelope()?.request.kind).toBe('choice')
  })

  it('rejects confirm string payload shortcut when not advertised option', () => {
    const restored = restoredChoiceSession([
      { value: 'action-sow-0', labelKey: 'actions.sow.name' },
    ])

    const rejected = restored.resolveChoice(0, 'confirm', 'sow' as unknown as Record<string, unknown>)

    expect(rejected.ok).toBe(false)
    expect(rejected.error).toBe('invalid choice value')
    expect(restored.getEngineStack().peekPendingEnvelope()?.request.kind).toBe('choice')
  })

  it.each([
    'minor:A001_Shelter',
    'major:Major_Fireplace1',
    'occupation:A123_FrameBuilder',
  ])('rejects non-advertised card shortcut value %s', (value) => {
    const restored = restoredChoiceSession([
      { value: 'action-improvement-1', labelKey: 'actions.improvement.name' },
    ])

    const rejected = restored.resolveChoice(0, value)

    expect(rejected.ok).toBe(false)
    expect(rejected.error).toBe('invalid choice value')
    expect(restored.getEngineStack().peekPendingEnvelope()?.request.kind).toBe('choice')
  })

  it.each([
    'ui.interactionSelection',
    'ui.interactionFenceSelect',
  ])('rejects direct resolveChoice for plain choice %s prompt', (promptKey) => {
    const restored = restoredChoiceSession([
      { value: 'confirm', labelKey: 'ui.interactionSelectionConfirm' },
      { value: 'cancel', labelKey: 'ui.interactionCancel' },
    ], promptKey)

    const rejected = restored.resolveChoice(0, 'cancel')

    expect(rejected.ok).toBe(false)
    expect(rejected.error).toBe('use commitSelectionChoice for selection')
    expect(restored.getEngineStack().peekPendingEnvelope()?.request.kind).toBe('choice')
  })

  it('rebuilds a plain fence choice with the pending borrowed fence source', () => {
    const donorCaps = { p2: 4 }
    const restored = restoredChoiceSession([
      { value: 'confirm', labelKey: 'ui.interactionFenceConfirm' },
    ], 'ui.interactionFenceSelect', { fencePolicy: { sourcePolicy: { kind: 'borrowed', donorCaps } } })

    const { interaction } = restored.getState()

    expect(interaction).toMatchObject({
      stateId: 'wait',
      request: { kind: 'farm-select', farm: { farmType: 'fence', fenceSource: { kind: 'borrowed', donorCaps } } },
    })
  })

  it('rejects invalid select-trigger values before dispatch', () => {
    const session = new GameSession()
    stabilizeRandomHands(session.state.players)
    const state = session.getState().state
    state.players = state.players.slice(0, 2)
    state.currentPlayerIndex = 0
    state.round = 1
    state.roundPhase = 'work'

    const ownerPlayerId = state.players[0]!.id
    const flow = { type: 'leaf' as const, actionId: '__interaction_only__' }
    const nodeId = 'action-__interaction_only__-0'
    const options = [
      { value: 'C1', labelKey: 'cards.C1.name', sourceCard: 'C1' },
      { value: 'C2', labelKey: 'cards.C2.name', sourceCard: 'C2' },
    ]
    const serialized = serializeSessionSnapshot(state, session)
    serialized.sessionCursor.engineStackCursor = {
      frames: [{
        source: { kind: 'flow', flow },
        engineSnapshot: {
          nodeStates: [{ id: nodeId, state: 'ready' }],
          pendingData: [{
            nodeId,
            pending: {
              hostNodeId: nodeId,
              request: { kind: 'select-trigger', ownerPlayerId, options },
              choices: options,
              promptKey: 'ui.interactionSelectTrigger',
              pendingActionId: '__interaction_only__',
              effectiveOwnerPlayerId: ownerPlayerId,
              syntheticKind: 'interaction-only',
            },
          }],
          compositeEmit: null,
        },
        ownerPlayerIndex: 0,
        spaceId: '__subflow:top-level',
        stageResume: null,
        deferredPlayerSwitch: null,
        reason: 'top-level',
      }],
    }

    const restored = new GameSession(rehydrateState(JSON.parse(JSON.stringify(serialized))))
    const rejected = restored.resolveChoice(0, 'C3')

    expect(rejected.ok).toBe(false)
    expect(rejected.error).toBe('invalid choice value')
    expect(restored.getEngineStack().peekPendingEnvelope()?.request.kind).toBe('select-trigger')
  })

  it('restored disabled select-trigger option with pass remains pending', () => {
    const session = new GameSession()
    stabilizeRandomHands(session.state.players)
    const state = session.getState().state
    state.players = state.players.slice(0, 2)
    state.currentPlayerIndex = 0
    state.round = 1
    state.roundPhase = 'work'

    const ownerPlayerId = state.players[0]!.id
    const flow = { type: 'leaf' as const, actionId: 'bake-bread' }
    const nodeId = 'action-bake-bread-0'
    const options = [
      { value: 'C1', labelKey: 'cards.C1.name', sourceCard: 'C1', disabled: true },
      { value: '__pass__', labelKey: 'ui.interactionSelectTriggerPass' },
    ]
    const serialized = serializeSessionSnapshot(state, session)
    serialized.sessionCursor.engineStackCursor = {
      frames: [{
        source: { kind: 'flow', flow },
        engineSnapshot: {
          nodeStates: [{ id: nodeId, state: 'ready' }],
          pendingData: [{
            nodeId,
            pending: {
              hostNodeId: nodeId,
              request: { kind: 'select-trigger', ownerPlayerId, options },
              choices: options,
              promptKey: 'ui.interactionSelectTrigger',
              pendingActionId: 'bake-bread',
              effectiveOwnerPlayerId: ownerPlayerId,
            },
          }],
          compositeEmit: null,
        },
        ownerPlayerIndex: 0,
        spaceId: 'day-laborer',
        stageResume: null,
        deferredPlayerSwitch: null,
        reason: 'top-level',
      }],
    }

    const restored = new GameSession(rehydrateState(JSON.parse(JSON.stringify(serialized))))
    const interaction = restored.getState().interaction

    expect(restored.getEngineStack().depth()).toBe(1)
    expect(restored.getEngineStack().peekPendingEnvelope()?.request.kind).toBe('select-trigger')
    expect(interaction.stateId).toBe('wait')
    if (interaction.stateId === 'wait') {
      expect(interaction.request.options).toEqual(options)
    }
  })

  it('rejects disabled select-trigger values before dispatch', () => {
    const session = new GameSession()
    stabilizeRandomHands(session.state.players)
    const state = session.getState().state
    state.players = state.players.slice(0, 2)
    state.currentPlayerIndex = 0
    state.round = 1
    state.roundPhase = 'work'

    const ownerPlayerId = state.players[0]!.id
    const flow = { type: 'leaf' as const, actionId: '__interaction_only__' }
    const nodeId = 'action-__interaction_only__-0'
    const options = [
      { value: 'C1', labelKey: 'cards.C1.name', sourceCard: 'C1', disabled: true },
    ]
    const serialized = serializeSessionSnapshot(state, session)
    serialized.sessionCursor.engineStackCursor = {
      frames: [{
        source: { kind: 'flow', flow },
        engineSnapshot: {
          nodeStates: [{ id: nodeId, state: 'ready' }],
          pendingData: [{
            nodeId,
            pending: {
              hostNodeId: nodeId,
              request: { kind: 'select-trigger', ownerPlayerId, options },
              choices: options,
              promptKey: 'ui.interactionSelectTrigger',
              pendingActionId: '__interaction_only__',
              effectiveOwnerPlayerId: ownerPlayerId,
              syntheticKind: 'interaction-only',
            },
          }],
          compositeEmit: null,
        },
        ownerPlayerIndex: 0,
        spaceId: '__subflow:top-level',
        stageResume: null,
        deferredPlayerSwitch: null,
        reason: 'top-level',
      }],
    }

    const restored = new GameSession(rehydrateState(JSON.parse(JSON.stringify(serialized))))
    const rejected = restored.resolveChoice(0, 'C1')

    expect(rejected.ok).toBe(false)
    expect(rejected.error).toBe('choice disabled')
    expect(restored.getEngineStack().peekPendingEnvelope()?.request.kind).toBe('select-trigger')
  })

  const setupReorgPending = () => {
    const session = new GameSession()
    stabilizeRandomHands(session.state.players)
    const state = session.getState().state
    state.players = state.players.slice(0, 2)
    state.currentPlayerIndex = 0
    state.round = 5
    state.roundPhase = 'work'

    const player = state.players[0]!
    setWorkersAtHome(state, player, 2)
    player.resources = { ...player.resources, food: 5, boar: 0 }
    player.pastures = [
      {
        id: 'pasture-1',
        size: 2,
        tiles: [
          { row: 0, col: 0 },
          { row: 0, col: 1 },
        ],
        stables: 0,
        animalType: null,
        animalCount: 0,
      },
    ]

    const pigMarket = state.actionSpaces.find((s) => s.id === 'pig-market')
    if (pigMarket) pigMarket.resources.boar = 1
    revealRoundSpaces(state, 'pig-market')

    session.loadState(state)
    session.takeAction(0, 'pig-market')
    return session
  }

  it('reorganize sub-flow survives serialize/rehydrate', () => {
    const session = setupReorgPending()

    const before = session.getState()
    expect(before.interaction.stateId).toBe('wait')
    if (before.interaction.stateId === 'wait') {
      expect(before.interaction.promptKey).toBe('ui.interactionAnimalReorg')
    }
    const initialDepth = session.getEngineStack().depth()
    expect(initialDepth).toBeGreaterThanOrEqual(1)
    expect(session.getEngineStack().current()?.reason).toBe('reorganize')

    const serialized = serializeSessionSnapshot(before.state, session)
    expect(serialized.sessionCursor.engineStackCursor.frames).toHaveLength(initialDepth)
    expect(serialized.sessionCursor.engineStackCursor.frames[initialDepth - 1]!.reason).toBe('reorganize')

    const wireSafe = JSON.parse(JSON.stringify(serialized))
    const rehydrated = rehydrateState(wireSafe)
    expect(rehydrated.sessionCursor?.engineStackCursor.frames).toHaveLength(initialDepth)

    const restored = new GameSession(rehydrated)
    expect(restored.getEngineStack().depth()).toBe(initialDepth)
    expect(restored.getEngineStack().current()?.reason).toBe('reorganize')
    const restoredEnvelope = restored.getEngineStack().peekPendingEnvelope()
    expect(restoredEnvelope?.request.kind).toBe('animal-reorg')
    expect(restoredEnvelope?.hostNodeId).toBeTruthy()

    const resp = restored.resolveChoice(0, 'confirm', [
      { id: 'pasture-1', zoneType: 'pasture', animalType: 'boar', animalCount: 1 },
    ] as unknown as Record<string, unknown>)
    expect(resp.ok).toBe(true)
    expect(resp.state.players[0]!.resources.boar).toBe(1)
    expect(resp.state.players[0]!.pastures[0]!.animalType).toBe('boar')
    expect(resp.state.players[0]!.pastures[0]!.animalCount).toBe(1)
  })

  it('plain choice sub-flow (plow) survives serialize/rehydrate', () => {
    const session = new GameSession()
    stabilizeRandomHands(session.state.players)
    const state = session.getState().state
    state.players = state.players.slice(0, 2)
    state.currentPlayerIndex = 0
    state.round = 1
    state.roundPhase = 'work'

    const player = state.players[0]!
    setWorkersAtHome(state, player, 2)
    session.loadState(state)

    const resp = session.takeAction(0, 'farmland')
    expect(resp.ok).toBe(true)
    expect(resp.interaction.stateId).toBe('wait')
    expect(session.getEngineStack().depth()).toBeGreaterThanOrEqual(1)

    const serialized = serializeSessionSnapshot(session.getState().state, session)
    expect(serialized.sessionCursor.engineStackCursor.frames.length).toBeGreaterThanOrEqual(1)

    const wireSafe = JSON.parse(JSON.stringify(serialized))
    const rehydrated = rehydrateState(wireSafe)
    expect(rehydrated.sessionCursor?.engineStackCursor.frames.length).toBeGreaterThanOrEqual(1)

    const restored = new GameSession(rehydrated)
    expect(restored.getEngineStack().depth()).toBeGreaterThanOrEqual(1)
    const restoredEnvelope = restored.getEngineStack().peekPendingEnvelope()
    expect(restoredEnvelope?.request.kind).toBe('farm-select')
    expect(restoredEnvelope?.hostNodeId).toBeTruthy()

    const restoredResp = restored.getState()
    const beforeResp = session.getState()
    expect(restoredResp.interaction.stateId).toBe(beforeResp.interaction.stateId)
    if (restoredResp.interaction.stateId === 'wait' && beforeResp.interaction.stateId === 'wait') {
      expect(restoredResp.interaction.promptKey).toBe(beforeResp.interaction.promptKey)
      expect(restoredResp.interaction.request.options?.map((o) => o.value).sort()).toEqual(
        beforeResp.interaction.request.options?.map((o) => o.value).sort(),
      )
    }

    const rejected = restored.resolveChoice(0, '0-0,0-1')
    expect(rejected.ok).toBe(false)
    expect(rejected.error).toBe('invalid choice value')

    const restoredFarmRequest = restoredEnvelope?.request
    expect(restoredFarmRequest?.kind).toBe('farm-select')
    expect(restoredFarmRequest?.farm.farmType).toBe('plow')
    if (restoredFarmRequest?.kind !== 'farm-select' || restoredFarmRequest.farm.farmType !== 'plow') {
      throw new Error('expected restored plow selection')
    }
    const selectedTile = restoredFarmRequest.farm.selectableTiles[0]!
    const committed = restored.commitSelectionChoice(0, { tile: selectedTile })
    expect(committed.ok).toBe(true)
    expect(committed.state.players[0]!.fields).toContainEqual({
      ...selectedTile,
      stacks: [],
    })
  })

  it('confirm-next-player sub-flow survives serialize/rehydrate', () => {
    const session = new GameSession()
    stabilizeRandomHands(session.state.players)
    const state = session.getState().state
    state.players = state.players.slice(0, 2)
    state.currentPlayerIndex = 0
    state.round = 1
    state.roundPhase = 'work'

    const player = state.players[0]!
    setWorkersAtHome(state, player, 2)

    session.loadState(state)
    const resp = session.takeAction(0, 'day-laborer')
    expect(resp.ok).toBe(true)
    expect(resp.interaction.stateId === 'wait' ? resp.interaction.request.kind : resp.interaction.stateId).toBe('confirm-next-player')

    const stack = session.getEngineStack()
    expect(stack.depth()).toBe(1)
    const top = stack.current()!
    expect(top.reason).toBe('confirm-next-player')
    expect(stack.peekPendingEnvelope()?.request.kind).toBe('confirm-next-player')

    const serialized = serializeSessionSnapshot(session.getState().state, session)
    expect(serialized.sessionCursor.engineStackCursor.frames).toHaveLength(1)
    expect(serialized.sessionCursor.engineStackCursor.frames[0]!.reason).toBe('confirm-next-player')
    const wireSafe = JSON.parse(JSON.stringify(serialized))
    const rehydrated = rehydrateState(wireSafe)

    const restored = new GameSession(rehydrated)
    expect(restored.getEngineStack().depth()).toBe(1)
    expect(restored.getEngineStack().current()?.reason).toBe('confirm-next-player')
    const restoredEnvelope = restored.getEngineStack().peekPendingEnvelope()
    expect(restoredEnvelope?.request.kind).toBe('confirm-next-player')
    expect(restoredEnvelope?.hostNodeId).toBeTruthy()

    const after = restored.resolveChoice(0, 'confirm')
    expect(after.ok).toBe(true)
    expect(after.interaction.stateId).toBe('idle')
    expect(after.state.currentPlayerIndex).toBe(1)
    expect(restored.getEngineStack().depth()).toBe(0)
  })

  it('confirm-player-switch sub-flow survives serialize/rehydrate', () => {
    const session = new GameSession()
    stabilizeRandomHands(session.state.players)
    const state = session.getState().state
    state.players = state.players.slice(0, 3)
    state.currentPlayerIndex = 1

    const owner = state.players[0]!
    owner.occupationPlayed.push('A128_RiparianBuilder')
    owner.houseType = 'clay'
    owner.rooms = 2
    owner.resources = { ...owner.resources, wood: 5, clay: 10, reed: 6 }

    const actor = state.players[1]!
    setWorkersAtHome(state, actor, 2)

    const reedBank = state.actionSpaces.find((s) => s.id === 'reed-bank')
    if (!reedBank) throw new Error('reed-bank space missing')
    reedBank.resources.reed = 3

    session.loadState(state)
    const resp = session.takeAction(1, 'reed-bank')
    expect(resp.ok).toBe(true)
    expect(resp.interaction.stateId === 'wait' ? resp.interaction.request.kind : resp.interaction.stateId).toBe('confirm-player-switch')

    const stack = session.getEngineStack()
    expect(stack.depth()).toBeGreaterThanOrEqual(2)
    const top = stack.current()!
    expect(top.reason).toBe('confirm-player-switch')
    expect(stack.peekPendingEnvelope()?.request.kind).toBe('confirm-player-switch')

    const initialDepth = stack.depth()
    const serialized = serializeSessionSnapshot(session.getState().state, session)
    expect(serialized.sessionCursor.engineStackCursor.frames).toHaveLength(initialDepth)
    expect(serialized.sessionCursor.engineStackCursor.frames[initialDepth - 1]!.reason).toBe('confirm-player-switch')
    const wireSafe = JSON.parse(JSON.stringify(serialized))
    const rehydrated = rehydrateState(wireSafe)

    const restored = new GameSession(rehydrated)
    expect(restored.getEngineStack().depth()).toBe(initialDepth)
    expect(restored.getEngineStack().current()?.reason).toBe('confirm-player-switch')
    const restoredEnvelope = restored.getEngineStack().peekPendingEnvelope()
    expect(restoredEnvelope?.request.kind).toBe('confirm-player-switch')
    expect(restoredEnvelope?.hostNodeId).toBeTruthy()
    expect(restored.getState().interaction).toMatchObject({
      stateId: 'wait',
      playerIndex: 1,
      request: { kind: 'confirm-player-switch', fromPlayerIndex: 1, toPlayerIndex: 0 },
    })

    const after = restored.resolveChoice(1, 'confirm')
    expect(after.ok).toBe(true)
  })

  it('feed sub-flow survives serialize/rehydrate', () => {
    const session = new GameSession()
    stabilizeRandomHands(session.state.players)
    const state = session.getState().state
    state.players = state.players.slice(0, 2)
    state.currentPlayerIndex = 0
    state.round = 4
    state.roundPhase = 'work'

    state.players.forEach((p) => setWorkersAtHome(state, p, 0))
    const p0 = state.players[0]!
    p0.familyMembers = 2
    p0.resources = { ...p0.resources, food: 0, grain: 3 }
    const p1 = state.players[1]!
    p1.familyMembers = 1
    p1.resources = { ...p1.resources, food: 5 }

    session.loadState(state)
    const resp = session.performRoundEnd()
    expect(resp.ok).toBe(true)
    expect(resp.interaction.stateId === 'wait' ? resp.interaction.request.kind : resp.interaction.stateId).toBe('feed')

    const stack = session.getEngineStack()
    expect(stack.depth()).toBeGreaterThanOrEqual(1)
    const top = stack.current()!
    expect(top.reason).toBe('feed')
    expect(stack.peekPendingEnvelope()?.request.kind).toBe('feed')

    const initialDepth = stack.depth()
    const serialized = serializeSessionSnapshot(session.getState().state, session)
    expect(serialized.sessionCursor.engineStackCursor.frames).toHaveLength(initialDepth)
    expect(serialized.sessionCursor.engineStackCursor.frames[initialDepth - 1]!.reason).toBe('feed')
    const wireSafe = JSON.parse(JSON.stringify(serialized))
    const rehydrated = rehydrateState(wireSafe)

    const restored = new GameSession(rehydrated)
    expect(restored.getEngineStack().depth()).toBe(initialDepth)
    expect(restored.getEngineStack().current()?.reason).toBe('feed')
    const restoredEnvelope = restored.getEngineStack().peekPendingEnvelope()
    expect(restoredEnvelope?.request.kind).toBe('feed')
    expect(restoredEnvelope?.hostNodeId).toBeTruthy()

    const after = restored.resolveChoice(0, 'confirm', { selections: [] })
    expect(after.ok).toBe(true)
    const remainingFeedFrames = restored.getEngineStack().depth() > 0
      && restored.getEngineStack().current()?.reason === 'feed'
    if (after.interaction.stateId === 'wait' && after.interaction.request.kind === 'feed') {
      expect(remainingFeedFrames).toBe(true)
    } else {
      expect(after.interaction.stateId).toBe('idle')
    }
  })
})
