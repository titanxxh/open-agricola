import { formalIdentityPolicy } from './formal-identity-boundary.ts'
import { handlePrereleaseRoute, requirePrereleaseRequest } from './prerelease-routes'
import { getPrereleaseSessions } from './prerelease-sessions'
import { allowAnonymousAccess } from './anonymous-access'
import { BetaAccessStore } from './beta-access-store'
import { createBetaAccessHandler } from './beta-access-routes'
import { createPrereleaseAuthorityHandler } from './prerelease-authority-routes'
import { createPrereleaseLifecycleHandler } from './prerelease-lifecycle-routes'
import { betaAccountState } from './experimental-features'
import { createBugReportFeedbackHandler } from './bug-report-feedback-routes'
import { BugReportFeedbackService } from './bug-report/feedback-service'
import './language-packs'
import { WEB_PUSH_KINDS } from '../shared/contract/web-push'
import { WebPushStore } from './web-push/store'
import { WebPushDelivery } from './web-push/delivery'
import { webPushRuntime } from './web-push/provider'
import { createWebPushHandler } from './web-push/routes'
import { recoverPendingSubmissions } from './workshop-pr/submission-service'
import { SubmissionStore } from './workshop-pr/submission-store'
import { WorkshopGitHubApp } from './workshop-pr/github-app'
import { createObservationDatabase } from './observability/database'
import { createCollector } from './observability/collector'
import { operationsMetrics } from './observability/metrics'
import { clientIp as getClientIp } from './client-ip'
import { createOperationsHandler } from './observability/http'
import { InvalidationStore } from './invalidation'
import { SandboxAuthority } from './game/sandbox-authority'
import { RoomDirectory } from './game/room-directory'
import { CommandStore } from './game/command-store'
import { discoverRoom } from './game/room-discovery'
import { forwardRoomRequest } from './room-http-routing'
import type { RoomDiscoveryRequest } from '../shared/contract/protocol/routing'
import { CLIENT_CAPABILITIES_HEADER } from '../shared/contract/client-capabilities'
import { isUniqueViolation, isWorkshopSubmissionInProgress } from './database/errors'
import { consumeRateLimit } from './database/rate-limit'
import { searchPlayersByPrefix } from './game/room-access'
import { createServer } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { randomUUID } from 'node:crypto'
import { listMyActiveRooms } from './lobby-my-rooms'
import { handleGameRoute, configureSandboxAuthority, disposeSandboxSessionsForUser, shutdownSandboxSessions } from './game-router.ts'
import { handleWorkshopRoute } from './workshop.ts'
import { createWsServer } from './connection/ws-server.ts'
import { ReplayPackageStore } from './game/replay-package/package-store'
import { queueReplayPackage } from './game/replay-package/job-store'
import { ReplayPackageScheduler } from './game/replay-package/scheduler'
import { setNonOverlappingInterval } from './non-overlapping-interval'
import { initializeDatabase, getDb, cleanExpiredSessions } from './db.ts'
import { PostgresRoomPersistence } from './game/persistence/postgres-adapter.ts'
import {
  login,
  deleteAccount,
  logout,
  logoutAll,
  validateSession,
  updateDisplayName,
  changePassword,
  cleanupPendingPasswordUser,
  isAdmin,
  createSession,
  deferAccountDeletion,
  claimPendingAccountDeletion,
  renewAccountDeletion,
  finishAccountDeletion,
  registerPasswordUser,
  requestAccountDeletion,
  requestPasswordReset,
  resendVerificationEmail,
  resetPasswordWithToken,
  sendVerificationEmail,
  verifyEmailToken,
  type AuthErrorCode,
  type AuthUser,
} from './auth.ts'
import { assertProductionCookieConfig, clearSessionCookie, clearOperationsCookie, serializeOnboardingCookie, serializeSessionCookie } from './auth-cookies.ts'
import { corsHeaders, getRequestOrigin, normalizeOrigin } from './http-origin.ts'
import { httpAdmission, requestSessionToken } from './request-auth'
import { BROWSER_AUTH_HEADER, BROWSER_AUTH_VERSION, type BrowserAuthPolicy } from '../shared/contract/browser-auth'
import { createInvite, listInvites, revokeInvite } from './invites.ts'
import {
  handleLinkedIdentities,
  handleOAuthCallback,
  handleOAuthLinkComplete,
  handleOAuthStart,
  handleOnboardingComplete,
  handleRegistrationPolicy,
} from './oauth/handler.ts'
import { assertOAuthProvider } from './oauth/providers.ts'
import { createOnboardingTicket, findIdentity } from './oauth/store.ts'
import { createHttpDrain, installShutdownHandlers, ShutdownTasks, WORKER_SHUTDOWN_MESSAGE } from './shutdown.ts'
import { GameContextStore } from './game/game-context-store.ts'
import { buildGameResult } from './game/room-persistence-checkpoint.ts'
import { handleGameContextRoute } from './game-context-routes.ts'
import { ReplayStore } from './game/replay-store.ts'
import { handleReplayRoute, ReplayBuildGate, ReplayReadLimiter, SEGMENT_READ_LIMIT_PER_MINUTE } from './replay-routes.ts'
import { GameSession } from './game/authoritative-session.ts'
import { encodeReplayFrame, type JsonValue } from './game/replay-codec.ts'
import { abortResources, getResources, closeResources } from './storage/runtime'
import { ReplayResources } from './storage/replay-resources'
import { objectHash } from './storage/s3-store'
import { REPLAY_SCHEMA_VERSION } from './game/room-committer.ts'
import {
  bugReportsEnabled,
  handleBugReportRoute,
  isBugReportRuntimeReady,
} from './bug-report-routes.ts'
import {
  BugReportDelivery,
  BugReportError,
  BugReportStore,
  TokenCipher,
} from './bug-report/bug-report-store.ts'
import { GitHubIssueClient } from './bug-report/github-issue-client.ts'
import { applyReplayRemovalLedger } from './game/replay-removal.ts'
import { listEndedGames } from './game/prerelease-archive-retention'
import { collectPrereleaseArchives } from './game/prerelease-archive-cleanup'
import { adminTakedownCard, markBuiltInMergedCards, reconcilePendingMerges } from './workshop-drafts.ts'
import { ALL_CARD_IMPLS } from '../shared/cards/register-all.ts'
import { createFrontendHosting } from './frontend-hosting'
import { createCommunityQrHandler } from './community-qr'
import { createWhatsNewHandler } from './whats-new'
import { createRetentionPolicyHandler } from './retention-policy-routes'
import { createGamePreferencesHandler } from './game-preferences-routes'
import { GamePreferencesStore } from './game/game-preferences-store'
import { RoomRetentionStore } from './game/room-retention-store'

assertProductionCookieConfig()
const handleFrontend = createFrontendHosting()
const handleCommunityQr = createCommunityQrHandler()
const handleWhatsNew = createWhatsNewHandler()

const serverCorsHeaders = () => corsHeaders({
  methods: 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
  headers: `Content-Type, Authorization, ${CLIENT_CAPABILITIES_HEADER}, ${BROWSER_AUTH_HEADER}`,
})

