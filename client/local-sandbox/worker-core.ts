import { parsePublicCardSnapshot, publicCardDefinition } from '../../shared/contract/public-card-input'
import { ALL_CARD_IMPLS } from '../../shared/cards/register-all'
import { getCardDefinition } from '../../shared/cards/catalog'
import { assertPublicSandboxWorkerLease, type PublicSandboxWorkerLease } from '../../shared/contract/public-sandbox'
import { parseCommitSelectionPayload } from '../../shared/contract/protocol/commit-selection'
import { parseFenceSelectionPayload } from '../../shared/contract/protocol/farm-selection'
/**
 * Testable core of the local-sandbox engine worker: owns the `GameCore`
 * instance and maps transport method calls onto it. `worker.ts` is a thin
 * onmessage shell around this class so vitest can drive it in Node directly.
 *
 * The dispatch table mirrors `server/game-router.ts` endpoint → session
 * method mappings so browser-local games behave identically to server
 * sandbox games.
 *
 * SCOPE / server-authoritative boundary: this runs ONLY the single-player
 * workshop playtest (a dry-run of the author's own cards, in the author's own
 * browser). It is not a multiplayer game and never writes any shared/server
 * `GameState` — real multiplayer rooms stay fully server-authoritative through
 * `GameSession`. This is the accepted divergence recorded in wayfinder map #605
 * (real-match card execution stays server-side; only the workshop dry-run is
 * local). Do not route multiplayer rule decisions through this path.
 */
import { CLASSIC_EDITION_ENABLED } from '../../shared/contract/card-edition'
import { ClassicAdmissionError, classicAdmissionRejection, parseCardEditionChoice } from '../../shared/session/card-edition-admission'
import { ClassicPoolInsufficientError } from '../../shared/session/classic-deal-pool'
import { GameCore, type SessionResponse } from '../../shared/session/session-core.ts'
import { buildSyncPayload } from '../../shared/session/sync-payload.ts'
import { rehydrateState, serializeSessionSnapshot } from '../../shared/session/serialization.ts'
import {
  defaultSandboxDeckIds,
  type InitialStateOptions,
} from '../../shared/session/state-bootstrap.ts'
import type { CustomCardData } from '../../shared/cards/session-card-context.ts'
import type { OutcomeRehearsalUpdate } from '../../shared/contract/protocol/outcome-rehearsal'
import type { FenceSelectionPayload, FenceSelectionQuote } from '../../shared/contract/protocol/game.ts'
import type {
  FarmChoiceType,
  FarmChoiceValidation,
} from '../../shared/session/farm-choice-validation.ts'
import { prepareLocalCustomCard, registerLocalCustomCard } from './local-custom-card.ts'
import {
  LOCAL_SANDBOX_SCHEMA_VERSION,
  type LocalCardInput,
  type LocalGameConfig,
  type LocalRehearsalInput,
  type LocalSnapshot,
  type LocalSandboxRequest,
  type LocalSandboxResponse,
  type PersistedLocalGame,
  type ViewerSpec,
} from './protocol.ts'

export type { LocalSnapshot as LocalSandboxResult } from './protocol'

const compileCards = (cards: LocalCardInput[]): CustomCardData[] =>
  cards.map((card) => {
    if (!card.source) {
      // Data-only card: GameCore registers the cardJson, no code to run.
      return {
        cardType: card.cardType,
        cardJson: card.cardJson,
        effectCode: null,
        artUrl: card.artUrl ?? null,
      }
    }
    try {
      // A native source supplies its own definition (ADR 0052).
      return prepareLocalCustomCard({ cardId: card.cardJson.id, source: card.source, artUrl: card.artUrl })
    } catch (error) {
      throw new Error(`Card ${card.cardJson.id} failed to compile: ${error instanceof Error ? error.message : String(error)}`, { cause: error })
    }
  })

