import { assertRejectedUnchanged } from './_helpers/session-assertions'
import { createTestDatabase } from './_helpers/postgres'
import { PostgresRoomPersistence } from '../game/persistence/postgres-adapter'
import { describe, expect, it } from 'vitest'
import { GameSession, type SessionResponse } from '../game/authoritative-session'
import { setWorkersAtHome } from '../../shared/domain/player'
import { stabilizeRandomHands } from './_helpers/stabilize-random-hands'
import { confirmPlayerSwitch } from './_helpers/pending-confirms'
import { requireActiveCardRegistry } from '../../shared/cards/active-registry'
import type { CardListenerRegistration } from '../../shared/cards/card-listeners'
import type { ActionDefinition, ActionFlow } from '../../shared/contract/types'
import { rehydrateState, serializeSessionSnapshot } from '../../shared/session/serialization'
import { rollAndCacheCardPick } from '../../shared/cards/helpers/card-random'

const advanceSwitches = (session: GameSession, response: SessionResponse): SessionResponse => {
  let current = response
  while (
    current.interaction.stateId === 'wait' &&
    current.interaction.request.kind === 'confirm-player-switch'
  ) {
    current = confirmPlayerSwitch(session)
  }
  return current
}

const setup = (options: {
  buildingTycoon?: boolean
  clay?: number
  reed?: number
  stone?: number
  playerCount?: number
} = {}): GameSession => {
  const session = new GameSession(7, undefined, {
    playerCount: options.playerCount ?? (options.buildingTycoon === false ? 2 : 3),
  })
  stabilizeRandomHands(session.state.players)
  const state = session.getState().state
  state.currentPlayerIndex = 0
  state.round = 6
  for (const player of state.players) {
    player.minorHand = ['__test_placeholder__']
    player.occupationHand = ['__test_placeholder__']
  }

  const actor = state.players[0]!
  actor.houseType = 'clay'
  actor.rooms = 2
  actor.roomTiles = [{ row: 1, col: 0 }, { row: 2, col: 0 }]
  actor.resources = {
    ...actor.resources,
    clay: options.clay ?? 3,
    reed: options.reed ?? 1,
    stone: options.stone ?? 2,
  }
  actor.minorPlayed.push('D014_HammerCrusher')
  setWorkersAtHome(state, actor, 2)

  const tycoon = state.players[1]!
  if (options.buildingTycoon !== false) tycoon.occupationPlayed.push('D128_BuildingTycoon')
  tycoon.resources.food = 1

  session.loadState(state)
  return session
}

const registerNestedConstructHelper = (
  session: GameSession,
  resources: { clay: number; reed: number },
  beforePromptResources?: { stone: number },
): number => {
  const helperCardId = '__TEST_nested_construct_helper__'
  const state = session.getState().state
  const helperPlayerIndex = state.players.length - 1
  state.players[helperPlayerIndex]!.occupationPlayed.push(helperCardId)
  session.loadState(state)

  const isDoable: CardListenerRegistration = {
    id: '__TEST_nested_construct_is_doable__',
    cardIds: [helperCardId],
    actions: ['construct'],
    phases: ['isDoable'],
    scope: 'opponent',
    handler: (context) => context.actionContext?.skipBeforeTriggers === true
      ? undefined
      : { doable: true },
  }
  const before: CardListenerRegistration = {
    id: '__TEST_nested_construct_before__',
    cardIds: [helperCardId],
    actions: ['construct'],
    phases: ['before'],
    scope: 'opponent',
    handler: (context) => {
      const recipientPlayerId = context.triggerPlayer?.id ?? context.player.id
      const optionalGain: ActionFlow = {
        type: 'leaf',
        actionId: 'gain',
        optional: true,
        promptKey: 'ui.interactionOptionalAction',
        sourceCard: helperCardId,
        params: {
          ...resources,
          recipientPlayerId,
        },
      }
      return {
        sourceCard: helperCardId,
        flow: beforePromptResources ? {
          type: 'seq',
          children: [{
            type: 'leaf',
            actionId: 'gain',
            sourceCard: helperCardId,
            params: { ...beforePromptResources, recipientPlayerId },
          }, optionalGain],
        } : optionalGain,
      }
    },
  }
  session.withCtx(() => {
    const registry = requireActiveCardRegistry('nested provisional scope test')
    registry.registerListener(isDoable)
    registry.registerListener(before)
  })
  return helperPlayerIndex
}

const registerNoopAnytime = (session: GameSession): string => {
  const id = '__TEST_nested_noop_anytime__'
  const action: ActionDefinition = {
    id,
    nameKey: 'actions.test.name',
    descriptionKey: 'actions.test.description',
    roundAvailable: 1,
    gainPerRound: {},
    anytime: true,
    canBeExecutedByPlayer: () => true,
    execute: () => ({ type: 'ok' }),
  }
  ;(session as unknown as { registry: { register: (definition: ActionDefinition) => void } })
    .registry.register(action)
  return id
}

const registerDirectReorgHelper = (session: GameSession, invalidateHost = true): number => {
  const helperCardId = '__TEST_direct_reorg_helper__'
  const actionId = '__TEST_direct_reorg_gain__'
  const helperPlayerIndex = 1
  const state = session.getState().state
  state.players[helperPlayerIndex]!.occupationPlayed.push(helperCardId)
  session.loadState(state)
  const action: ActionDefinition = {
    id: actionId,
    nameKey: 'actions.test.name',
    descriptionKey: 'actions.test.description',
    roundAvailable: 1,
    gainPerRound: {},
    canBeExecutedByPlayer: () => true,
    execute: ({ state: current, player }) => {
      player.resources.sheep += 1
      if (invalidateHost) current.players[0]!.resources.clay = 0
      return { type: 'ok' }
    },
  }
  ;(session as unknown as { registry: { register: (definition: ActionDefinition) => void } })
    .registry.register(action)
  session.withCtx(() => requireActiveCardRegistry('direct reorg provisional scope test').registerListener({
    id: '__TEST_direct_reorg_before__',
    cardIds: [helperCardId],
    actions: ['construct'],
    phases: ['before'],
    scope: 'opponent',
    handler: () => ({
      sourceCard: helperCardId,
      flow: { type: 'leaf', actionId, sourceCard: helperCardId },
    }),
  }))
  return helperPlayerIndex
}