const sendJson = (res: ServerResponse, status: number, payload: unknown, headers: Record<string, string | string[]> = {}) => {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...serverCorsHeaders(), ...headers })
  res.end(JSON.stringify(payload))
}

const authError = (code: AuthErrorCode, error: string) => ({ ok: false, code, error })

const changePasswordErrorCode = (error: string): AuthErrorCode =>
  error === 'User not found' ? 'not_authenticated' : 'invalid_password'

const readBody = (req: IncomingMessage): Promise<string> =>
  new Promise((resolve) => {
    let data = ''
    req.on('data', (chunk: Buffer) => { data += chunk.toString() })
    req.on('end', () => resolve(data))
  })

/** Parse JSON body, return null on failure. */
const parseBody = async <T = Record<string, unknown>>(req: IncomingMessage): Promise<T | null> => {
  try {
    const raw = await readBody(req)
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

const RATE_LIMIT_WINDOW = 60_000
const RATE_LIMIT_MAX = 10
const DAY_MS = 24 * 60 * 60 * 1000
const MAX_INVITE_AGE_MS = 365 * DAY_MS

async function checkRateLimit(ip: string): Promise<boolean> {
  if (process.env.DISABLE_RATE_LIMIT === '1') return true
  return (await consumeRateLimit(getDb(), 'authentication', ip, RATE_LIMIT_MAX, RATE_LIMIT_WINDOW)).allowed
}


const getAuthToken = async (req: IncomingMessage): Promise<string> => requestSessionToken(req)

async function requireAdmin(req: IncomingMessage, res: ServerResponse): Promise<Awaited<AuthUser | null>> {
  const token = (await getAuthToken(req))
  const user = (await validateSession(token))
  if (!user) {
    sendJson(res, 401, authError('not_authenticated', 'Not authenticated'))
    return null
  }
  if (!isAdmin(user.username)) {
    sendJson(res, 403, authError('admin_required', 'Admin only'))
    return null
  }
  return user
}

// Initialize shared schema before accepting requests.
await initializeDatabase()
// Release-window takeover (#642): merged workshop cards now present in the
// built-in registry switch to the built-in definition.
{
  const graduated = (await reconcilePendingMerges(getDb()))
  if (graduated > 0) console.log(`[workshop] ${graduated} pending merge(s) graduated`)
  const { flagged, unflagged } = (await markBuiltInMergedCards(getDb(), Object.keys(ALL_CARD_IMPLS)))
  if (flagged > 0) console.log(`[workshop] ${flagged} merged card(s) now served by the built-in registry`)
  if (unflagged > 0) console.log(`[workshop] ${unflagged} merged card(s) fell back to their workshop snapshot (registry rollback)`)
}
if (process.env.NODE_ENV !== 'test') {
  await applyReplayRemovalLedger(getDb(), { resources: getResources() })
  await collectPrereleaseArchives(getDb(), getResources(), process.env.REPLAY_VIEWER_BUILD_ID ?? '')
}

// Wire up room persistence adapter before creating the WS server
const directory = new RoomDirectory(getDb())
const invalidations = new InvalidationStore(getDb())
const persistence = new PostgresRoomPersistence(getDb(), directory)
const gameContextStore = new GameContextStore(getDb())
const handlePrereleaseLifecycle = createPrereleaseLifecycleHandler({ db: getDb(), requireAdmin })
const handlePrereleaseAuthority = createPrereleaseAuthorityHandler({ db: getDb(), getSourceToken: getAuthToken })
const betaAccessStore = new BetaAccessStore(getDb())
const handleBetaAccess = createBetaAccessHandler({ store: betaAccessStore, requireAdmin })
const handleBugReportFeedback = createBugReportFeedbackHandler({ service: new BugReportFeedbackService(getDb()),
  requireAdmin, authenticate: async req => validateSession(await getAuthToken(req)) })
const handleRetentionPolicy = createRetentionPolicyHandler({ store: new RoomRetentionStore(getDb()), requireAdmin })
const gamePreferencesStore = new GamePreferencesStore(getDb())
const handleGamePreferences = createGamePreferencesHandler({ store: gamePreferencesStore,
  authenticate: async req => validateSession(await getAuthToken(req)) })
const replayStore = new ReplayStore(getDb())
const replayPackageStore = new ReplayPackageStore(getDb())
const replayReadLimiter = new ReplayReadLimiter()
const replaySegmentLimiter = new ReplayReadLimiter(SEGMENT_READ_LIMIT_PER_MINUTE)
const replayBuildGate = new ReplayBuildGate()
const externalWork = new AbortController()
const shutdownAwareFetch: typeof fetch = (input, init) => {
  const callerSignal = init?.signal ?? (input instanceof Request ? input.signal : undefined)
  return fetch(input, { ...init, signal: callerSignal
    ? AbortSignal.any([callerSignal, externalWork.signal])
    : externalWork.signal })
}
const bugReportCipher = TokenCipher.fromEnv()
const bugReportGithub = GitHubIssueClient.fromEnv(shutdownAwareFetch)
const bugReportStore = bugReportCipher
  ? new BugReportStore(getDb(), bugReportCipher)
  : null
const bugReportDelivery = bugReportStore && bugReportGithub
  ? new BugReportDelivery(
      bugReportStore,
      bugReportGithub,
      process.env.PUBLIC_APP_ORIGIN ?? '',
    )
  : null
const bugReportRuntime = bugReportStore
  ? {
      db: getDb(),
      store: bugReportStore,
      delivery: bugReportDelivery,
      github: bugReportGithub,
    }
  : null

type ReplayFixture = 'ready' | 'preparing' | 'failed' | 'damaged' | 'v1' | 'none'
const REPLAY_FIXTURES: readonly ReplayFixture[] = ['ready', 'preparing', 'failed', 'damaged', 'v1', 'none']

const createCompletedReplayFixture = async (defaultNames: boolean, replay: ReplayFixture, initialState?: unknown, ownerUserId?: string) => {
  const recordReplay = replay !== 'none'
  const viewerBuildId = process.env.REPLAY_VIEWER_BUILD_ID ?? ''
  const viewer = await new ReplayResources(getResources()).viewer(viewerBuildId)
  if (recordReplay && !viewer) {
    throw new Error('Replay viewer build is unavailable')
  }
  const roomId = `replay-${randomUUID()}`
  const session = new GameSession(42, undefined, {
    playerCount: 2,
    playerNames: defaultNames ? ['Player 2'] : ['Alice', 'Bob'],
  })
  if (initialState !== undefined && !session.loadState(initialState).ok) {
    throw new Error('Invalid initial Replay fixture state')
  }
  const capture = (): JsonValue => {
    const payload = session.buildSyncPayload(session.getState(), [], 'debug')
    return JSON.parse(JSON.stringify({
      ...payload.state,
      ...(payload.state.gameOver ? { scores: payload.scores ?? [] } : {}),
    })) as JsonValue
  }
  const frames = [capture()]
  session.state.players[0]!.resources.wood += 3
  frames.push(capture())
  session.state.currentPlayerIndex = 1
  session.state.players[1]!.resources.food += 2
  session.state.gameOver = true
  frames.push(capture())

  let checkpointStepNo = 0
  const encoded = frames.map((frame, stepNo) => {
    const step = encodeReplayFrame({
      frame,
      // A new checkpoint keeps step 2 intact when step 1 is damaged.
      previousFrame: replay === 'damaged' && stepNo === 2 ? null : frames[stepNo - 1] ?? null,
      stepNo,
      previousCheckpointStepNo: checkpointStepNo,
    })
    checkpointStepNo = step.checkpointStepNo
    return step
  })
  const now = Date.now()
  const result = buildGameResult({ id: roomId, session, players: [], maxPlayers: session.state.players.length,
    version: 0, status: 'playing', startedAt: now - 1000,
    seatOwners: ownerUserId ? session.state.players.flatMap((_, playerIndex) =>
      playerIndex === 0
        ? [{ playerIndex, userId: ownerUserId }] : []) : [],
  }, now)
  const db = getDb()
  ;(await db.transaction(async () => {
    ;(await db.prepare(`
      INSERT INTO game_contexts (
        room_id, lifecycle, phase, replay_status, expires_at,
        removal_reason, created_at, updated_at
      ) VALUES (?, 'completed', NULL, ?, NULL, NULL, ?, ?)
    `).run(roomId, recordReplay ? 'available' : 'legacy_no_replay', now, now))
    if (recordReplay) {
      ;(await db.prepare(`
        INSERT INTO game_replays (
          room_id, schema_version, viewer_build_id, game_build_id, status,
          latest_step_no, missing_prefix, custom_cards_json, created_at, completed_at, package_version
        ) VALUES (?, ?, ?, ?, 'completed', ?, 0, '[]', ?, ?, ?)
      `).run(
        roomId,
        REPLAY_SCHEMA_VERSION,
        viewerBuildId,
        process.env.GAME_BUILD_ID ?? 'test-build',
        frames.length - 1,
        now,
        now,
        replay === 'v1' ? null : viewer?.replayPackageVersion ?? null,
      ))
      const insertStep = db.prepare(`
        INSERT INTO game_replay_steps (
          room_id, step_no, room_version, checkpoint_step_no, player_index,
          command_type, intent_json, payload_kind, payload_gzip, frame_hash, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      const commandTypes = ['initial', 'takeAction', 'resolveChoice']
      for (const [stepNo, step] of encoded.entries()) {
      await insertStep.run(
        roomId,
        stepNo,
        stepNo,
        step.checkpointStepNo,
        stepNo === 0 ? null : stepNo - 1,
        commandTypes[stepNo],
        JSON.stringify(stepNo === 0 ? {} : { value: stepNo }),
        step.payloadKind,
        replay === 'damaged' && stepNo === 1 ? Buffer.from('damaged') : step.payloadGzip,
        step.frameHash,
        now + stepNo,
      )
      }
    }
    await db.prepare(`
      INSERT INTO game_results (
        room_id, started_at, finished_at, rounds_played, player_count,
        enable_community_deck, enable_parent_cards, enable_through_the_seasons,
        enable_farmers_of_the_moor, enable_snake_opening, enable_moor_balance_rules
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(roomId, result.startedAt, result.finishedAt, result.roundsPlayed, result.playerCount,
      Number(result.communityDeck), Number(result.parentCards), Number(result.throughTheSeasons),
      Number(result.farmersOfTheMoor), Number(result.snakeOpening), Number(result.moorBalanceRules))
    const insertPlayer = db.prepare(`
      INSERT INTO game_result_players (
        room_id, player_index, game_player_id, user_id, display_name, score, name_is_default
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `)
    for (const player of result.players) {
      await insertPlayer.run(roomId, player.playerIndex, player.gamePlayerId, player.userId,
        player.displayName, player.score, player.nameIsDefault === true ? 1 : 0)
    }
    await queueReplayPackage(db, roomId)
    if (replay === 'preparing') {
      await db.prepare('UPDATE replay_package_jobs SET available_at = ? WHERE room_id = ?').run(now + DAY_MS, roomId)
    } else if (replay === 'failed') {
      await db.prepare("UPDATE replay_package_jobs SET status = 'failed', attempts = 4, finished_at = ? WHERE room_id = ?").run(now, roomId)
    }
  })())
  if (replay === 'ready' || replay === 'damaged') await waitForReplayPackage(roomId)
  return {
    ok: true,
    roomId,
    firstStepHash: encoded[0]!.frameHash,
    ...(ownerUserId ? { ownedPlayerIndexes: result.players.filter(player => player.userId === ownerUserId).map(player => player.playerIndex) } : {}),
  }
}

/** Another caller may already be running this job, or another one. */
const waitForReplayPackage = async (roomId: string): Promise<void> => {
  for (let attempt = 0; attempt < 600; attempt += 1) {
    await replayPackages.runDue()
    const job = await getDb().prepare('SELECT status FROM replay_package_jobs WHERE room_id = ?').get<{ status: string }>(roomId)
    if (!job || job.status === 'ready') return
    if (job.status === 'failed') break
    await new Promise(resolve => setTimeout(resolve, 50))
  }
  throw new Error('Replay package fixture was not generated')
}

let wssCtx: Awaited<ReturnType<typeof createWsServer>> | null = null
const tasks = new ShutdownTasks()

let invalidationRunning = false
const processInvalidations = async (): Promise<void> => {
  const instanceId = wssCtx?.authority?.instanceId
  if (!instanceId || invalidationRunning) return
  invalidationRunning = true
  try {
    await invalidations.drain(instanceId, async operation => {
      if (operation.kind === 'user') disposeSandboxSessionsForUser(operation.subjectId)
      await wssCtx!.applyInvalidation(operation)
    })
  } finally { invalidationRunning = false }
}

const retryPendingAccountDeletion = async (userId?: string): Promise<void> => {
  const claim = await claimPendingAccountDeletion(userId)
  if (!claim) return
  let lostClaim = false
  const renew = setInterval(() => {
    void renewAccountDeletion(claim).then(ok => { if (!ok) lostClaim = true }, () => { lostClaim = true })
  }, 10000)
  try {
    const operation = await invalidations.latest('user', claim.userId)
    if (operation?.pending) { await deferAccountDeletion(claim, 'instances_retiring', Date.now() + 1000); return }
    const external = await getDb().prepare(`SELECT 1 WHERE EXISTS(SELECT 1 FROM bug_reports WHERE reporter_user_id=? AND (submitted_at IS NOT NULL OR github_issue_number IS NOT NULL))
      OR EXISTS(SELECT 1 FROM issue_submission_connections WHERE user_id=?)
      OR EXISTS(SELECT 1 FROM bug_report_feedback_subjects WHERE source='historical' AND reporter_user_id=? AND COALESCE(github_issue_state,'open')<>'deleted')`).get(claim.userId, claim.userId, claim.userId)
    if (external) {
      if (!bugReportDelivery) throw new BugReportError('bug_report_deletion_failed', 503)
      await bugReportDelivery.deleteReporter(claim.userId)
    }
    if (!lostClaim) await finishAccountDeletion(claim)
  } catch (error) {
    const failure = error instanceof BugReportError ? error : new BugReportError('bug_report_deletion_failed', 503)
    if (!lostClaim) await deferAccountDeletion(claim, failure.code, failure.retryAt)
  } finally { clearInterval(renew) }
}

const invalidationTimer = setInterval(() => {
  void tasks.run(processInvalidations).catch(error => console.error('[invalidation] cleanup pending', error))
}, 1000)

// Periodically clean expired sessions and replay evidence (every hour)
const sessionCleanupTimer = setInterval(() => {
  void tasks.run(async () => {
    await cleanExpiredSessions()
    await pushStore.discardUnavailableDeliveries()
    await directory.cleanup()
    await new CommandStore(getDb()).cleanup()
    await wssCtx?.committer?.cleanupReplayAssets()
  }).catch(error => console.error('[storage] periodic cleanup pending', error))
}, 60 * 60 * 1000)
const pushStore = new WebPushStore(getDb())
const pushRuntime = webPushRuntime(process.env, shutdownAwareFetch)
const handleWebPush = createWebPushHandler({ store: pushStore, ...pushRuntime, sendJson })
const pushDelivery = pushRuntime.send ? new WebPushDelivery(pushStore, pushRuntime.send) : null
const pushTimer = pushDelivery ? setNonOverlappingInterval(
  () => tasks.run(() => pushDelivery.deliverDue(WEB_PUSH_KINDS)),
  5_000,
  () => { console.warn('[web-push] delivery deferred') },
) : null
pushTimer?.unref()

const replayPackages = new ReplayPackageScheduler(getDb(), `${process.env.INSTANCE_SLOT ?? 'app'}:${process.pid}`)
const replayPackageTimer = setNonOverlappingInterval(
  () => tasks.run(() => replayPackages.runDue()),
  5_000,
  error => { console.error('[replay-package] scheduling deferred', error) },
)
replayPackageTimer.unref()
const prereleaseArchiveCleanupTimer = process.env.RELEASE_CHANNEL === 'prerelease' ? setNonOverlappingInterval(
  () => tasks.run(() => collectPrereleaseArchives(getDb(), getResources(), process.env.REPLAY_VIEWER_BUILD_ID ?? '')),
  60_000,
  error => console.error('[storage] prerelease archive cleanup pending', error),
) : undefined
prereleaseArchiveCleanupTimer?.unref()

const bugReportDeliveryTimer = setNonOverlappingInterval(
  () => tasks.run(async () => {
    await retryPendingAccountDeletion()
    await bugReportDelivery?.retryGrantRevocation()
    if (isBugReportRuntimeReady(bugReportRuntime)) await bugReportDelivery?.deliverDue()
  }),
  5_000,
  () => { console.error('[bug-report-delivery] delivery loop failed') },
)

const observationDb = createObservationDatabase()
const handleOperations = createOperationsHandler({ db: getDb(), collect: createCollector(getDb(), 'app', () => wssCtx?.observation(), () => wssCtx?.authority?.instanceId, async () => (await wssCtx?.committer?.canCreateRoom())?.ok === true, observationDb) })
let submissionRecoveryRunning = false
const submissionApp = WorkshopGitHubApp.fromEnv(shutdownAwareFetch)
const submissionRecoveryTimer = setInterval(() => {
  if (!submissionApp || process.env.WORKSHOP_PR_ENABLED !== 'true' || submissionRecoveryRunning) return
  submissionRecoveryRunning = true
  void tasks.run(() => recoverPendingSubmissions(new SubmissionStore(getDb()), submissionApp))
    .catch(() => { console.warn('[workshop] submission reconciliation deferred') })
    .finally(() => { submissionRecoveryRunning = false })
},15_000)
submissionRecoveryTimer.unref()

const server = createServer((req, res) => {
  operationsMetrics.http(req, res)
  if (!http.accepting) {
    res.setHeader('Connection', 'close')
    sendJson(res, 503, { error: 'Application is shutting down' })
    return
  }
  void tasks.run(() => handleRequest(req, res)).catch(error => {
    console.error('[http] request failed', error)
    if (!res.headersSent) sendJson(res, 503, { error: 'Service temporarily unavailable' })
    else res.destroy()
  })
})
const http = createHttpDrain(server)

async function handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.url === '/internal/metrics' && await handleOperations(req, res)) return
  if (await handlePrereleaseRoute(req, res)) return
  if (!(await requirePrereleaseRequest(req, res))) return
  if (await handleFrontend(req, res)) return
  res.setHeader('Cache-Control', 'no-store')
  if (!req.url) {
    sendJson(res, 404, { error: 'Not found' })
    return
  }

  // CORS preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(204, serverCorsHeaders())
    res.end()
    return
  }

  const admission = httpAdmission(req)
  if (!admission.ok) {
    sendJson(res, admission.status, { ok: false, code: admission.code })
    return
  }

  if (req.method === 'GET' && req.url === '/api/auth/browser-policy') {
    const appOrigin = normalizeOrigin(process.env.PUBLIC_APP_ORIGIN)
    const apiOrigin = normalizeOrigin(process.env.PUBLIC_API_BASE)
    const buildId = process.env.GAME_BUILD_ID ?? ''
    if (process.env.NODE_ENV !== 'production' || !appOrigin?.startsWith('https:') || !apiOrigin?.startsWith('https:') || !/^[a-f0-9]{40}$/.test(buildId)) {
      sendJson(res, 503, { ok: false, code: 'browser_policy_unavailable' })
    } else {
      sendJson(res, 200, { version: BROWSER_AUTH_VERSION, buildId, appOrigin, apiOrigin, ...formalIdentityPolicy(buildId) } satisfies BrowserAuthPolicy)
    }
    return
  }

  if (await handlePrereleasePublicSandbox(req, res)) return
  if (await handleCommunityQr(req, res)) return
  if (await handleWhatsNew(req, res)) return
  if (await handlePrereleaseLifecycle(req, res)) return
  if (await handlePrereleaseAuthority(req, res)) return
  if (await handleBetaAccess(req, res)) return
  if (await handleBugReportFeedback(req, res)) return
  if (await handleWebPush(req, res)) return
  if (await handleRetentionPolicy(req, res)) return
  if (await handleGamePreferences(req, res)) return
  if (await handleOperations(req, res)) return

  // ── Health ─────────────────────────────────────────────
  if (req.method === 'GET' && req.url === '/api/health') {
    if (bugReportsEnabled() && !isBugReportRuntimeReady(bugReportRuntime)) {
      sendJson(res, 503, { ok: false, error: 'bug report delivery is unavailable' })
      return
    }
    const readiness = await wssCtx?.committer?.canCreateRoom()
    if (readiness && !readiness.ok) {
      sendJson(res, 503, { ok: false, error: readiness.error })
      return
    }
    sendJson(res, 200, { ok: true })
    return
  }

  if (
    req.url.startsWith('/api/v1/replays/')
    || req.url.startsWith('/replay-viewers/')
    || req.url.startsWith('/replay-assets/')
  ) {
    if ((await handleReplayRoute(req, res, replayStore, {
      resources: new ReplayResources(getResources()),
      packages: replayPackageStore,
      limiter: replayReadLimiter,
      segmentLimiter: replaySegmentLimiter,
      gate: replayBuildGate,
    }))) return
  }

  const requestUser = (await validateSession((await getAuthToken(req))))

  if (req.method === 'POST' && req.url === '/api/rooms/locate') {
    const anonymous = process.env.NODE_ENV !== 'production' && allowAnonymousAccess()
    if (!requestUser && !anonymous) { sendJson(res, 401, { error: 'Login required', code: 'login_required' }); return }
    try {
      const input = JSON.parse(await readBody(req)) as RoomDiscoveryRequest
      const route = await discoverRoom(directory, requestUser ? `user:${requestUser.id}` : 'development-anonymous', input, requestUser?.id)
      sendJson(res, 200, route)
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? error.code : 'room_unavailable'
      sendJson(res, code === 'login_required' ? 401 : code === 'not_participant' ? 403 : 409, { code, error: error instanceof Error ? error.message : String(error) })
    }
    return
  }

  if (req.url.startsWith('/api/v1/game-contexts/')) {
    if ((await handleGameContextRoute(req, res, gameContextStore, requestUser))) return
  }

  // ── Auth routes ────────────────────────────────────────
  if (req.url?.startsWith('/api/auth/oauth/')) {
    const url = new URL(req.url, `http://${req.headers.host ?? 'localhost'}`)
    if ((req.method === 'GET' || req.method === 'POST') && url.pathname.endsWith('/start')) {
      await handleOAuthStart(req, res, url, requestUser)
      return
    }
    if (req.method === 'POST' && url.pathname.endsWith('/complete')) {
      await handleOAuthLinkComplete(req, res, url, requestUser)
      return
    }
    if (req.method === 'GET' && url.pathname.endsWith('/callback')) {
      await handleOAuthCallback(req, res, url)
      return
    }
  }

  if (req.url === '/api/auth/registration-policy' && req.method === 'GET') {
    handleRegistrationPolicy(req, res)
    return
  }

  if (req.url === '/api/auth/onboarding/complete' && req.method === 'POST') {
    await handleOnboardingComplete(req, res)
    return
  }

  if (req.url === '/api/auth/identities' && req.method === 'GET') {
    ;(await handleLinkedIdentities(req, res))
    return
  }

  if (req.url === '/api/auth/register' && req.method === 'POST') {
    const ip = getClientIp(req)
    if (!(await checkRateLimit(ip))) {
      sendJson(res, 429, authError('rate_limited', 'Too many requests'))
      return
    }
    const body = await parseBody<{
      username?: string
      email?: string
      password?: string
      confirmPassword?: string
      displayName?: string
      inviteCode?: string
    }>(req)
    if (!body?.username || !body.email || !body.password || !body.confirmPassword) {
      sendJson(res, 400, authError('missing_fields', 'Missing registration fields'))
      return
    }
    const result = await registerPasswordUser({
      username: body.username,
      email: body.email,
      password: body.password,
      confirmPassword: body.confirmPassword,
      displayName: body.displayName,
      inviteCode: body.inviteCode,
    })
    if (!result.ok) {
      sendJson(res, 400, result)
      return
    }
    try {
      await sendVerificationEmail(result.userId, body.email)
    } catch {
      ;(await cleanupPendingPasswordUser(result.userId, result.consumedInviteCodeHash))
      sendJson(res, 500, authError('email_delivery_failed', 'Failed to send verification email'))
      return
    }
    sendJson(res, 200, { ok: true, status: 'verification_required' })
    return
  }

  if (req.url === '/api/auth/login' && req.method === 'POST') {
    const ip = getClientIp(req)
    if (!(await checkRateLimit(ip))) {
      sendJson(res, 429, authError('rate_limited', 'Too many requests'))
      return
    }
    const body = await parseBody<{ username?: string; password?: string }>(req)
    if (!body?.username || !body.password) {
      sendJson(res, 400, authError('missing_fields', 'Missing username or password'))
      return
    }
    const result = await login(body.username, body.password)
    if (!result.ok) {
      sendJson(res, 400, result)
      return
    }
    sendJson(res, 200, { ok: true, user: result.user }, { 'Set-Cookie': [serializeSessionCookie(result.token, { requestOrigin: req.headers.origin }), clearOperationsCookie()] })
    return
  }

  if (req.url === '/api/auth/logout' && req.method === 'POST') {
    const token = (await getAuthToken(req))
    if (token) (await logout(token))
    sendJson(res, 200, { ok: true }, { 'Set-Cookie': [clearSessionCookie({ requestOrigin: req.headers.origin }), clearOperationsCookie()] })
    return
  }

  if (req.url === '/api/auth/logout-all' && req.method === 'POST') {
    const token = (await getAuthToken(req))
    const user = (await validateSession(token))
    if (user) {
      ;(await logoutAll(user.id))
      wssCtx?.closeUserConnections(user.id)
    }
    sendJson(res, 200, { ok: true }, { 'Set-Cookie': [clearSessionCookie({ requestOrigin: req.headers.origin }), clearOperationsCookie()] })
    return
  }

  if (req.url === '/api/auth/account' && req.method === 'DELETE') {
    const token = (await getAuthToken(req))
    const user = (await validateSession(token))
    if (!user) { sendJson(res, 401, authError('not_authenticated', 'Not authenticated')); return }
    let operation
    try {
      operation = await invalidations.begin('user', user.id, () => requestAccountDeletion(user.id))
    } catch (error) {
      if (!isWorkshopSubmissionInProgress(error)) throw error
      sendJson(res,409,{ok:false,code:'submission_in_progress',error:'Recover the pending Workshop submission before deleting'})
      return
    }
    await processInvalidations()
    await retryPendingAccountDeletion(user.id)
    const pending = !!await getDb().prepare('SELECT 1 FROM users WHERE id=?').get(user.id)
    sendJson(res, pending ? 202 : 200, { ok: true, pending, operationId: operation.id }, {
      'Set-Cookie': [clearSessionCookie({ requestOrigin: req.headers.origin }), clearOperationsCookie()],
    })
    return
  }

  if (req.url === '/api/auth/profile' && req.method === 'PATCH') {
    const token = (await getAuthToken(req))
    const user = (await validateSession(token))
    if (!user) { sendJson(res, 401, authError('not_authenticated', 'Not authenticated')); return }
    const body = await parseBody<{ displayName?: string }>(req)
    const err = (await updateDisplayName(user.id, body?.displayName ?? ''))
    if (err) { sendJson(res, 400, authError('invalid_display_name', err)); return }
    sendJson(res, 200, { ok: true })
    return
  }

  if (req.url === '/api/auth/change-password' && req.method === 'POST') {
    const token = (await getAuthToken(req))
    const user = (await validateSession(token))
    if (!user) { sendJson(res, 401, authError('not_authenticated', 'Not authenticated')); return }
    const body = await parseBody<{ oldPassword?: string; newPassword?: string }>(req)
    if (!body?.oldPassword || !body.newPassword) {
      sendJson(res, 400, authError('missing_fields', 'Missing oldPassword or newPassword')); return
    }
    const err = await changePassword(user.id, body.oldPassword, body.newPassword)
    if (err) { sendJson(res, 400, authError(changePasswordErrorCode(err), err)); return }
    sendJson(res, 200, { ok: true })
    return
  }

  if (req.url?.startsWith('/api/auth/verify-email') && req.method === 'GET') {
    const parsed = new URL(req.url, getRequestOrigin(req) || 'http://localhost')
    const token = parsed.searchParams.get('token') ?? ''
    const result = (await verifyEmailToken(token))
    const appOrigin = process.env.PUBLIC_APP_ORIGIN || '/'
    if (!result.ok) {
      res.statusCode = 302
      res.setHeader('Location', `${appOrigin.replace(/\/?$/, '/')}?page=login&authError=invalid_or_expired_token`)
      res.end()
      return
    }
    res.statusCode = 302
    res.setHeader('Location', `${appOrigin.replace(/\/?$/, '/')}?page=login`)
    res.setHeader('Cache-Control', 'no-store')
    res.end()
    return
  }

  if (req.url === '/api/auth/resend-verification' && req.method === 'POST') {
    const ip = getClientIp(req)
    if (!(await checkRateLimit(ip))) {
      sendJson(res, 429, authError('rate_limited', 'Too many requests'))
      return
    }
    const body = await parseBody<{ email?: string }>(req)
    if (!body?.email) {
      sendJson(res, 400, authError('missing_fields', 'Missing email'))
      return
    }
    const result = await resendVerificationEmail(body.email)
    sendJson(res, result.ok ? 200 : 500, result)
    return
  }

  if (req.url === '/api/auth/password-reset/request' && req.method === 'POST') {
    if (!(await checkRateLimit(getClientIp(req)))) {
      sendJson(res, 429, authError('rate_limited', 'Too many requests'))
      return
    }
    const body = await parseBody<{ identifier?: unknown }>(req)
    if (typeof body?.identifier !== 'string' || !body.identifier.trim()) {
      sendJson(res, 400, authError('missing_fields', 'Missing username or email'))
      return
    }
    const result = await requestPasswordReset(body.identifier)
    sendJson(res, result.ok ? 200 : 500, result)
    return
  }

  if (req.url === '/api/auth/password-reset/complete' && req.method === 'POST') {
    if (!(await checkRateLimit(getClientIp(req)))) {
      sendJson(res, 429, authError('rate_limited', 'Too many requests'))
      return
    }
    const body = await parseBody<{ token?: unknown; password?: unknown; confirmPassword?: unknown }>(req)
    if (typeof body?.token !== 'string' || typeof body.password !== 'string' || typeof body.confirmPassword !== 'string') {
      sendJson(res, 400, authError('missing_fields', 'Missing token or password'))
      return
    }
    const result = await resetPasswordWithToken(body.token, body.password, body.confirmPassword)
    if (!result.ok) {
      sendJson(res, 400, result)
      return
    }
    wssCtx?.closeUserConnections(result.user.id)
    sendJson(res, 200, { ok: true, user: result.user }, {
      'Cache-Control': 'no-store',
      'Set-Cookie': [serializeSessionCookie(result.token, { requestOrigin: req.headers.origin }), clearOperationsCookie()],
    })
    return
  }

  if (req.url === '/api/auth/me' && req.method === 'GET') {
    const token = (await getAuthToken(req))
    const user = (await validateSession(token))
    if (!user) {
      sendJson(res, 401, authError('not_authenticated', 'Not authenticated'))
      return
    }
    sendJson(res, 200, { ok: true, user: { ...user, isAdmin: isAdmin(user.username), ...await betaAccountState(user.id) } })
    return
  }

  if (req.url?.startsWith('/api/test/oauth/') && req.method === 'POST') {
    if (process.env.NODE_ENV === 'production' || process.env.ENABLE_AUTH_TEST_HELPERS !== '1') {
      sendJson(res, 404, { error: 'Not found' })
      return
    }

    const url = new URL(req.url, `http://${req.headers.host ?? 'localhost'}`)
    const parts = url.pathname.split('/')
    const provider = parts[4] ?? ''
    if (parts.length !== 6 || parts[5] !== 'callback') {
      sendJson(res, 404, { error: 'Not found' })
      return
    }

    try {
      assertOAuthProvider(provider)
    } catch {
      sendJson(res, 400, { ok: false, code: 'unsupported_oauth_provider', error: 'Unsupported OAuth provider' })
      return
    }

    const body = await parseBody<{
      provider?: string
      providerUserId?: string
      providerLogin?: string
      email?: string
      displayName?: string
      avatarUrl?: string
    }>(req)
    if (!body?.providerUserId || (body.provider && body.provider !== provider)) {
      sendJson(res, 400, { ok: false, error: 'Invalid OAuth test profile' })
      return
    }

    const profile = {
      provider,
      providerUserId: body.providerUserId,
      emailVerified: true,
      ...(body.providerLogin ? { providerLogin: body.providerLogin } : {}),
      ...(body.email ? { email: body.email } : {}),
      ...(body.displayName ? { displayName: body.displayName } : {}),
      ...(body.avatarUrl ? { avatarUrl: body.avatarUrl } : {}),
    }
    const existing = (await findIdentity(provider, body.providerUserId))
    if (existing) {
      const token = (await createSession(existing.userId))
      if (!token) {
        sendJson(res, 401, authError('not_authenticated', 'Not authenticated'))
        return
      }
      sendJson(res, 200, { ok: true, provider, mode: 'login' }, { 'Set-Cookie': serializeSessionCookie(token, { requestOrigin: req.headers.origin }) })
      return
    }

    const ticket = (await createOnboardingTicket(profile))
    sendJson(res, 200, { ok: true, provider, mode: 'onboarding' }, { 'Set-Cookie': serializeOnboardingCookie(ticket) })
    return
  }

  if (req.url?.split('?')[0] === '/api/test/replays/completed' && req.method === 'POST') {
    if (process.env.NODE_ENV === 'production' || process.env.ENABLE_AUTH_TEST_HELPERS !== '1') {
      sendJson(res, 404, { error: 'Not found' })
      return
    }
    try {
      const params = new URLSearchParams(req.url.split('?')[1])
      const replay = REPLAY_FIXTURES.find(value => value === (params.get('replay') ?? 'ready'))
      if (!replay) throw new Error('Unknown Replay fixture')
      const raw = await readBody(req)
      const body = raw ? JSON.parse(raw) as { state?: unknown } : {}
      const owner = await validateSession(await getAuthToken(req))
      sendJson(res, 201, (await createCompletedReplayFixture(params.get('defaultNames') === '1', replay, body.state, owner?.id)))
    } catch (error) {
      sendJson(res, 503, {
        ok: false,
        error: error instanceof Error ? error.message : 'Unable to create replay fixture',
      })
    }
    return
  }

  if (req.method === 'GET' && req.url?.startsWith('/api/admin/operations/')) {
    if (!await requireAdmin(req, res)) return
    const operation = await invalidations.status(req.url.slice('/api/admin/operations/'.length))
    sendJson(res, operation ? 200 : 404, operation ? { ok: true, operationId: operation.id, pending: operation.pending } : { ok: false, error: 'Operation not found' })
    return
  }

  // Admin kill switch (#641): force a card offline, void its approval and
  // terminate every running game that embeds it. Games end without scores,
  // game_results or a completed replay (their recording rows are removed).
  if (req.method === 'POST' && req.url?.startsWith('/api/admin/cards/') && req.url.endsWith('/takedown')) {
    const adminUser = (await requireAdmin(req, res))
    if (!adminUser) return
    try {
      let cardDbId: string
      try {
        cardDbId = decodeURIComponent(
          req.url.slice('/api/admin/cards/'.length, req.url.length - '/takedown'.length),
        )
      } catch {
        sendJson(res, 400, { ok: false, error: 'Malformed card id' })
        return
      }
      let card: Awaited<ReturnType<typeof adminTakedownCard>> | undefined
      const operation = await invalidations.begin('card', cardDbId, async () => { card = await adminTakedownCard(getDb(), cardDbId) })
      await processInvalidations()
      const status = (await invalidations.status(operation.id))!
      sendJson(res, status.pending ? 202 : 200, { ok: true, card, endedRoomIds: operation.roomIds, operationId: operation.id, pending: status.pending })
    } catch (error) {
      const notFound = error instanceof Error && error.message === 'Card not found'
      sendJson(res, notFound ? 404 : 500, {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      })
    }
    return
  }

  if (req.url?.startsWith('/api/admin/invites')) {
    const url = new URL(req.url, `http://${req.headers.host ?? 'localhost'}`)
    const adminUser = (await requireAdmin(req, res))
    if (!adminUser) return

    if (req.method === 'GET' && url.pathname === '/api/admin/invites') {
      sendJson(res, 200, { ok: true, invites: (await listInvites()) })
      return
    }

    if (req.method === 'POST' && url.pathname === '/api/admin/invites') {
      const body = await parseBody<{
        code?: unknown
        expiresAt?: unknown
        expiresInDays?: unknown
        maxUses?: unknown
      }>(req)
      const now = Date.now()
      const rawCode = body?.code
      if (rawCode !== undefined && typeof rawCode !== 'string') {
        sendJson(res, 400, { ok: false, code: 'invalid_invite_code', error: 'Invalid invite code' })
        return
      }
      const code = rawCode?.trim() || undefined
      if (code && code.length > 128) {
        sendJson(res, 400, { ok: false, code: 'invalid_invite_code', error: 'Invalid invite code' })
        return
      }

      const rawExpiresAt = body?.expiresAt
      const rawExpiresInDays = body?.expiresInDays
      const hasExpiresAt = rawExpiresAt !== undefined
      const hasExpiresInDays = rawExpiresInDays !== undefined
      if (hasExpiresAt && hasExpiresInDays) {
        sendJson(res, 400, { ok: false, code: 'invalid_invite_expiry', error: 'Invalid invite expiration' })
        return
      }

      const expiresInDays = hasExpiresInDays ? rawExpiresInDays : 7
      if (!hasExpiresAt && (
        typeof expiresInDays !== 'number'
        || !Number.isInteger(expiresInDays)
        || expiresInDays < 1
        || expiresInDays > 365
      )) {
        sendJson(res, 400, { ok: false, code: 'invalid_invite_expiry', error: 'Invalid invite expiration' })
        return
      }

      const expiresAt = hasExpiresAt
        ? rawExpiresAt
        : now + (expiresInDays as number) * DAY_MS
      if (typeof expiresAt !== 'number'
        || !Number.isSafeInteger(expiresAt)
        || expiresAt <= now
        || expiresAt > now + MAX_INVITE_AGE_MS
      ) {
        sendJson(res, 400, { ok: false, code: 'invalid_invite_expiry', error: 'Invalid invite expiration' })
        return
      }

      const maxUses = body?.maxUses ?? 1
      if (typeof maxUses !== 'number' || !Number.isSafeInteger(maxUses) || maxUses < 1) {
        sendJson(res, 400, { ok: false, code: 'invalid_invite_max_uses', error: 'Invalid invite maximum uses' })
        return
      }

      try {
        const invite = (await createInvite(adminUser.id, { code, expiresAt, maxUses }))
        sendJson(res, 200, { ok: true, invite })
      } catch (error) {
        if (isUniqueViolation(error, 'account_invites_code_hash_key')) {
          sendJson(res, 400, {
            ok: false,
            code: 'invite_code_taken',
            error: 'Invite code already exists',
          })
          return
        }
        throw error
      }
      return
    }

    const revokeMatch = /^\/api\/admin\/invites\/([^/]+)\/revoke$/.exec(url.pathname)
    if (req.method === 'POST' && revokeMatch) {
      const ok = (await revokeInvite(decodeURIComponent(revokeMatch[1]!)))
      sendJson(res, ok ? 200 : 404, ok ? { ok: true } : { ok: false, error: 'Invite not found' })
      return
    }
  }

  // ── Lobby routes ───────────────────────────────────────
  if (req.method === 'GET' && req.url?.split('?')[0] === '/api/lobby/players') {
    res.setHeader('Cache-Control', 'no-store')
    if (!requestUser) { sendJson(res, 401, { ok: false, code: 'login_required' }); return }
    const query = new URL(req.url, 'http://localhost').searchParams
    const scope = query.get('scope')
    if (scope !== null && scope !== 'beta-access') { sendJson(res, 400, { ok: false, code: 'invalid_player_search_scope' }); return }
    if (scope === 'beta-access' && !isAdmin(requestUser.username)) { sendJson(res, 403, { ok: false, code: 'admin_required' }); return }
    const prefix = query.get('prefix')?.trim() ?? ''
    if (prefix.length < 2 || prefix.length > 128) { sendJson(res, 400, { ok: false, error: 'Enter at least two characters of a player name' }); return }
    if (process.env.DISABLE_RATE_LIMIT !== '1'
      && !(await consumeRateLimit(getDb(), 'player-search', requestUser.id, 120, 60_000)).allowed) {
      sendJson(res, 429, { ok: false, error: 'Too many player searches' })
      return
    }
    sendJson(res, 200, { ok: true, players: await searchPlayersByPrefix(getDb(), prefix, requestUser.id, scope ?? 'invitation') })
    return
  }
  if (req.method === 'GET' && req.url && (req.url === '/api/rooms' || req.url.startsWith('/api/rooms?'))) {
    const url = new URL(req.url, `http://${req.headers.host ?? 'localhost'}`)
    const rawLimit = Number(url.searchParams.get('limit'))
    const limit = Number.isFinite(rawLimit) && rawLimit > 0
      ? Math.min(Math.floor(rawLimit), 200)
      : 50
    res.setHeader('Cache-Control', 'no-store')
    sendJson(res, 200, { ok: true, rooms: await directory.lobby(limit, requestUser?.id) })
    return
  }

  // Dissolve a room (HTTP, for lobby use)
  if (req.method === 'POST' && req.url?.startsWith('/api/rooms/') && req.url.endsWith('/dissolve')) {
    const token = (await getAuthToken(req))
    const user = (await validateSession(token))
    if (!user) { sendJson(res, 401, { ok: false, error: 'Not authenticated' }); return }
    const roomId = req.url.slice('/api/rooms/'.length, req.url.length - '/dissolve'.length)
    if (await forwardRoomRequest(req, res, directory, wssCtx!.authority!.instanceId, roomId)) return
    await wssCtx!.authority?.load(roomId)
    const result = (await wssCtx!.lobby.dissolveRoomById(roomId, user.id))
    sendJson(res, result.ok ? 200 : 400, result)
    return
  }

  // Rooms the current user has participated in (shared PostgreSQL)
  if (req.method === 'GET' && req.url === '/api/lobby/ended-games') {
    const user = await validateSession(await getAuthToken(req))
    if (!user) { sendJson(res, 401, { ok: false, error: 'Not authenticated' }); return }
    const games = await listEndedGames(getDb(), user.id)
    sendJson(res, 200, { ok: true, games })
    return
  }

  if (req.method === 'GET' && req.url === '/api/lobby/my-rooms') {
    res.setHeader('Cache-Control', 'no-store')
    const token = (await getAuthToken(req))
    const user = (await validateSession(token))
    if (!user) { sendJson(res, 401, { ok: false, error: 'Not authenticated' }); return }
    try {
      sendJson(res, 200, { ok: true, rooms: await listMyActiveRooms(getDb(), user.id) })
    } catch {
      sendJson(res, 200, { ok: true, rooms: [] })
    }
    return
  }

  // Private object storage remains behind product routes and shared barriers.
  if (req.method === 'GET' && req.url?.startsWith('/card-art/')) {
    const pathname = new URL(req.url, 'http://localhost').pathname
    if (!/^\/card-art\/[A-Za-z0-9._-]+$/.test(pathname)) { sendJson(res, 404, { error: 'Not found' }); return }
    const object = await getResources().read(pathname.slice(1))
    if (!object) { sendJson(res, 404, { error: 'Not found' }); return }
    const etag = `"${objectHash(object.body)}"`
    res.writeHead(req.headers['if-none-match'] === etag ? 304 : 200, {
      'Content-Type': object.contentType, 'Cache-Control': 'public, max-age=0, must-revalidate',
      'X-Content-Type-Options': 'nosniff', ETag: etag, ...serverCorsHeaders(),
    })
    res.end(req.headers['if-none-match'] === etag ? undefined : object.body)
    return
  }

  if (req.method === 'POST' && req.url === '/api/workshop/art') {
    const user = await validateSession(await getAuthToken(req))
    if (!user) { sendJson(res, 401, { ok: false, error: 'Not authenticated' }); return }
    const chunks: Buffer[] = []
    let bytes = 0
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      bytes += chunk.length
      if (bytes > 7 * 1024 * 1024) { req.resume(); sendJson(res, 413, { ok: false, error: 'Image too large (max 5MB)' }); return }
      chunks.push(Buffer.from(chunk))
    }
    let dataUrl = ''
    try { dataUrl = JSON.parse(Buffer.concat(chunks).toString('utf8')).dataUrl ?? '' } catch { /* invalid input */ }
    const match = typeof dataUrl === 'string' && /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl)
    if (!match) { sendJson(res, 400, { ok: false, error: 'Invalid data URL' }); return }
    const [, mime, b64] = match
    const body = Buffer.from(b64!, 'base64')
    if (body.length > 5 * 1024 * 1024) { sendJson(res, 413, { ok: false, error: 'Image too large (max 5MB)' }); return }
    const actual = body.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? 'image/png'
      : body[0] === 0xff && body[1] === 0xd8 ? 'image/jpeg'
        : body.subarray(0, 4).toString() === 'RIFF' && body.subarray(8, 12).toString() === 'WEBP' ? 'image/webp' : null
    if (actual !== mime) { sendJson(res, 400, { ok: false, error: 'Image content does not match its type' }); return }
    const ext = mime === 'image/jpeg' ? 'jpg' : mime === 'image/webp' ? 'webp' : 'png'
    const key = `card-art/${randomUUID()}.${ext}`
    await getResources().stage(key, body, mime!)
    sendJson(res, 200, { ok: true, url: `/${key}` })
    return
  }

  // ── Workshop routes ────────────────────────────────────
  if (
    req.url === '/api/github/webhook'
    || req.url?.startsWith('/api/workshop/')
    || req.url?.startsWith('/api/admin/')
  ) {
    const handled = await handleWorkshopRoute(req, res)
    if (handled) return
  }

  // ── Game routes (existing) ─────────────────────────────
  if (req.url?.startsWith('/api/game/')) {
    const handled = await handleGameRoute(req, res)
    if (handled) return
  }

  if (await handleBugReportRoute(
    req,
    res,
    bugReportRuntime,
    requestUser,
    requestUser ? isAdmin(requestUser.username) : false,
    { db: getDb() },
  )) return

  sendJson(res, 404, { error: 'Not found' })
}