const toInitialStateOptions = (config: LocalGameConfig, classicEditionEnabled: boolean): InitialStateOptions => {
  const playerCount = Number.isFinite(config.playerCount)
    ? Math.max(1, Math.min(6, Math.floor(config.playerCount)))
    : 2
  const requestedDecks = (config.deckIds ?? [])
    .map((deck) => deck.trim().toUpperCase())
    .filter((deck) => (defaultSandboxDeckIds as readonly string[]).includes(deck))
  const deckIds = requestedDecks.length > 0
    ? Array.from(new Set(requestedDecks))
    : [...defaultSandboxDeckIds]
  const enableFarmersOfTheMoor = config.enableFarmersOfTheMoor === true
  const options: InitialStateOptions = {
    ...parseCardEditionChoice(config),
    playerCount,
    deckIds: deckIds as InitialStateOptions['deckIds'],
    enableThroughTheSeasons: config.enableThroughTheSeasons === true,
    enableFarmersOfTheMoor,
    allowIncompleteFarmersOfTheMoorMinorDeal:
      enableFarmersOfTheMoor && config.allowIncompleteFarmersOfTheMoorMinorDeal === true,
    enableSnakeOpening: config.enableSnakeOpening === true,
  }
  const rejection = classicAdmissionRejection({
    ...options,
    enableCommunityDeck: config.enableCommunityDeck,
    enableParentCards: config.enableParentCards,
  }, classicEditionEnabled)
  if (rejection) throw new ClassicAdmissionError(rejection)
  return { ...options, playerCount: Math.max(2, playerCount) }
}

export class LocalSandboxCore {
  private core: GameCore | null = null
  private config: LocalGameConfig | null = null
  private admission?: PublicSandboxWorkerLease

  admit(lease: PublicSandboxWorkerLease | undefined, config = this.config): void {
    if (import.meta.env.VITE_RELEASE_CHANNEL !== 'prerelease' && !config?.publicInputs) return
    assertPublicSandboxWorkerLease(lease, config?.publicInputs)
    if (lease?.buildId !== import.meta.env.VITE_GAME_BUILD_ID && import.meta.env.VITE_RELEASE_CHANNEL === 'prerelease') throw new Error('prerelease_runtime_changed')
    this.admission = lease
  }
  assertAdmission(): void {
    if (import.meta.env.VITE_RELEASE_CHANNEL === 'prerelease' || this.config?.publicInputs) assertPublicSandboxWorkerLease(this.admission, this.config?.publicInputs)
  }
  private cards(config: LocalGameConfig): CustomCardData[] {
    if (!config.publicInputs) {
      if (import.meta.env.VITE_RELEASE_CHANNEL === 'prerelease') throw new Error('Fixed public inputs required')
      return compileCards(config.cards)
    }
    if (config.cards.length) throw new Error('Arbitrary source is unavailable in prerelease')
    const seen = new Set<string>()
    return compileCards(config.publicInputs.snapshots.flatMap(value => {
      const snapshot = parsePublicCardSnapshot(value, value.input.source.workshopCardId), definition = publicCardDefinition(snapshot)
      if (seen.has(definition.cardJson.id)) throw new Error('Conflicting public card identities')
      seen.add(definition.cardJson.id)
      if (getCardDefinition(definition.cardJson.id) && ALL_CARD_IMPLS[definition.cardJson.id]) return []
      return [{ ...definition, source: snapshot.input.effectCode }]
    }))
  }

  private readonly classicEditionEnabled: boolean

  constructor(classicEditionEnabled: boolean = CLASSIC_EDITION_ENABLED) {
    this.classicEditionEnabled = classicEditionEnabled
  }

  init(config: LocalGameConfig, viewer: ViewerSpec): LocalSnapshot {
    return this.respond(this.reinit(config), viewer)
  }

  restore(persisted: PersistedLocalGame, viewer: ViewerSpec): LocalSnapshot {
    if (persisted.schemaVersion !== LOCAL_SANDBOX_SCHEMA_VERSION) {
      throw new Error(
        `Persisted local game schema ${persisted.schemaVersion} does not match ${LOCAL_SANDBOX_SCHEMA_VERSION}`,
      )
    }
    const customCards = compileCards(persisted.config.cards)
    const core = new GameCore({
      stateOrSeed: rehydrateState(persisted.serializedState),
      customCards: customCards.length > 0 ? customCards : undefined,
      registerCustomCardImpl: registerLocalCustomCard,
    })
    this.core?.dispose()
    this.core = core
    this.config = persisted.config
    return this.respond(core.withCtx(() => core.getState()), viewer)
  }

