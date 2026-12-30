import type { AnytimeTurnAffiliation } from '../../contract/anytime-activation'
import type { ActionHookRegistry } from '../../actions/hooks'

import type { ActionFlow, ExchangeBatchEntry, GameState, InteractionRequest, PlayerState } from '../../contract/types.ts'
import { activeWorkSnakeOpening, roundWorkOrderStartIdx, workersAvailable, workersAtHome } from '../../domain/player.ts'
import { getPlacedAnimalsByType } from '../../domain/animal-zones.ts'
import { findActionSpaceById } from '../../domain/space.ts'
import {
  validateMoorSpecialAction,
  type MoorSpecialActionPayload,
} from '../../moor/special-actions.ts'
import { buildMoorSpecialActionFlow, MOOR_SPECIAL_ACTION_CHOICE_ACTION_ID } from '../../moor/special-action-flow.ts'
import type { MoorSpecialActionId } from '../../moor/types.ts'
import { computeHeatingRequirement, hasHealthyWorkerAtHome, selectWorkerForMoorAction } from '../../moor/heating.ts'
import { findCiderPlacement } from '../../actions/helpers/placement-availability.ts'
import { applyActionPlacement, canEnterActionSpace } from '../action-entry-query.ts'
import { endTurnScope, recordActionSnapshot, readActionSnapshotExtraData, setTurnWindow } from '../../cards/helpers/action-snapshot.ts'
import { collectBeforeActionSpaceUseFlows } from '../../cards/card-listeners.ts'
import { recordActionSpaceUse } from '../../domain/action-space-use'
import { shouldSkipPlayerTurn, hasPendingExtraTurn, collectExtraTurnFlow, skipPendingExtraTurn } from '../../cards/card-effects.ts'
import { tagAnytimeTurnFlow, tagInjectedAnytimeFlow } from '../../engine/action-context-flags.ts'
import { appendImmediateEvents } from '../../events/append.ts'
import { hasPendingOrdinaryCardDrawChoice } from '../ordinary-card-draw.ts'
import type { GameCore, SessionResponse } from '../session-core.ts'
import type { FeedQueueEntry } from '../../contract/types.ts'
import type { PendingEnvelope } from '../../engine/types.ts'
import { getExchangeCatalog } from '../../actions/effects/exchange'
import { readTurnScopeToken } from '../../cards/helpers/turn-token.ts'

export const nextSeatedPlayerIdx = (
  state: GameState,
  players: PlayerState[],
  current: number,
  direction: 1 | -1 = 1,
  actionHooks?: ActionHookRegistry,
): number => walkSeats(state, players, current, direction, 1, actionHooks)

const canTakeRotationTurn = (state: GameState, candidate: PlayerState | undefined, actionHooks?: ActionHookRegistry): boolean =>
  candidate !== undefined && (workersAvailable(state, candidate) > 0 || hasPendingExtraTurn(state, candidate, actionHooks))

const walkSeats = (
  state: GameState,
  players: PlayerState[],
  current: number,
  direction: 1 | -1,
  firstOffset: 0 | 1,
  actionHooks?: ActionHookRegistry,
): number => {
  const count = players.length
  for (let off = firstOffset; off <= count; off++) {
    const idx = (((current + off * direction) % count) + count) % count
    if (canTakeRotationTurn(state, players[idx], actionHooks)) return idx
  }
  return current
}

export const nextWorkRotationIdx = (state: GameState, current: number, actionHooks?: ActionHookRegistry): number => {
  const snake = activeWorkSnakeOpening(state)
  if (!snake) return nextSeatedPlayerIdx(state, state.players, current, undefined, actionHooks)
  if (snake.reversed) return nextSeatedPlayerIdx(state, state.players, current, -1, actionHooks)
  const count = state.players.length
  const next = nextSeatedPlayerIdx(state, state.players, current, undefined, actionHooks)
  const stepsToNext = ((next - current + count) % count) || count
  const stepsToStart = ((roundWorkOrderStartIdx(state) - current + count) % count) || count
  if (stepsToNext < stepsToStart) return next
  snake.reversed = true
  appendImmediateEvents(state, [{ type: 'snakeOpening.reversed' }])
  return walkSeats(state, state.players, current, -1, 0, actionHooks)
}