const prereleaseSessions = getPrereleaseSessions()
const shutdown = installShutdownHandlers({
  role: 'app',
  run: async context => {
    let closed: Promise<void> | undefined
    await context.step('stop-admission', () => {
      closed = http.stop()
      void tasks.run(() => prereleaseSessions?.close())
      clearInterval(sessionCleanupTimer)
      if (prereleaseArchiveCleanupTimer) clearInterval(prereleaseArchiveCleanupTimer)
      clearInterval(invalidationTimer)
      clearInterval(bugReportDeliveryTimer)
      if (pushTimer) clearInterval(pushTimer)
      clearInterval(replayPackageTimer)
      replayPackages.stop()
      clearInterval(submissionRecoveryTimer)
      wssCtx?.stopAdmission()
      if (process.connected) process.send?.(WORKER_SHUTDOWN_MESSAGE, () => {})
    })
    const ws = await context.step('websocket-startup', () => websocketStartup)
    ws.stopAdmission()
    if (context.signal.aborted) ws.abort()
    await context.step('http-and-background-work', () => tasks.drain())
    await ws.shutdown(context)
    await context.step('http-close', () => closed)
    await context.step('sandbox-dispose', shutdownSandboxSessions)
    await context.step('storage-close', closeResources)
    await context.step('observation-db', () => observationDb.close())
    await context.step('app-db', () => getDb().close())
  },
  force: () => {
    http.abort()
    wssCtx?.abort()
    externalWork.abort()
    abortResources()
    observationDb.abort()
    getDb().abort()
  },
})
const websocketStartup = createWsServer(server, {
  persistence,
  gameContextStore,
  gamePreferences: gamePreferencesStore,
  directory,
  internalUrl: process.env.INSTANCE_INTERNAL_URL,
  onLeaseLost: () => shutdown.start('lease-lost'),
})
wssCtx = await websocketStartup
if (!shutdown.started) {
  configureSandboxAuthority(new SandboxAuthority(directory, wssCtx.authority!.instanceId))
  await tasks.run(processInvalidations)
}
if (!shutdown.started) {
  prereleaseSessions?.setAccountErasure(async userId => {
    if (!(await getDb().prepare('SELECT id FROM users WHERE id=?').get(userId))) return
    const operation = await invalidations.begin('user', userId, () => requestAccountDeletion(userId))
    await processInvalidations()
    if ((await invalidations.status(operation.id))?.pending) throw new Error('Prerelease identity cleanup is pending')
    await deleteAccount(userId)
  })
  prereleaseSessions?.start()
  const port = Number(process.env.BACKEND_PORT) || 5175
  const host = process.env.BACKEND_HOST || undefined
  server.listen(port, host, () => {
    const addr = host ? `http://${host}:${port}` : `http://localhost:${port}`
    console.log(`Server listening on ${addr}`)
    console.log(`WebSocket available at ws://${host || 'localhost'}:${port}/ws`)
  })
}
