import { withActiveRegistry } from '../../shared/cards/active-registry'
import { createOfficialCardRegistry } from '../../shared/cards/__tests__/card-environment'
import type { EventSink } from '../../shared/contract/events'
import { describe, expect, it } from 'vitest'

import '../../shared/cards/C/C146_WorkshopAssistant'

import { GameSession } from '../game/authoritative-session'
import { confirmPlayerSwitch } from './_helpers/pending-confirms'
import { revealRoundSpaces } from './_helpers/session-fixtures'
import {
  executeCardListener,
  getRegisteredCardListeners,
  type CardListenerContext,
} from '../../shared/cards/card-listeners'
import {
  readCardExtraData,
  readCardResourceStats,
} from '../../shared/cards/helpers/card-state'
import { setWorkersAtHome } from '../../shared/domain/player'
import { runCardEffectHook } from '../../shared/cards/card-effects'
import { getActionDefinition } from '../../shared/actions/index'
import type {
  ActionExecutionContext,
  ActionFlow,
  ActionSpace,
  GameState,
  PlayerState,
} from '../../shared/contract/types'

const eventSink: EventSink = { emit: () => undefined, emitMany: () => undefined }
const CARD_ID = 'C146_WorkshopAssistant'
const CHOOSE_PAIRS_ACTION_ID = 'card_C146_WorkshopAssistant_choosePairs'

const setupRenovationWithStoredPairs = (
  pairs: string[],
  actionId: 'house-redevelopment' | 'farm-redevelopment' = 'house-redevelopment',
) => {
  const session = new GameSession(42, undefined, { playerCount: 2 })
  const state = session.getState().state
  state.round = actionId === 'farm-redevelopment' ? 10 : 6
  state.currentPlayerIndex = 1
  const space = state.actionSpaces.find((entry) => entry.id === actionId)
  if (space) {
    space.roundAvailable = 1
    space.takenBy = []
  }
  const owner = state.players[0]!
  const actor = state.players[1]!
  owner.occupationPlayed.push(CARD_ID)
  owner.playedCards = [`occupation:${CARD_ID}`]
  owner.cardStates = { [CARD_ID]: { extraData: { pairs } } }
  for (const player of [owner, actor]) {
    player.resources.clay = 10
    player.resources.reed = 10
    player.resources.stone = 10
    player.resources.wood = 10
    player.resources.food = 10
    player.houseType = 'wood'
    player.rooms = 2
    player.minorHand = ['__test_placeholder__']
    player.occupationHand = ['__test_placeholder__']
  }
  revealRoundSpaces(state, actionId)
  session.loadState(state)
  return { session, owner, actor }
}

const driveOpponentRenovationToC146 = (
  session: GameSession,
  actionId: 'house-redevelopment' | 'farm-redevelopment' = 'house-redevelopment',
) => {
  let resp = session.takeAction(1, actionId)
  let safety = 20
  while (resp.interaction.stateId === 'wait' && safety-- > 0) {
    if (resp.interaction.request.kind === 'confirm-player-switch') {
      resp = confirmPlayerSwitch(session)
      continue
    }
    if (resp.interaction.sourceCard === CARD_ID) return resp
    const options = resp.interaction.request.options ?? []
    const skip = options.find((option) => option.value === '__skip__')
    if (skip) {
      resp = session.resolveChoice(resp.interaction.playerIndex, '__skip__')
      continue
    }
    const clay = options.find((option) => option.value === 'clay')
    const first = clay ?? options[0]
    if (!first) break
    resp = session.resolveChoice(resp.interaction.playerIndex, first.value)
  }
  return resp
}

const createPlayer = (id = 'p1'): PlayerState =>
  ({
    id,
    name: id,
    color: 'red',
    resources: {
      wood: 0, clay: 0, reed: 0, stone: 0, food: 0,
      grain: 0, vegetable: 0, sheep: 0, boar: 0, cattle: 0, begging: 0,
    },
    workers: [
      { id: '1', isActive: true, isNewborn: false },
      { id: '2', isActive: true, isNewborn: false },
    ],
    rooms: 2, houseType: 'wood' as const,
    fields: [], fences: 0,
    roomTiles: [{ row: 0, col: 0 }, { row: 1, col: 0 }],
    stableTiles: [],
    improvements: [], minorHand: [], minorPlayed: [],
    occupationHand: [], occupationPlayed: [CARD_ID],
    houseAnimals: {}, stableAnimals: {},
    pastures: [], fenceSegments: [],
    majorEffects: { wellRounds: 0 }, startPlayer: false,
    activeModifiers: [],
    cardStates: {},
  }) as unknown as PlayerState