export const roundWorkComplete = (state: GameState, actionHooks?: ActionHookRegistry): boolean =>
  state.players.every((p) => workersAvailable(state, p) <= 0 && !hasPendingExtraTurn(state, p, actionHooks))

export const startPendingExtraTurnIfAny = (core: GameCore): boolean => {
  if (core.engineStackDepth() > 0) return false
  const state = core.state
  const current = state.players[state.currentPlayerIndex]
  const working = state.roundPhase === 'work' && !state.gameOver && state.phase === 'playing'
  if (working && !roundWorkComplete(state, core.actionHooks)) setTurnWindow(state.players, current, 'opening')
  else setTurnWindow(state.players)
  if (hasPendingOrdinaryCardDrawChoice(state) || !current || !working) return false
  const extra = collectExtraTurnFlow(state, current, workersAvailable(state, current) > 0, core.actionHooks)
  if (!extra) return false
  if (state.enableFarmersOfTheMoor && hasHealthyWorkerAtHome(state, current) && extra.flow.type === 'xor' && !extra.cardId) {
    extra.flow.children.push({
      type: 'leaf',
      actionId: MOOR_SPECIAL_ACTION_CHOICE_ACTION_ID,
      actionContext: { mode: 'take-card-action' },
    })
  }

  core.appendTurnOfferHistory()
  core.setTurnOwner(state.currentPlayerIndex)
  current._activeActionBonusSources = []
  core.setActionStartPlayerSnapshot(core.cloneSessionPlayer(current))
  core.resetActionResultDetails()
  recordActionSnapshot(current, core.allocActionToken())
  const frame = core.buildAdhocEngineFrame('extra-turn', extra.cardId, extra.flow)
  core.pushEngineFrame({
    ...frame,
    ownerPlayerIndex: state.currentPlayerIndex,
    spaceId: '__subflow:top-level',
    stageResume: null,
    deferredPlayerSwitch: null,
    reason: 'top-level',
  })
  core.driveEngineSteps()
  return true
}

export const computeStartPlayerIdx = (state: GameState): number => {
  const startIdx = state.players.findIndex((player) => player.startPlayer)
  return startIdx === -1 ? 0 : startIdx
}

export const startPlayerOrder = (state: GameState): number[] => {
  const startIdx = computeStartPlayerIdx(state)
  return state.players.map((_, offset) => (startIdx + offset) % state.players.length)
}

const startOccupiedSpaceEntry = (core: GameCore, playerIndex: number, player: PlayerState, spaceId: string): SessionResponse => {
  core.appendCommandEntryHistory(true)
  core.setTurnOwner(playerIndex)
  player._activeActionBonusSources = []
  core.setActionStartPlayerSnapshot(core.cloneSessionPlayer(player))
  core.resetActionResultDetails()
  recordActionSnapshot(player, core.allocActionToken())
  core.pushEngineFrame({
    ...core.buildAdhocEngineFrame('place-farmer', undefined, {
      type: 'leaf', actionId: 'place-farmer', actionContext: { constraints: [spaceId], occupiedEntry: true },
    }),
    ownerPlayerIndex: playerIndex,
    spaceId: '__subflow:top-level',
    stageResume: null,
    deferredPlayerSwitch: null,
    reason: 'top-level',
  })
  core.driveEngineSteps()
  return core.emitResponse()
}

