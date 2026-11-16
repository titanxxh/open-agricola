import { PublicSandboxAccess, pausePublicSandbox } from './public-access'
import { getPrereleaseRuntime } from '../services/prerelease-runtime'
import { assertPrereleaseAccess, getPrereleaseAccess, isPrereleaseClient, subscribePrereleaseAccess } from '../services/prerelease-runtime'
/**
 * LocalGameTransport — `GameTransport` implementation backed by the
 * local-sandbox engine worker. The whole game (engine + custom card code)
 * runs in the author's browser, inside an opaque-origin iframe; no server
 * round-trips.
 *
 * Timeout recovery: if the worker does not answer within `timeoutMs`
 * (runaway card code), it is terminated and rebuilt from the last good
 * `persist` snapshot — the game rolls back to the previous step instead of
 * freezing the tab or losing the session.
 */
import { parseFenceSelectionQuote } from '../../shared/contract/protocol/farm-selection'
import type { FenceSelectionPayload, FenceSelectionQuote, GameSyncPayload } from '../../shared/contract/protocol/game.ts'
import type { OutcomeRehearsalCommand, OutcomeRehearsalUpdate } from '../../shared/contract/protocol/outcome-rehearsal'
import type { DraftPickPayload } from '../../shared/draft/types'
import type { SoloHandSelectionSubmission } from '../../shared/contract/solo-hand-selection'
import type { ParentSelectionSubmission, PlayerPreferences } from '../../shared/contract/types'
import type { MoorSpecialActionId } from '../../shared/moor/types'
import type { GameTransport, RehearsalOfferListener, SnapshotListener, ValidateResult } from '../services/gameTransport.ts'
import type {
  LocalGameConfig,
  LocalRehearsalInput,
  LocalSandboxRequest,
  LocalSandboxResponse,
  PersistedLocalGame,
  ViewerSpec,
} from './protocol.ts'
import type { FarmChoiceType } from '../../shared/session/farm-choice-validation.ts'
import { createOpaqueEngineWorker } from './opaque-worker.ts'

export type WorkerLike = {
  postMessage(message: LocalSandboxRequest): void
  terminate(): void
  onmessage: ((event: { data: LocalSandboxResponse }) => void) | null
  onerror?: ((event: unknown) => void) | null
  /**
   * Resolves once the worker's code is downloaded. The startup deadline starts
   * then, so a slow download does not count against it; a failed download is
   * reported through `onerror`.
   */
  loaded?: Promise<void>
}

export type LocalTransportOptions = {
  /** Injected in tests; defaults to the engine Worker inside an opaque iframe. */
  workerFactory?: () => WorkerLike
  /** Per-request deadline before the worker is considered stuck. */
  timeoutMs?: number
  viewer?: ViewerSpec
  /** Called with every fresh persist snapshot — IndexedDB hook (T4). */
  onPersist?: (persisted: PersistedLocalGame) => void
  /** Called after a successful timeout recovery so the UI can explain the rollback. */
  onRecovered?: (info: { error: string }) => void
}

const DEFAULT_TIMEOUT_MS = 10_000

const defaultWorkerFactory = (): WorkerLike => createOpaqueEngineWorker()

type PendingEntry = {
  resolve: (response: LocalSandboxResponse & { ok: true }) => void
  reject: (error: Error) => void
  timer: ReturnType<typeof setTimeout>
}

export class LocalGameTransport implements GameTransport {
  private worker: WorkerLike | null = null
  private readyResolvers: (() => void)[] = []
  private isReady = false
  private pending = new Map<number, PendingEntry>()
  private reqCounter = 0
  private lastPersist: PersistedLocalGame | null = null
  private listeners = new Set<SnapshotListener>()
  private rehearsalOfferListeners = new Set<RehearsalOfferListener>()
  private viewer: ViewerSpec
  private recovering = false
  private destroyed = false
  private inflight = false

  private readonly unsubscribePrerelease: () => void
  private sourceAccess?: PublicSandboxAccess
  private readonly config: LocalGameConfig
  private readonly opts: LocalTransportOptions