const createSpace = (id: string): ActionSpace =>
  ({
    id,
    nameKey: `actions.${id}.name`,
    descriptionKey: `actions.${id}.description`,
    roundAvailable: 1,
    gainPerRound: {},
    canBeExecutedByPlayer: () => true,
    execute: () => ({ type: 'ok' as const }),
    resources: {
      wood: 0, clay: 0, reed: 0, stone: 0,
      food: 0, grain: 0, vegetable: 0, sheep: 0, boar: 0, cattle: 0, begging: 0,
    },
    takenBy: [],
  }) as unknown as ActionSpace

const createState = (players: PlayerState[]): GameState =>
  ({
    round: 3,
    currentPlayerIndex: 0,
    players,
    actionSpaces: [],
    log: [],
    roundActionOrder: Array.from({ length: 14 }).map(() => null),
    gameSeed: 1,
    availableMajorImprovements: [],
    futureMeeples: [],
    pendingFutureMeeples: [],
    gameOver: false,
    workPhaseObtainedResources: {},
  }) as unknown as GameState

describe('C146 — multi-select pairs (onBuy)', () => {
  it('n=0 (no improvements built): onBuy is a no-op', () => {
    const ruleRegistry = createOfficialCardRegistry()
    const player = createPlayer()
    player.minorPlayed = []
    player.improvements = []
    const state = createState([player])

    const flow = withActiveRegistry(ruleRegistry, () => runCardEffectHook(state, player, CARD_ID, 'onBuy'))
    expect(flow).toBeNull()
  })

  it('n=6 (>=6 improvements): auto-stores all 6 pairs without emitting choice', () => {
    const ruleRegistry = createOfficialCardRegistry()
    const player = createPlayer()
    player.minorPlayed = Array.from({ length: 8 }, (_, i) => `FAKE_MINOR_${i}`)
    const state = createState([player])

    const flow = withActiveRegistry(ruleRegistry, () => runCardEffectHook(state, player, CARD_ID, 'onBuy'))
    expect(flow).not.toBeNull()
    const leaf = flow as Extract<ActionFlow, { type: 'leaf' }>
    expect(leaf.type).toBe('leaf')
    expect(leaf.actionId).toBe(CHOOSE_PAIRS_ACTION_ID)
    expect(leaf.sourceCard).toBe(CARD_ID)

    const def = getActionDefinition(CHOOSE_PAIRS_ACTION_ID)
    expect(def).toBeDefined()
    const result = withActiveRegistry(ruleRegistry, () => def!.execute({
      state,
      player,
      space: createSpace(CHOOSE_PAIRS_ACTION_ID),
      params: {},
      eventSink,
    } as unknown as ActionExecutionContext))

    expect(result.type).toBe('ok')
    expect(player.resources.wood).toBe(0)
    expect(player.resources.clay).toBe(0)
    expect(player.resources.reed).toBe(0)
    expect(player.resources.stone).toBe(0)
    expect(player.cardStates?.[CARD_ID]?.extraData?.pairs).toEqual(['WC', 'WR', 'WS', 'CR', 'CS', 'RS'])
  })

  it('n=3: emits choice with needed=3, accepts WC,CS,RS and stores pairs', () => {
    const ruleRegistry = createOfficialCardRegistry()
    const player = createPlayer()
    player.minorPlayed = ['M1', 'M2', 'M3']
    const state = createState([player])

    const def = getActionDefinition(CHOOSE_PAIRS_ACTION_ID)!
    const ctx = {
      state,
      player,
      space: createSpace(CHOOSE_PAIRS_ACTION_ID),
      params: {},
      eventSink,
    } as unknown as ActionExecutionContext

    const initial = withActiveRegistry(ruleRegistry, () => def.execute(ctx))
    expect(initial.type).toBe('request')
    if (initial.type !== 'request') return
    expect(initial.request.kind).toBe('choice')
    if (initial.request.kind !== 'choice') return
    expect(initial.promptKey).toBe('ui.interactionWorkshopAssistantSelect')
    expect(initial.promptParams).toEqual({ needed: 3 })
    expect(initial.request.options).toHaveLength(6)
    expect(initial.request.options.every((o) => o.sourceCard === CARD_ID)).toBe(true)
    expect(initial.request.options.map((o) => o.value)).toEqual([
      'WC', 'WR', 'WS', 'CR', 'CS', 'RS',
    ])

    const resolved = withActiveRegistry(ruleRegistry, () => def.resolveChoice!(ctx, 'WC,CS,RS'))
    expect(resolved.type).toBe('ok')
    expect(player.resources.wood).toBe(0)
    expect(player.resources.clay).toBe(0)
    expect(player.resources.reed).toBe(0)
    expect(player.resources.stone).toBe(0)
    expect(player.cardStates?.[CARD_ID]?.extraData?.pairs).toEqual(['WC', 'CS', 'RS'])
  })

  it('n=3 with insufficient selections (WC only): re-emits same choice', () => {
    const ruleRegistry = createOfficialCardRegistry()
    const player = createPlayer()
    player.minorPlayed = ['M1', 'M2', 'M3']
    const state = createState([player])

    const def = getActionDefinition(CHOOSE_PAIRS_ACTION_ID)!
    const ctx = {
      state,
      player,
      space: createSpace(CHOOSE_PAIRS_ACTION_ID),
      params: {},
      eventSink,
    } as unknown as ActionExecutionContext

    const reEmit = withActiveRegistry(ruleRegistry, () => def.resolveChoice!(ctx, 'WC'))
    expect(reEmit.type).toBe('request')
    if (reEmit.type !== 'request') return
    expect(reEmit.request.kind).toBe('choice')
    if (reEmit.request.kind !== 'choice') return
    expect(reEmit.promptKey).toBe('ui.interactionWorkshopAssistantSelect')
    expect(reEmit.promptParams).toEqual({ needed: 3 })
    expect(reEmit.request.options).toHaveLength(6)
    expect(player.resources.wood).toBe(0)
    expect(player.resources.clay).toBe(0)
  })

  it('n=3: duplicate selections collapse and re-emit when unique count is short', () => {
    const ruleRegistry = createOfficialCardRegistry()
    const player = createPlayer()
    player.minorPlayed = ['M1', 'M2', 'M3']
    const state = createState([player])

    const def = getActionDefinition(CHOOSE_PAIRS_ACTION_ID)!
    const ctx = {
      state,
      player,
      space: createSpace(CHOOSE_PAIRS_ACTION_ID),
      params: {},
      eventSink,
    } as unknown as ActionExecutionContext

    const reEmit = withActiveRegistry(ruleRegistry, () => def.resolveChoice!(ctx, 'WC,WC,WC'))
    expect(reEmit.type).toBe('request')
    if (reEmit.type !== 'request') return
    expect(reEmit.request.kind).toBe('choice')
  })

  it('session onBuy accepts comma-joined n=3 pair selection', () => {
    const session = new GameSession(42, undefined, { playerCount: 2 })
    const state = session.getState().state
    state.currentPlayerIndex = 0
    state.round = 6
    for (const player of state.players) {
      player.minorHand = ['__test_placeholder__']
      player.occupationHand = ['__test_placeholder__']
      Object.assign(player.resources, { wood: 10, clay: 10, reed: 10, stone: 10, food: 10 })
      setWorkersAtHome(state, player, 2)
    }
    const player = state.players[0]!
    setWorkersAtHome(state, player, 2)
    player.occupationHand = [CARD_ID]
    player.minorPlayed = ['M1', 'M2', 'M3']
    player.resources.food = 10
    state.actionSpaces.find((space) => space.id === 'house-redevelopment')!.roundAvailable = 1
    revealRoundSpaces(state, 'house-redevelopment')
    session.loadState(state)

    let resp = session.takeAction(0, 'lessons')
    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return
    if (resp.interaction.sourceCard !== CARD_ID) {
      expect(resp.interaction.request.options?.some((option) => option.value === CARD_ID)).toBe(true)
      resp = session.resolveChoice(0, CARD_ID)
      expect(resp.interaction.stateId).toBe('wait')
      if (resp.interaction.stateId !== 'wait') return
    }
    expect(resp.interaction.sourceCard).toBe(CARD_ID)
    expect(resp.interaction.promptKey).toBe('ui.interactionWorkshopAssistantSelect')

    const beforeInvalid = JSON.stringify(session.getState().state.players[0])
    resp = session.resolveChoice(0, 'WC')
    expect(resp.interaction.stateId).toBe('wait')
    expect(JSON.stringify(session.getState().state.players[0])).toBe(beforeInvalid)
    resp = session.resolveChoice(0, 'WC,WC,CS')
    expect(resp.interaction.stateId).toBe('wait')
    expect(JSON.stringify(session.getState().state.players[0])).toBe(beforeInvalid)
    resp = session.resolveChoice(0, 'WC,CS,RS')
    expect(resp.ok).toBe(true)
    const livePlayer = resp.state.players[0]!
    expect(readCardExtraData<string[]>(livePlayer, CARD_ID, 'pairs')).toEqual(['WC', 'CS', 'RS'])
    for (const viewer of [livePlayer.id, resp.state.players[1]!.id, null]) {
      expect(session.buildSyncPayload(resp, viewer === null ? [] : [viewer]).state.players[0]!.cardStatePresentation[CARD_ID]?.resourceGroups)
        .toEqual([{ wood: 1, clay: 1 }, { clay: 1, stone: 1 }, { reed: 1, stone: 1 }])
    }
    expect(livePlayer.resources.wood).toBe(10)
    expect(livePlayer.resources.clay).toBe(10)
    expect(livePlayer.resources.reed).toBe(10)
    expect(livePlayer.resources.stone).toBe(10)
    expect(resp.state.log).toEqual(expect.arrayContaining([
      expect.objectContaining({
        key: 'log.cardResourcePairsStored',
        params: expect.objectContaining({
          player: 'Player 1',
          cardId: CARD_ID,
          pairs: [{ wood: 1, clay: 1 }, { clay: 1, stone: 1 }, { reed: 1, stone: 1 }],
        }),
      }),
    ]))
    resp = confirmPlayerSwitch(session)
    expect(resp.state.currentPlayerIndex).toBe(1)
    resp = driveOpponentRenovationToC146(session)
    expect(resp.state.players[1]!.houseType).toBe('clay')
    expect(resp.interaction.playerIndex).toBe(0)
    resp = session.resolveChoice(0, resp.interaction.request.options!.find((option) => option.value !== '__skip__')!.value)
    expect(resp.ok).toBe(true)
    expect(resp.state.players[0]!.resources).toMatchObject({ wood: 11, clay: 11, reed: 10, stone: 10 })
    expect(readCardExtraData(resp.state.players[0]!, CARD_ID, 'pairs')).toEqual(['CS', 'RS'])
    for (const viewer of [livePlayer.id, resp.state.players[1]!.id, null]) {
      expect(session.buildSyncPayload(resp, viewer === null ? [] : [viewer]).state.players[0]!.cardStatePresentation[CARD_ID]?.resourceGroups)
        .toEqual([{ clay: 1, stone: 1 }, { reed: 1, stone: 1 }])
    }
    expect(resp.state.events).toContainEqual(expect.objectContaining({
      type: 'resource.moved', sourceCardId: CARD_ID, resources: { wood: 1, clay: 1 },
    }))
    resp = confirmPlayerSwitch(session)
    expect(resp.interaction.playerIndex).toBe(1)
  })

  it('opponent renovation lets owner take one stored pair', () => {
    const { session } = setupRenovationWithStoredPairs(['WC'])
    const resp = driveOpponentRenovationToC146(session)
    expect(resp.interaction.stateId).toBe('wait')
    expect(resp.interaction.playerIndex).toBe(0)
    expect(resp.interaction.sourceCard).toBe(CARD_ID)
    expect(resp.interaction.request.options?.some((option) => option.value !== '__skip__')).toBe(true)
  })

  it('accepting a single stored pair moves resources through standard card gain semantics', () => {
    const { session } = setupRenovationWithStoredPairs(['WC'])
    const beforeOwner = session.getState().state.players[0]!
    const beforeWood = beforeOwner.resources.wood
    const beforeClay = beforeOwner.resources.clay
    const resp = driveOpponentRenovationToC146(session)
    const accept = resp.interaction.request.options?.find((option) => option.value !== '__skip__')
    expect(accept).toBeDefined()

    const taken = session.resolveChoice(0, accept!.value)
    const liveOwner = taken.state.players[0]!
    expect(readCardExtraData<string[]>(liveOwner, CARD_ID, 'pairs')).toEqual([])
    expect(liveOwner.resources.wood).toBe(beforeWood + 1)
    expect(liveOwner.resources.clay).toBe(beforeClay + 1)
    expect(liveOwner.stats.resourcesFromCards).toMatchObject({ wood: 1, clay: 1 })
    expect(taken.state.events).toEqual(expect.arrayContaining([
      expect.objectContaining({
        type: 'resource.moved',
        resources: { wood: 1, clay: 1 },
        from: { kind: 'card', playerId: liveOwner.id, cardId: CARD_ID },
        to: { kind: 'player', playerId: liveOwner.id },
        reason: 'cardEffect',
        sourceActionId: 'gain',
        sourceCardId: CARD_ID,
      }),
    ]))
    expect(readCardResourceStats(liveOwner, CARD_ID)?.used ?? 0).toBe(1)
    expect(readCardResourceStats(liveOwner, CARD_ID)?.gained).toMatchObject({ wood: 1, clay: 1 })
  })

  it('opponent renovation owner prompt cannot undo past the player-switch boundary', () => {
    const { session } = setupRenovationWithStoredPairs(['WC'])
    const resp = driveOpponentRenovationToC146(session)
    expect(resp.interaction.stateId).toBe('wait')
    expect(resp.interaction.playerIndex).toBe(0)
    expect(resp.interaction.sourceCard).toBe(CARD_ID)
    expect(resp.interaction.allowedCommands).not.toContain('undoStep')
    expect(resp.interaction.allowedCommands).not.toContain('undoAction')
    expect(resp.historyLength).toBe(0)
    expect(resp.hasActionStartSnapshot).toBe(false)

    const undoStep = session.undoStep()
    expect(undoStep.ok).toBe(false)
    expect(undoStep.ok ? '' : undoStep.error).toBe('no history to undo')

    const undoAction = session.undoAction()
    expect(undoAction.ok).toBe(false)
    expect(undoAction.ok ? '' : undoAction.error).toBe('no action snapshot')
  })

  it('opponent renovation confirms before returning from owner choice to acting player choice', () => {
    const { session } = setupRenovationWithStoredPairs(['WC', 'RS'])
    let resp = session.takeAction(1, 'house-redevelopment')
    let safety = 20
    while (resp.interaction.stateId === 'wait' && safety-- > 0) {
      if (resp.interaction.request.kind === 'confirm-player-switch') {
        resp = confirmPlayerSwitch(session)
        continue
      }
      if (resp.interaction.sourceCard === CARD_ID) break
      const options = resp.interaction.request.options ?? []
      const skip = options.find((option) => option.value === '__skip__')
      if (skip) {
        resp = session.resolveChoice(resp.interaction.playerIndex, '__skip__')
        continue
      }
      const clay = options.find((option) => option.value === 'clay')
      const first = clay ?? options[0]
      if (!first) break
      resp = session.resolveChoice(resp.interaction.playerIndex, first.value)
    }

    expect(resp.interaction.stateId).toBe('wait')
    expect(resp.interaction.playerIndex).toBe(0)
    expect(resp.interaction.sourceCard).toBe(CARD_ID)
    const accept = resp.interaction.request.options?.find((option) => option.value !== '__skip__')
    expect(accept).toBeDefined()

    resp = session.resolveChoice(0, accept!.value)

    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return
    expect(resp.interaction.request.kind).toBe('confirm-player-switch')
    expect(resp.interaction.request.fromPlayerIndex).toBe(0)
    expect(resp.interaction.request.toPlayerIndex).toBe(1)
  })

  it('opponent farm-redevelopment renovation also lets owner take one stored pair', () => {
    const { session } = setupRenovationWithStoredPairs(['WC'], 'farm-redevelopment')
    const resp = driveOpponentRenovationToC146(session, 'farm-redevelopment')
    expect(resp.interaction.stateId).toBe('wait')
    expect(resp.interaction.playerIndex).toBe(0)
    expect(resp.interaction.sourceCard).toBe(CARD_ID)
  })

  it('card-sourced opponent renovation also lets owner take one stored pair', () => {
    const { session } = setupRenovationWithStoredPairs(['WC'])
    const state = session.getState().state
    const owner = state.players[0]!
    const actor = state.players[1]!
    const listener = session.withCtx(() => getRegisteredCardListeners()).find((entry) => entry.id === 'C146-workshop-assistant-after-opponent-renovation')!
    const result = session.withCtx(() => executeCardListener(listener, {
      state,
      player: actor,
      ownerPlayer: owner,
      space: { id: 'B001_UpscaleLifestyle' },
      actionId: 'renovate-house',
      phase: 'after',
      sourceCard: 'B001_UpscaleLifestyle',
      transactionEvents: [],
    } as unknown as CardListenerContext))
    expect(result?.sourceCard).toBe(CARD_ID)
    expect(result?.flow).toBeDefined()
  })

  it('owner self renovation does not trigger stored pair take', () => {
    const { session } = setupRenovationWithStoredPairs(['WC'])
    const state = session.getState().state
    state.currentPlayerIndex = 0
    session.loadState(state)
    const resp = session.takeAction(0, 'house-redevelopment')
    const liveOwner = session.getState().state.players[0]!
    expect(resp.interaction.sourceCard).not.toBe(CARD_ID)
    expect(readCardExtraData<string[]>(liveOwner, CARD_ID, 'pairs')).toEqual(['WC'])
  })

  it('opponent renovation does not trigger when there are no stored pairs', () => {
    const { session } = setupRenovationWithStoredPairs([])
    const resp = driveOpponentRenovationToC146(session)
    const liveOwner = session.getState().state.players[0]!
    expect(resp.interaction.stateId === 'wait' ? resp.interaction.sourceCard : undefined).not.toBe(CARD_ID)
    expect(readCardExtraData<string[]>(liveOwner, CARD_ID, 'pairs')).toEqual([])
    expect(readCardResourceStats(liveOwner, CARD_ID)?.used ?? 0).toBe(0)
  })

  it('skipping opponent renovation take leaves stored pairs and used stats unchanged', () => {
    const { session } = setupRenovationWithStoredPairs(['WC'])
    const resp = driveOpponentRenovationToC146(session)
    expect(resp.interaction.sourceCard).toBe(CARD_ID)
    session.resolveChoice(0, '__skip__')
    const liveOwner = session.getState().state.players[0]!
    expect(readCardExtraData<string[]>(liveOwner, CARD_ID, 'pairs')).toEqual(['WC'])
    expect(readCardResourceStats(liveOwner, CARD_ID)?.used ?? 0).toBe(0)
  })

  it('accepting opponent renovation take removes exactly one pair and records use', () => {
    const { session } = setupRenovationWithStoredPairs(['WC', 'RS'])
    const beforeOwner = session.getState().state.players[0]!
    const beforeWood = beforeOwner.resources.wood
    const beforeClay = beforeOwner.resources.clay
    const resp = driveOpponentRenovationToC146(session)
    const accept = resp.interaction.request.options?.find((option) => option.value !== '__skip__')
    expect(accept).toBeDefined()
    session.resolveChoice(0, accept!.value)
    const liveOwner = session.getState().state.players[0]!
    expect(readCardExtraData<string[]>(liveOwner, CARD_ID, 'pairs')).toEqual(['RS'])
    expect(liveOwner.resources.wood).toBe(beforeWood + 1)
    expect(liveOwner.resources.clay).toBe(beforeClay + 1)
    expect(readCardResourceStats(liveOwner, CARD_ID)?.used ?? 0).toBe(1)
    expect(readCardResourceStats(liveOwner, CARD_ID)?.gained).toMatchObject({ wood: 1, clay: 1 })
  })

  it('rejects an invalid stored-pair key without changing resources, card state, or stats', () => {
    const session = new GameSession(42)
    const state = session.getState().state
    state.players = state.players.slice(0, 2)
    const owner = state.players[0]!
    owner.occupationPlayed.push(CARD_ID)
    owner.playedCards = [`occupation:${CARD_ID}`]
    owner.cardStates = { [CARD_ID]: { extraData: { pairs: ['WC', 'RS'] } } }
    owner.resources.wood = 3
    owner.resources.clay = 4
    owner.resources.reed = 5
    owner.resources.stone = 6
    session.loadState(state)

    const def = getActionDefinition('card_C146_WorkshopAssistant_takePair')!
    const result = session.withCtx(() => def.execute({
      state,
      player: owner,
      space: createSpace('card_C146_WorkshopAssistant_takePair'),
      params: { pair: 'WR' },
    } as unknown as ActionExecutionContext))

    expect(result.type).toBe('fail')
    expect(owner.resources).toMatchObject({ wood: 3, clay: 4, reed: 5, stone: 6 })
    expect(readCardExtraData<string[]>(owner, CARD_ID, 'pairs')).toEqual(['WC', 'RS'])
    expect(readCardResourceStats(owner, CARD_ID)?.used ?? 0).toBe(0)
    expect(readCardResourceStats(owner, CARD_ID)?.gained ?? {}).toEqual({})
  })
})