export const takeAction = (
  core: GameCore,
  playerIndex: number,
  spaceId: string,
): SessionResponse => {
  const state = core.state
  if (state.gameOver) return core.emitResponse(false, 'game is over')
  if (state.phase === 'draft') return core.emitResponse(false, 'draft in progress')
  if (state.phase === 'solo-hand-selection') return core.emitResponse(false, 'solo hand selection in progress')
  if (state.phase === 'parent-selection') return core.emitResponse(false, 'parent selection in progress')
  if (hasPendingOrdinaryCardDrawChoice(state)) {
    return core.emitResponse(false, 'ordinary card draw choice in progress')
  }
  if (core.peekEnginePendingEnvelope()) return core.emitResponse(false, 'interaction in progress')
  if (playerIndex !== state.currentPlayerIndex) return core.emitResponse(false, 'not your turn')
  const player = state.players[playerIndex]
  if (!player) return core.emitResponse(false, 'no workers available')
  const space = findActionSpaceById(state, spaceId)
  if (!space) return core.emitResponse(false, 'space unavailable')
  if (findCiderPlacement(state, player, space, {
    actionHooks: core.actionHooks,
    isActionDoable: (entry, baseDoable) => core.applyIsDoableCheck(player, entry, baseDoable),
  })) return startOccupiedSpaceEntry(core, playerIndex, player, spaceId)
  if (!canEnterActionSpace(state, player, space, {
    actionHooks: core.actionHooks,
    vetoesAction: (entry) => core.listenersVetoIsDoableCheck(player, entry),
    isActionDoable: (entry, baseDoable) =>
      core.applyIsDoableCheck(player, entry, baseDoable),
  })) {
    return core.emitResponse(false, 'space unavailable')
  }
  const worker = selectWorkerForMoorAction(state, player, spaceId)
  if (!worker) return core.emitResponse(false, 'no workers available')

  core.appendCommandEntryHistory(true)
  core.setTurnOwner(playerIndex)
  player._activeActionBonusSources = []
  core.setActionStartPlayerSnapshot(core.cloneSessionPlayer(player))
  core.resetActionResultDetails()
  const personUse = applyActionPlacement(state, player, space, worker.id, core.allocActionToken())
  const use = recordActionSpaceUse({ state, player, space }, { newPlacement: true, personUse })

  core.pushEngineFrame({
    engine: core.createEngineForSpace(spaceId, use),
    source: { kind: 'action', actionId: spaceId },
    personUse,
    spaceId,
    ownerPlayerIndex: playerIndex,
    stageResume: null,
    deferredPlayerSwitch: null,
    reason: 'top-level',
  })

  const beforeFlows = collectBeforeActionSpaceUseFlows(core.actionHooks, state, player, space, use, { targetSpaceId: space.id, placedWorkerId: worker.id })
  if (beforeFlows.length > 0) {
    core.peekEngineFrame()?.engine.injectBeforeFlows(beforeFlows, { actionHooks: core.actionHooks, state, player, space })
    core.flushEngineLogPublic()
    player._activeActionBonusSources = []
    core.setActionStartPlayerSnapshot(core.cloneSessionPlayer(player))
    core.resetActionResultDetails()
  }

  core.driveEngineSteps()
  return core.emitResponse()
}