  constructor(config: LocalGameConfig, opts: LocalTransportOptions = {}) {
    const runtime = getPrereleaseRuntime()
    if (isPrereleaseClient() && !config.publicInputs && (config.cards.length || !runtime)) throw new Error('Fixed public inputs required')
    this.config = isPrereleaseClient() && !config.publicInputs && runtime
      ? { ...config, publicInputs: { snapshots: [], buildId: runtime.buildId, generationId: runtime.generationId, contractId: '' } } : config
    this.opts = opts
    this.viewer = opts.viewer ?? { visiblePlayerIds: [], mode: 'viewer' }
    this.unsubscribePrerelease = subscribePrereleaseAccess(() => {
      if (isPrereleaseClient() && getPrereleaseAccess().kind !== 'active') this.destroy()
    })
  }

  /** Spawn the worker and start a fresh game. */
  async start(): Promise<GameSyncPayload> {
    assertPrereleaseAccess()
    await this.preparePublicAccess(this.config, true)
    await this.spawn()
    const response = await this.request({ kind: 'init', config: this.config, viewer: this.viewer })
    return this.accept(response)
  }

  /** Spawn the worker and resume a persisted game (IndexedDB resume, T4). */
  async startFromPersisted(persisted: PersistedLocalGame): Promise<GameSyncPayload> {
    assertPrereleaseAccess()
    await this.preparePublicAccess(persisted.config)
    await this.spawn()
    const response = await this.request({ kind: 'restore', persisted, viewer: this.viewer })
    return this.accept(response)
  }

  setViewer(viewer: ViewerSpec): void {
    this.viewer = viewer
    this.rehearsalOfferListeners.forEach(listener => listener(null))
  }

  getState() { return this.call('getState', [], false) }
  takeAction(playerIndex: number, spaceId: string) { return this.call('takeAction', [playerIndex, spaceId]) }
  takeSpecialAction(
    playerIndex: number,
    cardId: string,
    actionId: MoorSpecialActionId,
    payload?: { tile?: { row: number; col: number } },
  ) { return this.call('takeSpecialAction', [playerIndex, cardId, actionId, payload]) }
  resolveChoice(playerIndex: number, value: string, payload?: Record<string, unknown>) {
    return this.call('resolveChoice', [playerIndex, value, payload])
  }
  takeAnytimeAction(playerIndex: number, actionId: string) { return this.call('takeAnytimeAction', [playerIndex, actionId]) }
  ordinaryDrawKeep(playerIndex: number, choiceId: string, keepCardId: string) {
    return this.call('ordinaryDrawKeep', [playerIndex, choiceId, keepCardId])
  }
  commitSelection(playerIndex: number, payload: Parameters<GameTransport['commitSelection']>[1]) {
    return this.call('commitSelection', [playerIndex, payload])
  }
  confirmFeed(playerIndex: number, selections: Parameters<GameTransport['confirmFeed']>[1]) {
    return this.call('confirmFeed', [playerIndex, selections])
  }
  confirmNextPlayer() { return this.call('confirmNextPlayer', []) }
  confirmPlayerSwitch() { return this.call('confirmPlayerSwitch', []) }
  performRoundEnd() { return this.call('performRoundEnd', []) }
  setPlayerPreferences(playerIndex: number, preferences: PlayerPreferences) {
    return this.call('setPlayerPreferences', [playerIndex, preferences])
  }
  undoStep() { return this.call('undoStep', []) }
  undoAction() { return this.call('undoAction', []) }
  async newGame(seed?: number) { await this.sourceAccess?.refresh(true); return this.call('newGame', [seed]) }
  loadGame(state: unknown) { return this.call('loadGame', [state]) }
  devSetResources(playerIndex: number, resources: Record<string, number>) {
    return this.call('devSetResources', [playerIndex, resources])
  }
  devSetRound(round: number) { return this.call('devSetRound', [round]) }
  devDrawCard(playerIndex: number, cardId: string) { return this.call('devDrawCard', [playerIndex, cardId]) }
  devPlayCard(playerIndex: number, cardId: string) { return this.call('devPlayCard', [playerIndex, cardId]) }
  devCreatePasture(playerIndex: number) { return this.call('devCreatePasture', [playerIndex]) }
  draftSubmit(playerId: string, pick: DraftPickPayload) { return this.call('draftSubmit', [playerId, pick]) }
  soloHandSubmit(playerIndex: number, selection: SoloHandSelectionSubmission) { return this.call('soloHandSubmit', [playerIndex, selection]) }
  parentSubmit(playerIndex: number, selection: ParentSelectionSubmission) {
    return this.call('parentSubmit', [playerIndex, selection])
  }

  onOutcomeRehearsalOffer(listener: RehearsalOfferListener): () => void {
    this.rehearsalOfferListeners.add(listener)
    return () => { this.rehearsalOfferListeners.delete(listener) }
  }