  call(method: string, args: unknown[], viewer: ViewerSpec): LocalSnapshot {
    this.assertAdmission()
    const core = this.requireCore()
    // Run inside the session card context (like the server router's
    // session.withCtx) so custom-card effects/hooks resolve from
    // SessionCardContext for every command, not just the ones that self-wrap.
    const response = core.withCtx(() => this.dispatch(core, method, args))
    const result = this.respond(response, viewer)
    if (response.error === 'protectedObservationRejected') {
      for (const [playerIndex, player] of response.state.players.entries()) {
        if (viewer.mode !== 'debug' && !viewer.visiblePlayerIds.includes(player.id)) continue
        const offer = core.getOutcomeRehearsalOffer(playerIndex)
        if (offer) result.rehearsalOffer = {
          playerIndex, offerId: offer.id,
          ...(offer.requiredActionNameKey ? { requiredActionNameKey: offer.requiredActionNameKey } : {}),
        }
      }
    }
    return result
  }

  rehearse(playerIndex: number, input: LocalRehearsalInput, viewer: ViewerSpec): LocalSnapshot | { update: OutcomeRehearsalUpdate } {
    const core = this.requireCore()
    const player = core.state.players[playerIndex]
    if (!player || viewer.mode !== 'debug' && !viewer.visiblePlayerIds.includes(player.id)) {
      return { update: { status: 'rejected' } }
    }
    const update = input.type === 'startOutcomeRehearsal'
      ? core.startOutcomeRehearsal(playerIndex, input.offerId)
      : core.applyOutcomeRehearsalCommand(playerIndex, input)
    if (update.status === 'completed') return this.respond(update.response, viewer)
    if (update.status === 'abandoned' || update.status === 'failed') {
      const offer = core.getOutcomeRehearsalOffer(playerIndex)
      return { update: { ...update, ...(offer ? { offerId: offer.id } : {}) } }
    }
    return { update }
  }

  quoteFenceSelection(playerIndex: number, requestKey: string, payload: FenceSelectionPayload): FenceSelectionQuote {
    this.assertAdmission()
    return this.requireCore().quoteFenceSelection(playerIndex, requestKey, payload)
  }

  validateFarmChoice(type: FarmChoiceType, playerId: string, payload: Record<string, unknown>): FarmChoiceValidation {
    this.assertAdmission()
    return this.requireCore().validateFarmChoice(type, playerId, payload)
  }

  private dispatch(core: GameCore, method: string, args: unknown[]): SessionResponse {
    const a = args as never[]
    switch (method) {
      case 'getState': return core.getState()
      case 'takeAction': return core.takeAction(a[0], a[1])
      case 'takeSpecialAction': return core.takeSpecialAction(a[0], a[1], a[2], a[3])
      case 'resolveChoice': return core.resolveChoice(a[0], a[1], a[2])
      case 'takeAnytimeAction': return core.takeAnytimeAction(a[0], a[1])
      case 'ordinaryDrawKeep': return core.resolveOrdinaryCardDrawChoice(a[0], a[1], a[2])
      case 'commitSelection': return core.commitSelectionChoice(a[0], parseCommitSelectionPayload(a[1]))
      case 'confirmFeed':
        return core.resolveChoice(a[0], 'confirm' as never, { selections: a[1] } as never)
      case 'confirmNextPlayer': {
        const idx = core.getState().state.currentPlayerIndex
        return core.resolveChoice(idx as never, 'confirm' as never)
      }
      case 'confirmPlayerSwitch': {
        const snapshot = core.getState()
        const idx = snapshot.interaction.stateId === 'wait' &&
          snapshot.interaction.request.kind === 'confirm-player-switch'
          ? snapshot.interaction.playerIndex
          : snapshot.state.currentPlayerIndex
        return core.resolveChoice(idx as never, 'confirm' as never)
      }
      case 'performRoundEnd': return core.performRoundEnd()
      case 'setPlayerPreferences': return core.setPlayerPreferences(a[0], a[1])
      case 'undoStep': return core.undoStep()
      case 'undoAction': return core.undoAction()
      case 'newGame': {
        if (!this.config) throw new Error('newGame before init')
        return this.reinit({ ...this.config, seed: a[0] as number | undefined })
      }
      case 'loadGame': return core.loadState(a[0])
      case 'devSetResources': return core.devSetResources(a[0], a[1])
      case 'devSetRound': return core.devSetRound(a[0])
      case 'devDrawCard': return core.devDrawCard(a[0], a[1])
      case 'devPlayCard': return core.devPlayCard(a[0], a[1])
      case 'devCreatePasture': return core.startDevFenceSelect(a[0])
      case 'draftSubmit': return core.submitDraftPick(a[0], a[1])
      case 'soloHandSubmit': return core.submitSoloHandSelection(a[0], a[1])
      case 'parentSubmit': return core.submitParentSelection(a[0], a[1])
      default:
        throw new Error(`Unknown local-sandbox method: ${method}`)
    }
  }