const buildRoomBeforeRenovation = (session: GameSession) => {
  const start = session.takeAction(0, 'house-redevelopment')
  if (start.interaction.stateId !== 'wait' || start.interaction.request.kind !== 'choice') {
    throw new Error('expected Construct choice')
  }
  const construct = start.interaction.request.options.find(option => option.value !== '__skip__')
  if (!construct) throw new Error('expected Construct option')
  const plan = session.resolveChoice(0, construct.value)
  if (plan.interaction.stateId !== 'wait' || plan.interaction.request.kind !== 'farm-select') {
    throw new Error('expected room selection')
  }
  const room = plan.interaction.request.farm.selectableTiles[0]!
  return { room, handoff: session.commitSelectionChoice(0, { rooms: [room] }) }
}

describe('D014 Hammer Crusher provisional continuation', () => {
  it('warns before handing off an unpayable renovation and restores the room plan after the reply', () => {
    let session = setup()
    const { room, handoff } = buildRoomBeforeRenovation(session)
    expect(handoff.interaction).toMatchObject({
      stateId: 'wait',
      playerIndex: 0,
      promptKey: 'ui.confirmPlayerSwitchUnpayable',
      request: { kind: 'confirm-player-switch', fromPlayerIndex: 0, toPlayerIndex: 1 },
      allowedCommands: ['resolveChoice', 'undoStep', 'undoAction'],
    })
    for (const visiblePlayerIds of [[session.state.players[1]!.id], []]) {
      expect(session.buildSyncPayload(handoff, visiblePlayerIds).interaction).toMatchObject({
        stateId: 'wait',
        promptKey: 'ui.confirmPlayerSwitch',
        request: { kind: 'private-prompt', promptKey: 'ui.confirmPlayerSwitch' },
        allowedCommands: [],
      })
    }

    let response = confirmPlayerSwitch(session)
    expect(response.interaction.stateId).toBe('wait')
    if (response.interaction.stateId !== 'wait') throw new Error('expected Building Tycoon choice')
    expect(response.interaction.sourceCard).toBe('D128_BuildingTycoon')
    expect(session.undoStep().ok).toBe(false)

    const snapshot = serializeSessionSnapshot(session.state, session)
    expect(snapshot.sessionCursor.provisionalContinuationScopes.length).toBeGreaterThan(0)
    session = new GameSession(rehydrateState(JSON.parse(JSON.stringify(snapshot))))
    response = session.getState()
    expect(response.interaction.stateId === 'wait' ? response.interaction.sourceCard : undefined)
      .toBe('D128_BuildingTycoon')

    session.updatePlayerName(0, 'Renamed player')
    response = advanceSwitches(session, session.resolveChoice(1, '__skip__'))

    expect(response.ok).toBe(true)
    expect(response.interaction.stateId).toBe('wait')
    if (response.interaction.stateId !== 'wait') throw new Error('expected restored room selection')
    expect(response.interaction.request.kind).toBe('farm-select')
    expect(response.state.players[0]).toMatchObject({
      name: 'Renamed player',
      houseType: 'clay',
      rooms: 2,
      resources: { clay: 5, reed: 2, stone: 2 },
    })
    expect(response.state.log.filter(
      (entry) => entry.key === 'log.provisionalContinuationRollback',
    )).toHaveLength(1)
    expect(response.scores).toHaveLength(3)

    const retry = session.commitSelectionChoice(0, { rooms: [room] })
    expect(retry.ok).toBe(false)
    expect(retry.error).toBe('command unavailable until game state changes')
    expect(retry.interaction.stateId).toBe('wait')
  })

  it('uses the ordinary handoff when construction leaves the renovation payable', () => {
    const session = setup({ reed: 2, stone: 3 })
    const { handoff } = buildRoomBeforeRenovation(session)
    expect(session.createSessionPrivateCursor().provisionalContinuationScopes)
      .toEqual([expect.objectContaining({ guarded: true })])
    expect(handoff.interaction).toMatchObject({
      stateId: 'wait',
      playerIndex: 0,
      promptKey: 'ui.confirmPlayerSwitch',
      request: { kind: 'confirm-player-switch', fromPlayerIndex: 0, toPlayerIndex: 1 },
    })
    expect(confirmPlayerSwitch(session).interaction).toMatchObject({ playerIndex: 1, sourceCard: 'D128_BuildingTycoon' })
    const settled = advanceSwitches(session, session.resolveChoice(1, '__skip__'))
    expect(settled.state.players[0]).toMatchObject({ rooms: 3, houseType: 'stone' })
    expect(settled.state.log.some(entry => entry.key === 'log.provisionalContinuationRollback')).toBe(false)
  })

  it('lets the outgoing player undo the room plan before confirming', () => {
    const session = setup()
    buildRoomBeforeRenovation(session)
    const backToPlan = session.undoStep()
    expect(backToPlan).toMatchObject({
      ok: true,
      interaction: { stateId: 'wait', playerIndex: 0, request: { kind: 'farm-select' } },
    })
    expect(backToPlan.state.players[0]).toMatchObject({ rooms: 2, resources: { clay: 5, reed: 2 } })
  })

  it('lets the outgoing player undo the whole action before confirming', () => {
    const session = setup()
    buildRoomBeforeRenovation(session)
    const backToAction = session.undoAction()
    expect(backToAction).toMatchObject({ ok: true, interaction: { stateId: 'idle' } })
    expect(backToAction.state.players[0]).toMatchObject({ rooms: 2, resources: { clay: 3, reed: 1 } })
    expect(backToAction.state.actionSpaces.find(space => space.id === 'house-redevelopment')?.takenBy).toEqual([])
  })

  it('continues a retained pre-alias renovation cursor through a response, save and reconnect', () => {
    const original = setup()
    const start = original.takeAction(0, 'house-redevelopment')
    expect(start.interaction).toMatchObject({ promptKey: 'ui.interactionHammerCrusherBuild' })
    const snapshot = serializeSessionSnapshot(original.state, original)
    const legacy = JSON.stringify(snapshot, (key, value) => key === 'continuationHostId' ? undefined : value)
    const session = new GameSession(rehydrateState(JSON.parse(legacy)))
    let reconnected: GameSession | undefined
    try {
      const prompt = session.getState().interaction
      if (prompt.stateId !== 'wait' || prompt.request.kind !== 'choice') throw new Error('expected Construct choice')
      const build = prompt.request.options.find(option => option.value !== '__skip__')!
      const selection = session.resolveChoice(0, build.value).interaction
      if (selection.stateId !== 'wait' || selection.request.kind !== 'farm-select' ||
        selection.request.farm.farmType !== 'room') throw new Error('expected room selection')
      const room = selection.request.farm.selectableTiles[0]!
      const handoff = session.commitSelectionChoice(0, { rooms: [room] })
      const actor = session.state.players[0]!.id
      expect(session.buildSyncPayload(handoff, [actor]).interaction).toMatchObject({
        promptKey: 'ui.confirmPlayerSwitchUnpayable',
      })
      const saved = serializeSessionSnapshot(session.state, session)
      reconnected = new GameSession(rehydrateState(JSON.parse(JSON.stringify(saved))))
      expect(confirmPlayerSwitch(reconnected).interaction).toMatchObject({ sourceCard: 'D128_BuildingTycoon' })
      const retry = advanceSwitches(reconnected, reconnected.resolveChoice(1, '__skip__'))
      expect(retry.interaction).toMatchObject({ playerIndex: 0, request: { kind: 'farm-select' } })
      expect(retry.state.players[0]!.rooms).toBe(2)
    } finally {
      reconnected?.dispose()
      session.dispose()
      original.dispose()
    }
  })

  it('keeps a recovered ordinary pet in its legal room after a provisional continuation rolls back', () => {
    const original = setup()
    original.state.players[0]!.resources.sheep = 1
    original.state.players[0]!.houseAnimals = { '2-0': 'sheep' }
    original.loadState(original.state)
    let restored: GameSession | undefined
    try {
      let response = advanceSwitches(original, original.takeAction(0, 'house-redevelopment'))
      if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'choice') throw new Error('expected Construct choice')
      const construct = response.interaction.request.options.find(option => option.value !== '__skip__')
      if (!construct) throw new Error('expected Construct option')
      response = original.resolveChoice(0, construct.value)
      if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'farm-select') throw new Error('expected room selection')
      const room = response.interaction.request.farm.selectableTiles[0]!
      response = advanceSwitches(original, original.commitSelectionChoice(0, { rooms: [room] }))
      expect(response.interaction.stateId === 'wait' ? response.interaction.sourceCard : undefined).toBe('D128_BuildingTycoon')

      const input = rehydrateState(JSON.parse(JSON.stringify(serializeSessionSnapshot(original.state, original))))
      input.state.players[0]!.houseAnimals = { '1-0': 'sheep' }
      const scopes = input.sessionCursor?.provisionalContinuationScopes
      expect(scopes?.length).toBeGreaterThan(0)
      for (const scope of scopes ?? []) {
        expect(scope.checkpoint.state.players[0]!.resources.sheep).toBe(1)
        scope.checkpoint.state.players[0]!.houseAnimals = { '1-0': 'sheep' }
      }
      restored = new GameSession(input)
      expect(restored.getState().state.players[0]!.houseAnimals).toEqual({ '2-0': 'sheep' })
      response = advanceSwitches(restored, restored.resolveChoice(1, '__skip__'))
      expect(response.ok).toBe(true)
      expect(response.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'farm-select' } })
      expect(response.state.players[0]!.houseAnimals).toEqual({ '2-0': 'sheep' })
      expect(response.state.players[0]!.resources).toMatchObject({ sheep: 1, clay: 5, reed: 2, stone: 2 })
      expect(response.state.events.filter(event => event.type === 'farm.animalMoved')).toEqual([])
      expect(response.state.log.filter(entry => entry.key === 'log.provisionalContinuationRollback')).toHaveLength(1)
      expect(response.scores).toHaveLength(3)
    } finally {
      original.dispose()
      restored?.dispose()
    }
  })

  it('opens a scope before a direct cross-player animal reorganization', () => {
    const session = setup({ buildingTycoon: false })
    const helperPlayerIndex = registerDirectReorgHelper(session)
    let response = session.takeAction(0, 'house-redevelopment')
    if (response.interaction.stateId !== 'wait') throw new Error('expected Construct choice')
    const construct = response.interaction.request.options.find(
      (option) => option.value !== '__skip__',
    )

    response = session.resolveChoice(0, construct!.value)

    expect(response.interaction.stateId === 'wait' ? {
      kind: response.interaction.request.kind,
      playerIndex: response.interaction.playerIndex,
    } : response.interaction).toEqual({ kind: 'animal-reorg', playerIndex: helperPlayerIndex })
    expect(session.createSessionPrivateCursor().provisionalContinuationScopes.length)
      .toBeGreaterThan(0)
    expect(session.undoStep()).toMatchObject({
      ok: false,
      error: 'no history to undo',
    })
    if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'animal-reorg') {
      throw new Error('expected helper animal reorganization')
    }
    const zones = structuredClone(response.interaction.request.zones)
    const house = zones.find((zone) => zone.zoneType === 'house')!
    house.animalType = 'sheep'
    house.animalCount = 1

    response = session.resolveChoice(helperPlayerIndex, 'confirm', { zones })

    expect(response.ok).toBe(true)
    expect(response.interaction.stateId === 'wait' ? response.interaction.request.kind : undefined)
      .toBe('choice')
    expect(response.state.players[0]).toMatchObject({
      rooms: 2,
      resources: { clay: 5, reed: 2 },
    })
    expect(response.state.players[helperPlayerIndex]!.resources.sheep).toBe(0)
    expect(response.state.log.filter(
      (entry) => entry.key === 'log.provisionalContinuationRollback',
    )).toHaveLength(1)
    expect(session.resolveChoice(0, construct!.value).ok).toBe(false)
  })

  it('only lets the seat reorganizing sheep cook its reserve under the renovation guard', () => {
    const session = setup({ buildingTycoon: false, stone: 3, reed: 2 })
    try {
      session.state.players[1]!.improvements = ['Major_Fireplace1']
      session.state.availableMajorImprovements = session.state.availableMajorImprovements.filter(id => id !== 'Major_Fireplace1')
      const helper = registerDirectReorgHelper(session, false)
      const start = session.takeAction(0, 'house-redevelopment').interaction
      if (start.stateId !== 'wait' || start.request.kind !== 'choice') throw new Error('expected Construct choice')
      const construct = start.request.options.find(option => option.value !== '__skip__')!
      const reorg = session.resolveChoice(0, construct.value).interaction
      if (reorg.stateId !== 'wait' || reorg.request.kind !== 'animal-reorg') throw new Error('expected reorganization')
      expect(reorg.playerIndex).toBe(helper)
      expect(reorg.anytimeActions).toEqual([])
      expect(session.takeAnytimeAction(helper, 'exchange').ok).toBe(false)

      const recipe = reorg.request.reserveCooking?.catalog.find(entry => entry.from.sheep === 1)
      if (!recipe) throw new Error('expected sheep recipe')
      const zones = reorg.request.zones.map(zone => ({ ...zone, animalType: null, animalCount: 0 }))
      const batch = {
        requestKey: reorg.requestKey, zones,
        exchanges: [{ sourceId: recipe.sourceId, exchangeIndex: recipe.exchangeIndex, count: 1 }],
      }
      assertRejectedUnchanged(session, () => session.resolveChoice(0, 'cook-reserve', batch))
      const food = session.state.players[helper]!.resources.food
      const cooked = session.resolveChoice(helper, 'cook-reserve', batch)
      expect(cooked.ok, cooked.error).toBe(true)
      expect(cooked.state.players[helper]!.resources).toMatchObject({ sheep: 0, food: food + 2 })
      expect(cooked.state.players[0]!.resources).toMatchObject({ reed: 3, stone: 3 })
      const next = session.resolveChoice(helper, 'confirm', { zones })
      expect(next.interaction).toMatchObject({ request: { kind: 'farm-select' } })
      expect(session.undoStep().ok).toBe(false)
    } finally {
      session.dispose()
    }
  })

  it('keeps a successful direct cross-player reorganization behind the undo boundary', () => {
    const session = setup({ buildingTycoon: false })
    const helperPlayerIndex = registerDirectReorgHelper(session, false)
    let response = session.takeAction(0, 'house-redevelopment')
    if (response.interaction.stateId !== 'wait') throw new Error('expected Construct choice')
    const construct = response.interaction.request.options.find(
      (option) => option.value !== '__skip__',
    )

    response = session.resolveChoice(0, construct!.value)
    if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'animal-reorg') {
      throw new Error('expected helper animal reorganization')
    }
    const zones = structuredClone(response.interaction.request.zones)
    const house = zones.find((zone) => zone.zoneType === 'house')!
    house.animalType = 'sheep'
    house.animalCount = 1

    response = session.resolveChoice(helperPlayerIndex, 'confirm', { zones })

    expect(response.ok).toBe(true)
    expect(response.interaction.stateId === 'wait' ? response.interaction.request.kind : undefined)
      .toBe('farm-select')
    expect(session.undoStep()).toMatchObject({
      ok: false,
      error: 'no history to undo',
    })
  })

  it('records explicit ancestry and aborts only the nested Construct scope', async () => {
    let session = setup({ buildingTycoon: false, clay: 0, reed: 0 })
    const helperPlayerIndex = registerNestedConstructHelper(session, { clay: 3, reed: 1 })

    let response = session.takeAction(0, 'house-redevelopment')
    expect(response.interaction.stateId).toBe('wait')
    if (response.interaction.stateId !== 'wait') throw new Error('expected Construct choice')
    const construct = response.interaction.request.options.find(
      (option) => option.value !== '__skip__',
    )

    response = session.resolveChoice(0, construct!.value)
    expect(response.interaction.stateId === 'wait' ? {
      kind: response.interaction.request.kind,
      playerIndex: response.interaction.playerIndex,
      fromPlayerIndex: response.interaction.request.kind === 'confirm-player-switch'
        ? response.interaction.request.fromPlayerIndex
        : undefined,
      toPlayerIndex: response.interaction.request.kind === 'confirm-player-switch'
        ? response.interaction.request.toPlayerIndex
        : undefined,
      sourceCard: response.interaction.sourceCard,
    } : response.interaction).toEqual({
      kind: 'confirm-player-switch',
      playerIndex: 0,
      fromPlayerIndex: 0,
      toPlayerIndex: helperPlayerIndex,
      sourceCard: undefined,
    })
    const scopes = session.createSessionPrivateCursor().provisionalContinuationScopes
    const parent = scopes.find((scope) => scope.parentScopeId === undefined)
    const child = scopes.find((scope) => scope.parentScopeId !== undefined)
    expect(scopes).toHaveLength(2)
    expect(child?.parentScopeId).toBe(parent?.id)
    expect(parent?.guarded).toBe(true)
    expect(child?.guarded).toBe(false)

    const snapshot = serializeSessionSnapshot(session.state, session)
    expect(snapshot.frame.engineStack.frames).toEqual([])
    expect(snapshot.sessionCursor.engineStackCursor.frames.at(-1)?.engineSnapshot.pendingData)
      .toContainEqual(expect.objectContaining({ pending: expect.objectContaining({
        syntheticKind: 'confirm-player-switch', promptKey: 'ui.confirmPlayerSwitch',
      }) }))
    const db = await createTestDatabase()
    const persistence = new PostgresRoomPersistence(db)
    await persistence.save('nested', snapshot, { createdBy: null, maxPlayers: 2, customCardDbIds: [], status: 'playing', players: [] })
    const restoredState = rehydrateState((await persistence.load('nested'))!.serialized!)
    ;(await db.close())
    const restored = setup({ buildingTycoon: false, clay: 0, reed: 0 })
    registerNestedConstructHelper(restored, { clay: 3, reed: 1 })
    restored.loadState(restoredState.state)
    restored.restoreSessionPrivateCursor(restoredState.sessionCursor!)
    session = restored
    response = session.getState()
    expect(response.interaction).toMatchObject({
      promptKey: 'ui.confirmPlayerSwitchUnpayable',
      request: { kind: 'confirm-player-switch', fromPlayerIndex: 0, toPlayerIndex: helperPlayerIndex },
    })
    expect(session.createSessionPrivateCursor().provisionalContinuationScopes)
      .toEqual(snapshot.sessionCursor.provisionalContinuationScopes)

    response = advanceSwitches(session, response)
    expect(response.interaction.stateId === 'wait' ? response.interaction.playerIndex : undefined)
      .toBe(helperPlayerIndex)
    response = advanceSwitches(session, session.resolveChoice(helperPlayerIndex, '__skip__'))

    expect(response.state.players[0]).toMatchObject({
      rooms: 2,
      resources: { clay: 2, reed: 1, stone: 2 },
    })
    expect(response.state.log.filter(
      (entry) => entry.key === 'log.provisionalContinuationRollback',
    )).toHaveLength(1)
    expect(session.createSessionPrivateCursor().provisionalContinuationScopes)
      .toEqual([expect.objectContaining({ id: parent?.id, guarded: true })])
    expect(session.resolveChoice(0, construct!.value).ok).toBe(false)
    expect(response.scores).toHaveLength(2)
  })

  it('rejects a room plan that breaks a guarded Renovate host', () => {
    const session = setup({ buildingTycoon: false, clay: 0, reed: 0, stone: 3 })
    const helperPlayerIndex = registerNestedConstructHelper(session, { clay: 3, reed: 1 })

    let response = session.takeAction(0, 'house-redevelopment')
    expect(response.interaction.stateId).toBe('wait')
    if (response.interaction.stateId !== 'wait') throw new Error('expected Construct choice')
    const construct = response.interaction.request.options.find(
      (option) => option.value !== '__skip__',
    )
    response = advanceSwitches(session, session.resolveChoice(0, construct!.value))
    expect(response.interaction.stateId).toBe('wait')
    if (response.interaction.stateId !== 'wait') throw new Error('expected helper choice')
    const accept = response.interaction.request.options.find(
      (option) => option.value !== '__skip__',
    )
    response = advanceSwitches(session, session.resolveChoice(helperPlayerIndex, accept!.value))
    expect(session.createSessionPrivateCursor().provisionalContinuationScopes)
      .toEqual([expect.objectContaining({ guarded: true })])
    expect(response.interaction.stateId === 'wait' ? response.interaction.request.kind : undefined)
      .toBe('farm-select')
    if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'farm-select') {
      throw new Error('expected room selection')
    }
    assertRejectedUnchanged(session, () => session.commitSelectionChoice(0, { rooms: [{ row: -1, col: -1 }] }))
    assertRejectedUnchanged(session, () => session.commitSelectionChoice(0, { rooms: [{ row: -1, col: -1 }] }))
    expect(session.createSessionPrivateCursor().failedAuthoritativeCommands).toEqual([])
    const room = response.interaction.request.farm.selectableTiles[0]!

    response = session.commitSelectionChoice(0, { rooms: [room] })

    expect(response).toMatchObject({ ok: false, error: 'commandRejected' })
    expect(session.getOutcomeRehearsalOffer(0)).toBeUndefined()
    expect(response.state.players[0]).toMatchObject({
      houseType: 'clay',
      rooms: 2,
      resources: { clay: 5, reed: 2, stone: 3 },
    })
    expect(response.interaction.stateId === 'wait' ? response.interaction.request.kind : undefined)
      .toBe('farm-select')
    if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'farm-select') {
      throw new Error('expected restored room selection')
    }
    expect(response.interaction.request.farm.selectableTiles).not.toContainEqual(room)
    expect(response.interaction.rejectedCommandKeys).toEqual(
      session.createSessionPrivateCursor().failedAuthoritativeCommands.map((entry) => entry.commandKey),
    )
    session.updatePlayerName(0, 'Renamed player')
    response = session.getState()
    if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'farm-select') {
      throw new Error('expected restored room selection after rename')
    }
    expect(response.interaction.request.farm.selectableTiles).not.toContainEqual(room)
    expect(response.state.log.filter(
      (entry) => entry.key === 'log.provisionalContinuationRollback',
    )).toHaveLength(0)
    expect(response.state.log.filter(
      (entry) => entry.key === 'log.provisionalContinuationCommandRejected',
    )).toHaveLength(1)
    expect(session.createSessionPrivateCursor().provisionalContinuationScopes)
      .toEqual([expect.objectContaining({ guarded: true })])
    expect(session.commitSelectionChoice(0, { rooms: [room] }).ok).toBe(false)
    expect(response.scores).toHaveLength(2)
  })

  it('declines the optional Construct after every guarded room plan fails', () => {
    const session = setup({ buildingTycoon: false, clay: 0, reed: 0, stone: 3 })
    const helperPlayerIndex = registerNestedConstructHelper(session, { clay: 3, reed: 1 })

    let response = session.takeAction(0, 'house-redevelopment')
    if (response.interaction.stateId !== 'wait') throw new Error('expected Construct choice')
    const construct = response.interaction.request.options.find(
      (option) => option.value !== '__skip__',
    )
    response = advanceSwitches(session, session.resolveChoice(0, construct!.value))
    if (response.interaction.stateId !== 'wait') throw new Error('expected helper choice')
    const accept = response.interaction.request.options.find(
      (option) => option.value !== '__skip__',
    )
    response = advanceSwitches(session, session.resolveChoice(helperPlayerIndex, accept!.value))

    const rejectedRooms = []
    while (
      response.interaction.stateId === 'wait' &&
      response.interaction.request.kind === 'farm-select'
    ) {
      const room = response.interaction.request.farm.selectableTiles[0]
      if (!room) break
      rejectedRooms.push(room)
      response = session.commitSelectionChoice(0, { rooms: [room] })
    }

    expect(rejectedRooms).toHaveLength(3)
    expect(response.ok).toBe(true)
    expect(response.state.players[0]).toMatchObject({
      houseType: 'stone',
      rooms: 2,
      resources: { clay: 2, reed: 0, stone: 1 },
    })
    expect(response.state.log.filter(
      (entry) => entry.key === 'log.provisionalContinuationRollback',
    )).toHaveLength(1)
    expect(response.publicEventCancellations?.[0]?.canceledEventIds.length).toBeGreaterThan(0)
    expect(session.createSessionPrivateCursor().provisionalContinuationScopes).toEqual([])
  })

  it('settles effects triggered by automatically declining Construct', () => {
    const session = setup({ buildingTycoon: false, clay: 0, reed: 0, stone: 3 })
    const helperPlayerIndex = registerNestedConstructHelper(session, { clay: 3, reed: 1 })
    session.withCtx(() => requireActiveCardRegistry('automatic decline settlement test').setEffect({
      id: 'D014_HammerCrusher',
      resolveChoice: (state, player, choice, context) => {
        if (choice !== '__skip__') return
        player.resources.stone = 0
        rollAndCacheCardPick(
          state,
          player,
          '__TEST_automatic_decline__',
          'pick',
          ['left', 'right'],
          context.reportProtectedObservation,
        )
      },
    }))

    let response = session.takeAction(0, 'house-redevelopment')
    if (response.interaction.stateId !== 'wait') throw new Error('expected Construct choice')
    const construct = response.interaction.request.options.find(
      (option) => option.value !== '__skip__',
    )
    response = advanceSwitches(session, session.resolveChoice(0, construct!.value))
    if (response.interaction.stateId !== 'wait') throw new Error('expected helper choice')
    const accept = response.interaction.request.options.find(
      (option) => option.value !== '__skip__',
    )
    response = advanceSwitches(session, session.resolveChoice(helperPlayerIndex, accept!.value))

    while (
      response.interaction.stateId === 'wait' &&
      response.interaction.request.kind === 'farm-select'
    ) {
      const room = response.interaction.request.farm.selectableTiles[0]
      if (!room) break
      response = session.commitSelectionChoice(0, { rooms: [room] })
    }

    expect(response.state.players[0]).toMatchObject({
      houseType: 'clay',
      rooms: 2,
      resources: { clay: 2, reed: 1, stone: 3 },
    })
    expect(response.state.players[0]!.cardStates.__TEST_automatic_decline__).toBeUndefined()
    expect(response.interaction.stateId === 'wait' ? response.interaction.sourceCard : undefined)
      .toBe('D014_HammerCrusher')
    expect(response.publicEventCancellations?.some(
      (entry) => entry.canceledEventIds.length > 0,
    )).toBe(true)
    expect(session.resolveChoice(0, '__skip__').ok).toBe(false)
  })

  it('merges a successful child into a successful guarded parent', () => {
    const session = setup({ buildingTycoon: false, clay: 0, reed: 0, stone: 3 })
    const helperPlayerIndex = registerNestedConstructHelper(session, { clay: 3, reed: 2 })

    let response = session.takeAction(0, 'house-redevelopment')
    expect(response.interaction.stateId).toBe('wait')
    if (response.interaction.stateId !== 'wait') throw new Error('expected Construct choice')
    const construct = response.interaction.request.options.find(
      (option) => option.value !== '__skip__',
    )
    response = advanceSwitches(session, session.resolveChoice(0, construct!.value))
    expect(response.interaction.stateId).toBe('wait')
    if (response.interaction.stateId !== 'wait') throw new Error('expected helper choice')
    const accept = response.interaction.request.options.find(
      (option) => option.value !== '__skip__',
    )
    response = advanceSwitches(session, session.resolveChoice(helperPlayerIndex, accept!.value))

    expect(session.createSessionPrivateCursor().provisionalContinuationScopes)
      .toEqual([expect.objectContaining({ guarded: true })])
    expect(response.interaction.stateId === 'wait' ? response.interaction.request.kind : undefined)
      .toBe('farm-select')
    if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'farm-select') {
      throw new Error('expected room selection')
    }
    const room = response.interaction.request.farm.selectableTiles[0]!

    response = advanceSwitches(session, session.commitSelectionChoice(0, { rooms: [room] }))
    if (
      response.interaction.stateId === 'wait' &&
      response.interaction.request.kind === 'choice'
    ) {
      response = advanceSwitches(session, session.resolveChoice(0, '__skip__'))
    }

    expect(response.ok).toBe(true)
    expect(response.state.players[0]).toMatchObject({
      houseType: 'stone',
      rooms: 3,
      resources: { clay: 0, reed: 0, stone: 0 },
    })
    expect(response.state.log.filter(
      (entry) => entry.key === 'log.provisionalContinuationRollback',
    )).toHaveLength(0)
    expect(response.scores).toHaveLength(2)
    expect(session.createSessionPrivateCursor().provisionalContinuationScopes).toEqual([])
  })

  it('rolls a successful child back with an unguarded parent', () => {
    const session = setup({ buildingTycoon: false, clay: 0, reed: 0, stone: 1 })
    const helperPlayerIndex = registerNestedConstructHelper(session, { clay: 3, reed: 2 })

    let response = session.takeAction(0, 'house-redevelopment')
    expect(response.interaction.stateId).toBe('wait')
    if (response.interaction.stateId !== 'wait') throw new Error('expected Construct choice')
    const construct = response.interaction.request.options.find(
      (option) => option.value !== '__skip__',
    )
    response = advanceSwitches(session, session.resolveChoice(0, construct!.value))
    expect(response.interaction.stateId).toBe('wait')
    if (response.interaction.stateId !== 'wait') throw new Error('expected helper choice')
    const accept = response.interaction.request.options.find(
      (option) => option.value !== '__skip__',
    )
    response = session.resolveChoice(helperPlayerIndex, accept!.value)
    expect(response.interaction).toMatchObject({
      promptKey: 'ui.confirmPlayerSwitch',
      request: { kind: 'confirm-player-switch', fromPlayerIndex: helperPlayerIndex, toPlayerIndex: 0 },
    })
    response = advanceSwitches(session, response)

    expect(session.createSessionPrivateCursor().provisionalContinuationScopes)
      .toEqual([expect.objectContaining({ guarded: false })])
    expect(response.interaction.stateId === 'wait' ? response.interaction.request.kind : undefined)
      .toBe('farm-select')
    if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'farm-select') {
      throw new Error('expected room selection')
    }
    const room = response.interaction.request.farm.selectableTiles[0]!
    response = advanceSwitches(session, session.commitSelectionChoice(0, { rooms: [room] }))

    expect(response.ok).toBe(true)
    expect(response.state.players[0]).toMatchObject({
      houseType: 'clay',
      rooms: 2,
      resources: { clay: 2, reed: 1, stone: 1 },
    })
    expect(response.state.log.filter(
      (entry) => entry.key === 'log.provisionalContinuationRollback',
    )).toHaveLength(1)
    expect(response.scores).toHaveLength(2)
    expect(session.createSessionPrivateCursor().provisionalContinuationScopes).toEqual([])
    expect(session.resolveChoice(0, construct!.value).ok).toBe(false)
  })

  it('blocks unrelated anytime and protected observations under a nested guard', () => {
    const session = setup({ buildingTycoon: false, clay: 3, reed: 1, stone: 1 })
    registerNestedConstructHelper(session, { clay: 0, reed: 0 })
    const anytimeId = registerNoopAnytime(session)
    expect(session.withCtx(() => session.listAnytimeEntries()).map((entry) => entry.descriptor.id)).toContain(anytimeId)

    let response = session.takeAction(0, 'house-redevelopment')
    expect(response.interaction.stateId).toBe('wait')
    if (response.interaction.stateId !== 'wait') throw new Error('expected Construct choice')
    const construct = response.interaction.request.options.find(
      (option) => option.value !== '__skip__',
    )
    response = session.resolveChoice(0, construct!.value)

    expect(session.createSessionPrivateCursor().provisionalContinuationScopes.map(
      (scope) => scope.guarded,
    )).toEqual([false, true])
    expect(response.interaction.anytimeActions.map((entry) => entry.id)).not.toContain(anytimeId)
    expect(session.takeAnytimeAction(response.interaction.playerIndex, anytimeId).ok).toBe(false)

    const recipient = response.interaction.playerIndex
    const hidden = session.devDrawCard(recipient, 'A001_Shelter')
    expect(hidden.ok).toBe(false)
    expect(hidden.state.players[recipient]!.minorHand).not.toContain('A001_Shelter')
    expect(hidden.privateEvents).toBeUndefined()
    expect(hidden.scores).toHaveLength(2)
    expect(hidden.state.log.filter(
      (entry) => entry.key === 'log.provisionalContinuationRollback',
    )).toHaveLength(0)
    expect(session.createSessionPrivateCursor().provisionalContinuationScopes.map(
      (scope) => scope.guarded,
    )).toEqual([false, true])
  })

  it('rederives the parent guard from the child checkpoint after child abort', () => {
    const session = setup({ buildingTycoon: false, clay: 0, reed: 0, stone: 1 })
    const helperPlayerIndex = registerNestedConstructHelper(
      session,
      { clay: 3, reed: 1 },
      { stone: 2 },
    )

    let response = session.takeAction(0, 'house-redevelopment')
    expect(response.interaction.stateId).toBe('wait')
    if (response.interaction.stateId !== 'wait') throw new Error('expected Construct choice')
    const construct = response.interaction.request.options.find(
      (option) => option.value !== '__skip__',
    )
    response = advanceSwitches(session, session.resolveChoice(0, construct!.value))

    expect(session.createSessionPrivateCursor().provisionalContinuationScopes.map(
      (scope) => scope.guarded,
    )).toEqual([true, false])
    expect(response.interaction.stateId).toBe('wait')

    response = advanceSwitches(session, session.resolveChoice(helperPlayerIndex, '__skip__'))

    expect(response.state.players[0]!.resources).toMatchObject({ clay: 2, reed: 1, stone: 1 })
    expect(response.state.log.filter(
      (entry) => entry.key === 'log.provisionalContinuationRollback',
    )).toHaveLength(1)
    expect(response.scores).toHaveLength(2)
    expect(session.createSessionPrivateCursor().provisionalContinuationScopes)
      .toEqual([expect.objectContaining({ guarded: false })])
  })

  it('D014 S1 gains clay and reed before the optional Build Rooms is declined', () => {
    const session = setup({
      buildingTycoon: false,
      playerCount: 4,
      clay: 3,
      reed: 2,
      stone: 3,
    })

    let response = session.takeAction(0, 'house-redevelopment')
    expect(response.interaction.stateId).toBe('wait')
    expect(response.state.players[0]!.resources).toMatchObject({ clay: 5, reed: 3, stone: 3 })
    response = advanceSwitches(session, session.resolveChoice(0, '__skip__'))

    expect(response.state.players[0]).toMatchObject({
      houseType: 'stone',
      rooms: 2,
      resources: { clay: 5, reed: 2, stone: 1 },
    })
  })

  it('D014 S2 builds a clay room and then renovates every room to stone', () => {
    const session = setup({
      buildingTycoon: false,
      playerCount: 4,
      clay: 3,
      reed: 2,
      stone: 3,
    })
    let response = session.takeAction(0, 'house-redevelopment')
    if (response.interaction.stateId !== 'wait') throw new Error('expected Construct choice')
    const construct = response.interaction.request.options.find((option) => option.value !== '__skip__')
    response = session.resolveChoice(0, construct!.value)
    if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'farm-select') {
      throw new Error('expected room selection')
    }
    const room = response.interaction.request.farm.selectableTiles[0]!

    response = advanceSwitches(session, session.commitSelectionChoice(0, { rooms: [room] }))

    expect(response.ok).toBe(true)
    expect(response.state.players[0]).toMatchObject({
      houseType: 'stone',
      rooms: 3,
      resources: { clay: 0, reed: 0, stone: 0 },
    })
  })

  it('D014 S3 requires explicit undo when accepted construction leaves renovation impossible', () => {
    const session = setup({ buildingTycoon: false, playerCount: 4, clay: 3, reed: 1, stone: 3 })
    let response = advanceSwitches(session, session.takeAction(0, 'house-redevelopment'))
    const construct = response.interaction.request.options?.find((option) => option.value !== '__skip__')
    expect(construct).toBeDefined()
    response = session.resolveChoice(0, construct!.value)
    const room = response.interaction.request.farm.selectableTiles[0]!
    response = session.commitSelectionChoice(0, { rooms: [room] })
    expect(response.ok, response.error).toBe(true)
    expect(response.interaction.request.kind).toBe('engine-blocked')
    expect(response.state.players[0]).toMatchObject({
      houseType: 'clay', rooms: 3,
      resources: { clay: 0, reed: 0, stone: 3 },
    })

    const fallback = session.undoAction()
    expect(fallback.ok).toBe(true)
    expect(fallback.interaction).toMatchObject({
      stateId: 'idle',
      allowedCommands: ['takeAction', 'takeAnytimeAction'],
    })
    expect(fallback.state.players[0]).toMatchObject({
      houseType: 'clay',
      rooms: 2,
      resources: { clay: 3, reed: 1, stone: 3 },
    })
    expect(fallback.state.actionSpaces.find((space) => space.id === 'house-redevelopment')?.takenBy)
      .toEqual([])
    expect(fallback.state.events.some((event) =>
      event.type === 'worker.placed' && event.spaceId === 'house-redevelopment',
    )).toBe(false)
    expect(fallback.publicEventCancellations?.some(
      (entry) => entry.reason === 'undoAction' && entry.canceledEventIds.length > 0,
    )).toBe(true)
  })

  it('D014 S4 does not trigger on a wood-to-clay renovation', () => {
    const session = setup({ buildingTycoon: false, playerCount: 4 })
    const state = session.getState().state
    const actor = state.players[0]!
    actor.houseType = 'wood'
    actor.resources = { ...actor.resources, clay: 2, reed: 1, stone: 0 }
    session.loadState(state)

    const response = session.takeAction(0, 'house-redevelopment')

    expect(response.ok).toBe(true)
    expect(response.state.players[0]).toMatchObject({
      houseType: 'clay',
      rooms: 2,
      resources: { clay: 0, reed: 0, stone: 0 },
    })
  })
})