  startOutcomeRehearsal(playerIndex: number, offerId: string): Promise<OutcomeRehearsalUpdate> {
    return this.rehearse(playerIndex, { type: 'startOutcomeRehearsal', offerId })
  }

  applyOutcomeRehearsalCommand(playerIndex: number, rehearsalId: string, command: OutcomeRehearsalCommand['command']): Promise<OutcomeRehearsalUpdate> {
    return this.rehearse(playerIndex, { type: 'outcomeRehearsal', rehearsalId, command })
  }

  private rehearse(playerIndex: number, input: LocalRehearsalInput): Promise<OutcomeRehearsalUpdate> {
    return this.guardMutation(async () => {
      const viewer = this.viewer
      const response = await this.request({ kind: 'rehearse', playerIndex, input, viewer })
      assertPrereleaseAccess()
      if ('update' in response) return viewer === this.viewer ? response.update : { status: 'rejected' }
      // Only a completed real draw produces a new authoritative snapshot.
      this.accept(response)
      return { status: 'completed' }
    })
  }

  async quoteFenceSelection(playerIndex: number, requestKey: string, payload: FenceSelectionPayload): Promise<FenceSelectionQuote> {
    const response = await this.request({ kind: 'call', method: 'quoteFenceSelection',
      args: [playerIndex, requestKey, payload], viewer: this.viewer })
    assertPrereleaseAccess(); this.sourceAccess?.assert()
    return parseFenceSelectionQuote('raw' in response ? response.raw : undefined)
  }

  async validateFarmChoice(type: string, playerId: string, payload: Record<string, unknown>): Promise<ValidateResult> {
    const response = await this.request({
      kind: 'call',
      method: 'validateFarmChoice',
      args: [type as FarmChoiceType, playerId, payload],
      viewer: this.viewer,
    })
    assertPrereleaseAccess(); this.sourceAccess?.assert()
    return ('raw' in response ? response.raw : { valid: false, error: 'invalid response' }) as ValidateResult
  }

  onSnapshot(cb: SnapshotListener): () => void {
    this.listeners.add(cb)
    return () => { this.listeners.delete(cb) }
  }

  destroy(): void {
    this.destroyed = true
    this.sourceAccess?.stop()
    this.unsubscribePrerelease()
    this.rejectAllPending(new Error('transport destroyed'))
    this.listeners.clear()
    this.rehearsalOfferListeners.clear()
    this.worker?.terminate()
    this.worker = null
  }

  private async call(method: string, args: unknown[], guard = true): Promise<GameSyncPayload> {
    const dispatch = async () => {
      const response = await this.request({ kind: 'call', method, args, viewer: this.viewer })
      return this.accept(response, guard)
    }
    return guard ? this.guardMutation(dispatch) : dispatch()
  }

  private async guardMutation<T>(operation: () => Promise<T>): Promise<T> {
    if (this.inflight) throw new Error('request already in flight')
    this.inflight = true
    try { return await operation() } finally { this.inflight = false }
  }

  private accept(response: LocalSandboxResponse & { ok: true }, changed = true): GameSyncPayload {
    assertPrereleaseAccess()
    this.sourceAccess?.assert()
    if (!('payload' in response)) {
      throw new Error('local sandbox returned no payload')
    }
    this.lastPersist = response.persist
    this.opts.onPersist?.(response.persist)
    this.emit(response.payload)
    if (changed) this.rehearsalOfferListeners.forEach(listener => listener(response.rehearsalOffer ?? null))
    return response.payload
  }

  private emit(payload: GameSyncPayload): void {
    this.listeners.forEach((cb) => cb(payload))
  }

