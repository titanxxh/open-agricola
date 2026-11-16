import { applyHistoryWindow, describeHistory, projectHistoryStateNames, type HistoryHashFactory, type HistoryHashOptions } from './history-window'
import type { GameSyncPayload } from '../contract/protocol/game.ts'
import {
  filterSerializedStateForPlayer,
  filterPublicEventCancellationsForPlayer,
  serializeState,
  type SerializedGameState,
} from './serialization.ts'
import { privateEventsForViewer } from './interaction-privacy.ts'
import { redactInteractionForViewer } from './interaction-state-adapter.ts'
import type { GameCore, SessionResponse } from './session-core.ts'
import { playingActorIndex, waitingSeatIndexes } from './waiting-seats.ts'
import { filterHiddenHandInteractionSource } from '../projections/serialized-state'

export type SyncPayloadMode = 'viewer' | 'dev-viewer' | 'debug'
export type HistoryNameProjection = 'session' | 'deferred'

type ProjectionOptions = HistoryHashOptions & {
  states?: Map<SessionResponse['state'], SerializedGameState>
}

export function createSyncPayloadBatch(core: GameCore, createHistoryHash?: HistoryHashFactory) {
  const cache: ProjectionOptions = { createHistoryHash, states: new Map(), historyHashes: new Map() }
  return (resp: SessionResponse, visiblePlayerIds: readonly string[], mode?: SyncPayloadMode) =>
    buildSyncPayload(core, resp, visiblePlayerIds, mode, undefined, true, 'deferred', cache)
}

export function buildSyncPayload(
  core: GameCore,
  resp: SessionResponse,
  visiblePlayerIds: readonly string[],
  mode: SyncPayloadMode = 'viewer',
  serializedState?: SerializedGameState,
  windowed = false,
  historyNameProjection: HistoryNameProjection = 'session',
  options?: ProjectionOptions,
): GameSyncPayload {
  const ctx = { actionHooks: core.actionHooks, engineStack: core.getEngineStack() }
  const defs = core.getCustomCardDefs()
  const canonicalState = serializedState ?? options?.states?.get(resp.state) ?? core.withCtx(() => serializeState(resp.state, ctx))
  options?.states?.set(resp.state, canonicalState)
  if (mode !== 'debug') describeHistory(canonicalState)
  const seesCurrentHand = mode === 'debug' ||
    visiblePlayerIds.includes(resp.state.players[resp.state.currentPlayerIndex]?.id ?? '')
  const base: GameSyncPayload = {
    state: mode === 'debug'
      ? canonicalState
      : filterSerializedStateForPlayer(canonicalState, visiblePlayerIds, {
        revealRoundCards: mode === 'dev-viewer',
      }),
    interaction: mode === 'debug'
      ? resp.interaction
      : filterHiddenHandInteractionSource(redactInteractionForViewer(
        resp.interaction,
        resp.state.players.map((player) => player.id),
        visiblePlayerIds,
        resp.state.players[resp.state.currentPlayerIndex]?.id ?? null,
      ), canonicalState.players, visiblePlayerIds),
    scores: resp.scores ?? null,
    ...(resp.teamScores ? { teamScores: resp.teamScores } : {}),
    pastureCapacities: resp.pastureCapacities,
    historyLength: resp.historyLength,
    hasActionStartSnapshot: resp.hasActionStartSnapshot,
    ok: resp.ok,
    actionAvailability: seesCurrentHand ? resp.actionAvailability : undefined,
    cardAvailability: seesCurrentHand ? resp.cardAvailability : undefined,
    error: resp.error,
    waitingSeatIndexes: waitingSeatIndexes(
      'playing',
      resp.state,
      resp.state.players.map((_, index) => index),
      playingActorIndex(
        resp.state.phase,
        resp.state.gameOver,
        core.getEngineStack().current()?.ownerPlayerIndex ?? null,
        resp.state.currentPlayerIndex,
      ),
    ),
  }

  const playerIds = resp.state.players.map((player) => player.id)
  const privateEvents = mode === 'debug'
    ? []
    : privateEventsForViewer(resp.interaction, playerIds, visiblePlayerIds, resp.privateEvents ?? [])
  const publicEventCancellations = mode === 'debug'
    ? resp.publicEventCancellations
    : filterPublicEventCancellationsForPlayer(
      resp.state,
      visiblePlayerIds,
      ctx,
      resp.publicEventCancellations,
      canonicalState,
    )

  if (privateEvents.length > 0) base.privateEvents = privateEvents
  if (publicEventCancellations?.length) base.publicEventCancellations = publicEventCancellations
  if (defs.length > 0) base.customCardDefs = defs
  if (mode === 'debug' && core.cardWarnings.length > 0) {
    base.cardWarnings = [...core.cardWarnings]
  }
  const payload = windowed && mode !== 'debug'
    ? applyHistoryWindow(canonicalState, base, visiblePlayerIds, options)
    : base
  return mode !== 'debug' && (!windowed || historyNameProjection === 'session')
    ? { ...payload, state: projectHistoryStateNames(payload.state) }
    : payload
}