export const takeSpecialAction = (
  core: GameCore,
  playerIndex: number,
  cardId: string,
  actionId: MoorSpecialActionId,
  payload?: MoorSpecialActionPayload
): SessionResponse => {
  const state = core.state
  if (state.gameOver) return core.emitResponse(false, 'game is over')
  if (state.phase === 'draft') return core.emitResponse(false, 'draft in progress')
  if (state.phase === 'solo-hand-selection') return core.emitResponse(false, 'solo hand selection in progress')
  if (state.phase === 'parent-selection') return core.emitResponse(false, 'parent selection in progress')
  if (hasPendingOrdinaryCardDrawChoice(state)) {
    return core.emitResponse(false, 'ordinary card draw choice in progress')
  }
  if (core.peekEnginePendingEnvelope()) return core.emitResponse(false, 'interaction in progress')
  if (playerIndex !== state.currentPlayerIndex) return core.emitResponse(false, 'not your turn')
  if (state.roundPhase !== 'work') return core.emitResponse(false, 'not work phase')
  if (!state.enableFarmersOfTheMoor || !state.farmersOfTheMoor) {
    return core.emitResponse(false, 'farmers of the moor unavailable')
  }
  const player = state.players[playerIndex]
  if (!player || !hasHealthyWorkerAtHome(state, player)) {
    return core.emitResponse(false, 'no healthy workers available')
  }
  const validation = validateMoorSpecialAction(state, playerIndex, cardId, actionId, payload, core.actionHooks)
  if (!validation.ok) return core.emitResponse(false, validation.error)

  core.appendCommandEntryHistory(true)
  core.setTurnOwner(playerIndex)
  player._activeActionBonusSources = []
  core.setActionStartPlayerSnapshot(core.cloneSessionPlayer(player))
  core.resetActionResultDetails()
  recordActionSnapshot(player, core.allocActionToken())

  const flow = buildMoorSpecialActionFlow({ kind: 'card', state, player, cardId, actionId, payload, actionHooks: core.actionHooks })
  const frame = core.buildAdhocEngineFrame(actionId, undefined, flow)
  core.pushEngineFrame({
    ...frame,
    ownerPlayerIndex: playerIndex,
    spaceId: actionId,
    stageResume: null,
    deferredPlayerSwitch: null,
    reason: 'top-level',
  })
  core.driveEngineSteps()
  return core.emitResponse()
}

export const startConfirmNextPlayer = (
  core: GameCore,
  ownerPlayerIndex: number,
  nextPlayerIndex: number,
): void => {
  const options = [{ value: 'confirm', labelKey: 'ui.interactionConfirm' }]
  setTurnWindow(core.state.players, core.state.players[ownerPlayerIndex], 'closing')
  core.pushSyntheticPendingFrame({
    hostNodeId: core.mintSyntheticNodeId('interaction:confirm-next-player'),
    request: { kind: 'confirm-next-player', nextPlayerIndex },
    choices: options,
    promptKey: 'ui.confirmNextPlayer',
    ownerNodeId: null,
    syntheticKind: 'confirm-next-player',
  } satisfies PendingEnvelope, ownerPlayerIndex, 'confirm-next-player')
}

export const startConfirmPlayerSwitch = (
  core: GameCore,
  fromPlayerIndex: number,
  toPlayerIndex: number,
): void => {
  const options = [{ value: 'confirm', labelKey: 'ui.interactionConfirm' }]
  core.pushSyntheticPendingFrame({
    hostNodeId: core.mintSyntheticNodeId('interaction:confirm-player-switch'),
    request: { kind: 'confirm-player-switch', fromPlayerIndex, toPlayerIndex },
    choices: options,
    promptKey: 'ui.confirmPlayerSwitch',
    ownerNodeId: null,
    syntheticKind: 'confirm-player-switch',
  } satisfies PendingEnvelope, fromPlayerIndex, 'confirm-player-switch')
}

export const startFeedSubFlow = (
  core: GameCore,
  playerIndex: number,
  remaining: number,
  foodUsed: number,
  feedQueue?: FeedQueueEntry[],
  maxTradeTimesBySourceId?: Record<string, number>,
  exchangeCatalog?: Extract<InteractionRequest, { kind: 'feed' }>['exchangeCatalog'],
): void => {
  const options = [{ value: 'confirm', labelKey: 'ui.interactionConfirm' }]
  core.pushSyntheticPendingFrame({
    hostNodeId: core.mintSyntheticNodeId('interaction:feed'),
    request: {
      kind: 'feed', remaining, foodUsed, feedQueue, exchangeCatalog, maxTradeTimesBySourceId,
      placedAnimals: getPlacedAnimalsByType(core.state.players[playerIndex]!, core.state),
    },
    choices: options,
    promptKey: 'ui.harvestFeed',
    ownerNodeId: null,
    syntheticKind: 'feed',
  } satisfies PendingEnvelope, playerIndex, 'feed')
}