  private reinit(config: LocalGameConfig): SessionResponse {
    const initialStateOptions = toInitialStateOptions(config, this.classicEditionEnabled)
    const customCards = compileCards(config.cards)
    const core = new GameCore({
      stateOrSeed: config.seed,
      customCards: customCards.length > 0 ? customCards : undefined,
      initialStateOptions,
      registerCustomCardImpl: registerLocalCustomCard,
    })
    this.core?.dispose()
    this.core = core
    this.config = config
    return core.withCtx(() => core.getState())
  }

  private respond(resp: SessionResponse, viewer: ViewerSpec): LocalSnapshot {
    this.assertAdmission()
    const core = this.requireCore()
    return {
      payload: buildSyncPayload(core, resp, viewer.visiblePlayerIds, viewer.mode),
      persist: {
        schemaVersion: LOCAL_SANDBOX_SCHEMA_VERSION,
        config: this.config!,
        serializedState: serializeSessionSnapshot(resp.state, core),
      },
    }
  }

  private requireCore(): GameCore {
    if (!this.core) throw new Error('Local sandbox not initialized')
    return this.core
  }
}

/**
 * Maps one protocol request onto a `LocalSandboxCore`. Shared by the real
 * worker shell (`worker.ts`) and the in-process fake worker used in tests so
 * both paths run the exact same logic.
 */
export const handleLocalSandboxRequest = (
  core: LocalSandboxCore,
  request: LocalSandboxRequest,
): LocalSandboxResponse => {
  try {
    core.admit(request.admission, request.kind === 'init' ? request.config : request.kind === 'restore' ? request.persisted.config : undefined)
    if (request.kind === 'rehearse') {
      core.assertAdmission()
      const result = core.rehearse(request.playerIndex, request.input, request.viewer)
      core.assertAdmission()
      return { kind: 'result', id: request.id, ok: true, ...result }
    }
    if (request.kind === 'call' && request.method === 'quoteFenceSelection') {
      const [playerIndex, requestKey, payload] = request.args
      if (typeof playerIndex !== 'number' || typeof requestKey !== 'string') throw new Error('Invalid fence quote request')
      const raw = core.quoteFenceSelection(playerIndex, requestKey, parseFenceSelectionPayload(payload))
      core.assertAdmission()
      return { kind: 'result', id: request.id, ok: true, raw }
    }
    if (request.kind === 'call' && request.method === 'validateFarmChoice') {
      const [type, playerId, payload] = request.args as [FarmChoiceType, string, Record<string, unknown>]
      const raw = core.validateFarmChoice(type, playerId, payload)
      core.assertAdmission()
      return { kind: 'result', id: request.id, ok: true, raw }
    }
    const result = request.kind === 'init'
      ? core.init(request.config, request.viewer)
      : request.kind === 'restore'
        ? core.restore(request.persisted, request.viewer)
        : core.call(request.method, request.args, request.viewer)
    return { kind: 'result', id: request.id, ok: true, ...result }
  } catch (error) {
    if (error instanceof ClassicAdmissionError) {
      return { kind: 'result', id: request.id, ok: false, ...error.rejection }
    }
    if (error instanceof ClassicPoolInsufficientError) {
      return { kind: 'result', id: request.id, ok: false, error: error.message, code: error.code, shortfall: error.shortfall }
    }
    return {
      kind: 'result',
      id: request.id,
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    }
  }
}