  private spawn(): Promise<void> {
    // Terminate any previous worker first — e.g. a failed startFromPersisted()
    // has already spawned one before rejecting, and the fallback start() must
    // not leak it as an idle GameCore worker for the life of the page.
    this.worker?.terminate()
    const factory = this.opts.workerFactory ?? defaultWorkerFactory
    const worker = factory()
    this.worker = worker
    this.isReady = false
    worker.onmessage = (event) => this.handleMessage(event.data)
    return new Promise((resolve, reject) => {
      // Reject on worker error or a startup deadline so a blocked worker
      // surfaces instead of hanging on the loading screen forever — the
      // request-level timeout only arms after start(). The deadline starts
      // once the worker's code is downloaded; the download has its own limit.
      let timer: ReturnType<typeof setTimeout> | undefined
      let settled = false
      const armStartup = () => {
        if (settled) return
        timer = setTimeout(
          () => reject(new Error('local sandbox worker failed to start')),
          this.opts.timeoutMs ?? DEFAULT_TIMEOUT_MS,
        )
      }
      if (worker.loaded) worker.loaded.then(armStartup, () => undefined)
      else armStartup()
      const settleReady = () => { settled = true; clearTimeout(timer); resolve() }
      worker.onerror = (event) => {
        settled = true
        clearTimeout(timer)
        const message = (event as { message?: string })?.message ?? 'local sandbox worker error'
        reject(new Error(message))
      }
      if (this.isReady) { settleReady(); return }
      this.readyResolvers.push(settleReady)
    })
  }

  private handleMessage(message: LocalSandboxResponse): void {
    if (message.kind === 'ready') {
      this.isReady = true
      this.readyResolvers.splice(0).forEach((resolve) => resolve())
      return
    }
    const entry = this.pending.get(message.id)
    if (!entry) return
    this.pending.delete(message.id)
    clearTimeout(entry.timer)
    if (message.ok) {
      try { assertPrereleaseAccess(); this.sourceAccess?.assert() } catch (error) { entry.reject(error instanceof Error ? error : new Error(String(error))); return }
      entry.resolve(message)
    } else {
      entry.reject(new Error(message.error))
    }
  }

  private request(
    request: Omit<Extract<LocalSandboxRequest, { kind: 'init' }>, 'id'>
      | Omit<Extract<LocalSandboxRequest, { kind: 'restore' }>, 'id'>
      | Omit<Extract<LocalSandboxRequest, { kind: 'call' }>, 'id'>
      | Omit<Extract<LocalSandboxRequest, { kind: 'rehearse' }>, 'id'>,
  ): Promise<LocalSandboxResponse & { ok: true }> {
    try { assertPrereleaseAccess(); this.sourceAccess?.assert() } catch (error) { return Promise.reject(error) }
    if (this.destroyed) return Promise.reject(new Error('transport destroyed'))
    if (this.recovering) return Promise.reject(new Error('local sandbox is recovering'))
    const worker = this.worker
    if (!worker) return Promise.reject(new Error('transport not started'))

    const id = ++this.reqCounter
    const timeoutMs = this.opts.timeoutMs ?? DEFAULT_TIMEOUT_MS
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { void this.recoverFromTimeout(id) }, timeoutMs)
      this.pending.set(id, { resolve, reject, timer })
      worker.postMessage({ ...request, id, ...(this.sourceAccess ? { admission: this.sourceAccess.lease() } : {}) } as LocalSandboxRequest)
    })
  }

  private async preparePublicAccess(config: LocalGameConfig, newGame = false): Promise<void> {
    if (!isPrereleaseClient() && !config.publicInputs) return
    if (!config.publicInputs) throw new Error('Fixed public inputs required')
    this.sourceAccess?.stop()
    const access = new PublicSandboxAccess(config.publicInputs, () => { this.destroy(); pausePublicSandbox() })
    this.sourceAccess = access
    await access.start(newGame)
  }

  private rejectAllPending(error: Error): void {
    this.pending.forEach((entry) => {
      clearTimeout(entry.timer)
      entry.reject(error)
    })
    this.pending.clear()
  }

  /**
   * The worker missed a deadline (runaway card code): kill it, rebuild from
   * the last good persist snapshot, and roll the UI back to that step.
   */
  private async recoverFromTimeout(timedOutId: number): Promise<void> {
    if (this.destroyed || this.recovering) return
    this.recovering = true
    this.rehearsalOfferListeners.forEach(listener => listener(null))
    const error = 'local sandbox timed out'
    this.rejectAllPending(new Error(error))
    this.worker?.terminate()
    this.worker = null

    const persisted = this.lastPersist
    if (!persisted) {
      this.recovering = false
      return
    }
    try {
      await this.preparePublicAccess(persisted.config)
      await this.spawn()
      this.recovering = false
      const response = await this.request({ kind: 'restore', persisted, viewer: this.viewer })
      this.accept(response)
      this.opts.onRecovered?.({ error })
    } catch (restoreError) {
      this.recovering = false
      console.warn('[local-sandbox] recovery failed:', restoreError, 'after request', timedOutId)
    }
  }
}

export type { LocalGameConfig, PersistedLocalGame, ViewerSpec }