export const startHeatingSubFlow = (
  core: GameCore,
  playerIndex: number,
  required: number,
  feedQueue?: FeedQueueEntry[],
): void => {
  const player = core.state.players[playerIndex]
  if (!player) return
  const options = [{ value: 'confirm', labelKey: 'ui.interactionConfirm' }]
  core.pushSyntheticPendingFrame({
    hostNodeId: core.mintSyntheticNodeId('interaction:heating'),
    request: {
      kind: 'heating',
      playerId: player.id,
      required,
      maxNewSickWorkers: workersAtHome(core.state, player).filter(worker => !player.sickWorkerIds?.includes(worker.id)).length,
      requiredWithWoodConversion: computeHeatingRequirement(core.state, player, { woodToFuel: 1 }),
      exchangeCatalog: getExchangeCatalog({ player, state: core.state, actionHooks: core.actionHooks, windows: ['anytime'] })
        .map(({ trade: _trade, window: _window, ...entry }) => entry),
      placedAnimals: getPlacedAnimalsByType(player, core.state),
      feedQueue,
    },
    choices: options,
    promptKey: 'ui.harvestHeating',
    ownerNodeId: null,
    syntheticKind: 'heating',
  } satisfies PendingEnvelope, playerIndex, 'heating')
}

export const continueAfterReorganizeReturningHome = (core: GameCore): void => {
  const nextPending = core.state.players.findIndex((p) => core.hasPendingAnimalsCheck(p))
  if (nextPending !== -1) {
    core.startReorgSubFlow(nextPending, 'returning-home')
    return
  }
  if (core.isHarvestRound(core.state.round)) {
    core.invokeHarvestFromBeforeHarvest()
    return
  }
  core.invokeFinalizeRound()
}

export const continueAfterReorganizeRoundEnd = (
  core: GameCore,
  playerIndex: number,
  originPlayerIndex: number | null,
  triggerActionId?: string | null,
): void => {
  if (originPlayerIndex !== null) {
    core.invokeEndTurnHooks(originPlayerIndex, triggerActionId)
    return
  }
  const player = core.state.players[playerIndex]!
  core.invokeFinalizeActionLog(player)
  if (roundWorkComplete(core.state, core.actionHooks)) {
    performRoundEnd(core)
    return
  }
  const next = nextWorkRotationIdx(core.state, core.state.currentPlayerIndex, core.actionHooks)
  startConfirmNextPlayer(core, playerIndex, next)
}

export const finalizeActionLog = (core: GameCore, player: PlayerState): void => {
  const before = core.getActionStartPlayerSnapshot()
  if (before) {
    core.invokeLogActionDetail(before, player)
  }
  core.setActionStartPlayerSnapshot(null)
  delete player._activeActionBonusSources
}

export const performRoundEnd = (core: GameCore): SessionResponse => {
  const state = core.state
  if (!roundWorkComplete(state, core.actionHooks)) return core.emitResponse(false, 'not all workers used')
  if (core.peekEnginePendingEnvelope()) return core.emitResponse(false, 'pending action exists')

  const pendingAnimal = state.players.findIndex((p) => core.hasPendingAnimalsCheck(p))
  if (pendingAnimal !== -1) {
    core.startReorgSubFlow(pendingAnimal, 'round-end',
      { originPlayerIndex: core.getTurnOwner() ?? undefined })
    return core.emitResponse()
  }

  core.sealHistory(true)
  state.roundPhase = 'returning-home'
  appendImmediateEvents(state, [{ type: 'returnHome.started' }])
  return core.invokeBeforeReturnHomeHooks()
}

export const finalizeRound = (core: GameCore): SessionResponse => {
  core.state.roundPhase = 'preparation'
  return core.invokeRoundEndHooks()
}

export const finishCompletedActionTurn = (
  core: GameCore,
  playerIndex: number,
): SessionResponse => {
  const player = core.state.players[playerIndex]
  if (!player) return core.emitResponse(false, 'invalid player')
  finalizeActionLog(core, player)
  endTurnScope(player)
  core.setTurnOwner(null)
  core.clearEngineStack()
  if (!roundWorkComplete(core.state, core.actionHooks)) {
    const next = nextWorkRotationIdx(core.state, core.state.currentPlayerIndex, core.actionHooks)
    startConfirmNextPlayer(core, playerIndex, next)
  } else {
    const startIdx = computeStartPlayerIdx(core.state)
    startConfirmNextPlayer(core, playerIndex, startIdx)
  }
  return core.emitResponse()
}

const captureAnytimeTurn = (core: GameCore, player: PlayerState): AnytimeTurnAffiliation => {
  const parent = core.getEngineStack().getActiveAnytimeActivation()
  if (parent?.ownerPlayerId === player.id) return parent.turn
  if (core.state.roundPhase !== 'work') return { kind: 'outside-turn' }
  const token = readTurnScopeToken(player)
  if (token !== undefined) return { kind: 'inside-turn', token }
  const frame = core.peekEngineFrame()
  if (frame?.reason === 'confirm-next-player' && core.state.players[frame.ownerPlayerIndex]?.id === player.id) {
    const completedToken = readActionSnapshotExtraData<number>(player, 'lastToken')
    if (completedToken !== undefined) return { kind: 'after-turn', token: completedToken }
  }
  return !frame && core.state.players[core.state.currentPlayerIndex]?.id === player.id
    ? { kind: 'before-turn' } : { kind: 'outside-turn' }
}

export const ANYTIME_OBSERVATION_UNDER_UNFINISHED_STEP = 'anytime action unavailable while a required step is unfinished'

export const takeAnytimeAction = (
  core: GameCore,
  playerIndex: number,
  actionId: string,
  reserveCookingBatch?: ExchangeBatchEntry[],
): SessionResponse => {
  if (core.state.gameOver) return core.emitResponse(false, 'game is over')
  if (core.state.phase === 'draft') return core.emitResponse(false, 'draft in progress')
  if (core.state.phase === 'solo-hand-selection') return core.emitResponse(false, 'solo hand selection in progress')
  if (core.state.phase === 'parent-selection') return core.emitResponse(false, 'parent selection in progress')
  if (hasPendingOrdinaryCardDrawChoice(core.state)) {
    return core.emitResponse(false, 'ordinary card draw choice in progress')
  }

  const engine = core.peekEngine()
  const activeOwner = core.readAnytimePlayerIndex()
  if (activeOwner === null) return core.emitResponse(false, 'no active interaction')
  if (playerIndex !== activeOwner) return core.emitResponse(false, 'not your turn')

  const policy = core.computeAnytimePolicySnapshot()
  if (!policy.allowed) {
    return core.emitResponse(false, `anytime blocked: ${policy.reason}`)
  }

  const entry = core.listAnytimeEntries({ reserveCooking: !!reserveCookingBatch })
    .find((c) => c.descriptor.id === actionId)
  if (!entry) {
    return core.emitResponse(false, core.listAnytimeEntries({ ignoreUnfinishedStepGate: true }).some((c) => c.descriptor.id === actionId)
      ? ANYTIME_OBSERVATION_UNDER_UNFINISHED_STEP
      : 'anytime action unavailable')
  }
  if (entry.replacesTurn && engine) {
    return core.emitResponse(false, 'turn replacement unavailable during an active action')
  }

  const activeSpaceId = core.readActiveSpaceId()
  if (engine && !activeSpaceId) {
    return core.emitResponse(false, 'no active engine')
  }

  core.appendCommandEntryHistory(entry.replacesTurn === true)
  if (entry.replacesTurn) {
    const owner = core.state.players[playerIndex]
    if (!owner) return core.emitResponse(false, 'invalid player')
    core.setTurnOwner(playerIndex)
    owner._activeActionBonusSources = []
    core.setActionStartPlayerSnapshot(core.cloneSessionPlayer(owner))
    core.resetActionResultDetails()
    recordActionSnapshot(owner, core.allocActionToken())
  }
  const owner = core.state.players[playerIndex]!
  core.getEngineStack().recordHandoffSource(playerIndex)
  core.recordAnytimeVisiblePlayer(playerIndex)
  const anytimeTurn = captureAnytimeTurn(core, owner)
  const parent = core.getEngineStack().getActiveAnytimeActivation()
  const anytimeActivation = { id: `anytime-${core.allocActionToken()}`, turn: anytimeTurn,
    ...(parent ? { parentId: parent.id } : {}) }
  const children: ActionFlow[] = reserveCookingBatch ? [{
    type: 'leaf',
    actionId: 'exchange',
    actionContext: {
      anytimeInteractionKind: 'animal-reorg',
      submittedExchangeBatch: reserveCookingBatch,
      reserveAnimalPayment: true,
    },
  }] : entry.flow.children
  const flow = { ...entry.flow, anytimeActivation, children: children.map(child => tagAnytimeTurnFlow(child, anytimeTurn)) }
  if (engine) {
    engine.injectBeforeFlows([tagInjectedAnytimeFlow(flow)], undefined, owner.id)
  } else {
    const frame = core.buildAdhocEngineFrame(actionId, entry.descriptor.sourceCard, flow, true)
    core.pushEngineFrame({
      ...frame,
      ownerPlayerIndex: playerIndex,
      spaceId: '__subflow:top-level',
      stageResume: null,
      deferredPlayerSwitch: null,
      reason: 'top-level',
    })
  }
  core.driveEngineSteps()
  return core.emitResponse()
}

export const handleConfirmPlayerSwitchResolved = (
  core: GameCore,
  fromPlayerIndex: number,
  toPlayerIndex: number,
): SessionResponse => {
  core.appendCommandEntryHistory()
  const top = core.peekEngineFrame()
  if (top?.reason === 'confirm-player-switch') core.popEngineFrame()
  const parent = core.peekEngineFrame()
  if (parent) {
    core.confirmCurrentDeferredPlayerSwitch(fromPlayerIndex, toPlayerIndex)
  }
  core.driveEngineSteps()
  return core.emitResponse()
}

export const handleConfirmNextPlayerResolved = (
  core: GameCore,
  nextPlayerIndex: number,
): SessionResponse => {
  core.sealHistory(true)
  core.setCurrentPlayerIndex(nextPlayerIndex)
  core.clearEngineStack()
  core.setTurnOwner(null)
  const state = core.state
  let safety = state.players.length
  while (safety-- > 0) {
    if (roundWorkComplete(state, core.actionHooks)) break
    const current = state.players[state.currentPlayerIndex]
    if (!current) break
    if (workersAvailable(state, current) <= 0 && !hasPendingExtraTurn(state, current, core.actionHooks)) {
      const next = nextWorkRotationIdx(state, state.currentPlayerIndex, core.actionHooks)
      if (next === state.currentPlayerIndex) break
      state.currentPlayerIndex = next
      continue
    }
    const skippedExtraTurn =
      workersAvailable(state, current) <= 0 &&
      collectExtraTurnFlow(state, current, undefined, core.actionHooks) !== null
    if (!shouldSkipPlayerTurn(state, current)) break
    if (skippedExtraTurn) {
      skipPendingExtraTurn(state, current, core.actionHooks)
    }
    appendImmediateEvents(state, [{
      type: 'turn.skipped',
      playerId: current.id,
      reason: 'cardEffect',
    }], { actorPlayerId: current.id })
    const next = nextWorkRotationIdx(state, state.currentPlayerIndex, core.actionHooks)
    if (next === state.currentPlayerIndex) {
      if (skippedExtraTurn) {
        safety = Math.max(safety, 1)
        continue
      }
      break
    }
    state.currentPlayerIndex = next
  }

  if (startPendingExtraTurnIfAny(core)) return core.emitResponse()

  if (roundWorkComplete(state, core.actionHooks)) {
    return core.invokeAllWorkersPlacedHooks()
  }

  return core.emitResponse()
}
