import { supportsReplayBridge } from '../../shared/contract/replay-viewer-build'
import { publishTeamWaitingRoom } from '../game/team-room'
import { closePrereleaseSocket, isPrerelease, prereleaseRequestAdmission, trackPrereleaseSocket } from '../prerelease-access'
import { drainRoomSpectators, removeRoomSpectator } from '../game/room-spectators'
import { operationsMetrics, safe } from '../observability/metrics'
import { selectDevelopmentRoom } from '../game/development-room-slots'
import type { InvalidationOperation } from '../invalidation'
import { randomUUID } from 'node:crypto'
import { RoomAuthority } from '../game/room-authority'
import { RoomDirectory, RoomOwnershipError, RoomCapacityError } from '../game/room-directory'
import { CommandStore } from '../game/command-store'
import { getDb } from '../db'
import { enqueueRoomTask, drainRoomWork } from '../game/room-queue.ts'
import type { IncomingMessage, Server as HttpServer } from 'node:http'
import { WebSocketServer, type WebSocket } from 'ws'
import { GameSession } from '../game/authoritative-session.ts'
import { RoomRegistry } from '../game/room-registry.ts'
import {
  FIXED_DEV_ROOMS,
  PLAYING_EMPTY_ROOM_TTL_MS,
  WAITING_EMPTY_ROOM_TTL_MS,
  buildFixedDevRoomInitialStateOptions,
  isDevRoom,
  parseFixedDevRoomStartupOptions,
  removePlayerFromRoom,
  roomConnectedPlayerCount,
  roomConnections,
  snapshotToRoom,
  type Room,
} from '../game/room.ts'
import { createLobby, type Lobby } from '../game/lobby.ts'
import type { RoomPersistence } from '../game/persistence/room-persistence.ts'
import { createRoomPersistenceCheckpoint, type RoomPersistenceCheckpoint } from '../game/room-persistence-checkpoint.ts'
import { Broadcaster } from './broadcaster.ts'
import { createConnectionCtx } from './connection-ctx.ts'
import { controlledSeatIndexes } from '../game/room-viewer'
import { dispatch, finishConnection } from './room-router.ts'
import type { ClientCommand } from '../../shared/contract/protocol/ws.ts'
import { websocketAdmission, websocketSessionToken } from '../request-auth'
import { BROWSER_WS_PROTOCOL } from '../../shared/contract/browser-auth'
import { validateSession } from '../auth.ts'
import { REPLAY_SCHEMA_VERSION, RoomCommitter } from '../game/room-committer.ts'
import { PostgresRoomPersistence } from '../game/persistence/postgres-adapter.ts'
import type { GamePreferencesStore } from '../game/game-preferences-store'
import type { GameContextStore } from '../game/game-context-store.ts'
import { getResources } from '../storage/runtime'
import { ReplayResources } from '../storage/replay-resources'
import { allowAnonymousAccess } from '../anonymous-access.ts'
import { ShutdownTasks, type ShutdownContext } from '../shutdown'

const WS_AUTH_TIMEOUT_MS = 5000
const ROOM_CLEANUP_INTERVAL_MS = 5 * 60 * 1000

const allowAnonymousWs = (): boolean => allowAnonymousAccess()

// ── Startup helpers ──────────────────────────────────────────────────────────

const ensureFixedDevRooms = async (
  registry: RoomRegistry,
  persistence: RoomPersistence,
  checkpoint: RoomPersistenceCheckpoint,
  gameContextStore: GameContextStore | undefined,
  committer: RoomCommitter,
  authority?: RoomAuthority,
): Promise<Awaited<void>> => {
  if (process.env.NODE_ENV === 'production' || isPrerelease()) return
  const startupOptions = parseFixedDevRoomStartupOptions()
  for (const { id: rootId, playerCount } of FIXED_DEV_ROOMS) {
    let owner
    let id: string
    try {
      if (authority) {
        const assignment = await authority.directory.claimDevelopment(rootId, authority.instanceId)
        id = assignment.roomId; owner = assignment.owner
      } else {
        id = await getDb().transaction(async () => {
          await getDb().exec('SELECT pg_advisory_xact_lock(973)')
          return selectDevelopmentRoom(getDb(), rootId)
        })()
      }
    } catch (error) {
      if (error instanceof RoomOwnershipError || error instanceof RoomCapacityError) continue
      throw error
    }
    if (registry.has(id)) continue
    const snap = (await persistence.load(id))
    if (!snap && await gameContextStore?.lifecycle(id) === 'active') throw new Error(`Recorded development Room metadata is missing: ${id}`)
    if (snap) {
      const room = snapshotToRoom(snap)
      room.owner = owner
      room.startedAt ??= Date.now()
      room.draftParents = startupOptions.draftParents ?? room.draftParents
      registry.set(room)
      await committer.prepareRoom(room, { missingPrefix: true })
      if (authority) await authority.directory.db.transaction(() => authority.directory.markActive(room.id, owner!))()
    } else {
      const session = new GameSession(
        undefined,
        undefined,
        buildFixedDevRoomInitialStateOptions(playerCount, startupOptions),
      )
      const room: Room = {
        id,
        owner,
        session,
        players: [],
        seatOwners: [],
        maxPlayers: playerCount,
        version: 0,
        status: 'playing',
        startedAt: Date.now(),
        enableParentCards: session.state.enableParentCards,
        draftParents: startupOptions.draftParents,
        draftMode: startupOptions.draftMode,
        draftPoolSize: startupOptions.draftPoolSize,
        enableThroughTheSeasons: session.state.enableThroughTheSeasons,
        enableFarmersOfTheMoor: session.state.enableFarmersOfTheMoor === true,
        enableMoorBalanceRules: session.state.enableMoorBalanceRules === true,
        allowIncompleteFarmersOfTheMoorMinorDeal: startupOptions.allowIncompleteFarmersOfTheMoorMinorDeal === true,
        enableSnakeOpening: session.state.enableSnakeOpening === true,
      }
      await committer.lockNewRoom(room)
      registry.set(room)
      await checkpoint.recordCreated(room)
      const prepared = await committer.prepareRoom(room, { missingPrefix: false })
      if (prepared.kind === 'blocked') throw new Error(`Cannot initialize ${room.id}: ${prepared.error}`)
    }
  }
}

const restoreRooms = async (
  registry: RoomRegistry,
  persistence: RoomPersistence,
  checkpoint: RoomPersistenceCheckpoint,
  committer: RoomCommitter | undefined,
  gameContextStore: GameContextStore | undefined,
  now: number,
): Promise<Awaited<void>> => {
  const fixedIds = FIXED_DEV_ROOMS.map((r) => r.id)
  const snapshots = (await persistence.listRestorable({
    now,
    waitingTtlMs: WAITING_EMPTY_ROOM_TTL_MS,
    playingTtlMs: PLAYING_EMPTY_ROOM_TTL_MS,
    excludeIds: fixedIds,
  }))
  ;(await committer?.cleanupReplayAssets())
  for (const snap of snapshots) {
    if (registry.has(snap.id)) continue
    // Games carry no Workshop cards (ADR 0052); an older row's empty card fields still load.
    const room = snapshotToRoom(snap, snap.meta.customCards ?? [])
    let metaChanged = snap.meta.customCards === undefined
    if (room.status === 'waiting' && room.replayRecording !== true) {
      await committer?.lockNewRoom(room)
      metaChanged = true
    }
    registry.set(room)
    if (metaChanged) (await checkpoint.recordMeta(room))
    const prepared = (await committer?.prepareRoom(room, {
      missingPrefix: room.status === 'playing',
    }))
    if (prepared?.kind === 'blocked') {
      console.warn(JSON.stringify({
        event: 'restored_room_replay_blocked',
        roomId: room.id,
        error: prepared.error,
      }))
    }
    await gameContextStore?.ensureActiveExpiry(room.id, room.status === 'playing' ? 'playing' : 'waiting', now)
    registry.touchActivity(snap.id, now)
    console.log(`[ws-server] restored room ${snap.id}`)
  }
}

const startRoomCleanup = (
  registry: RoomRegistry,
  checkpoint: RoomPersistenceCheckpoint,
  committer: RoomCommitter | undefined,
  tasks: ShutdownTasks,
  intervalMs: number = ROOM_CLEANUP_INTERVAL_MS,
  authority?: RoomAuthority,
  gameContextStore?: GameContextStore,
): NodeJS.Timeout => {
  return setInterval(() => {
    void tasks.run(async () => {
      const now = Date.now()
      await authority?.cleanupRetainedRooms()
      for (const room of registry.iter()) {
        if (authority) { await authority.cleanupIdle(room, now); continue }
        if (isDevRoom(room.id) || committer?.isRetrying(room.id)) continue
        await enqueueRoomTask(room, async () => {
          if (!registry.has(room.id) || committer?.isRetrying(room.id)) return
          if (roomConnectedPlayerCount(room) > 0) {
            registry.touchActivity(room.id, now)
            return
          }
          const retention = await gameContextStore?.readActiveRetention(room.id)
          if (!retention || retention.kind !== 'active' || retention.expiresAt === null || retention.expiresAt > now) return
          await checkpoint.discardRoom(room.id, { owner: room.owner, expectedVersion: room.version })
          await committer?.retireRoom(room.id)
          registry.delete(room.id)
          registry.clearActivity(room.id)
          console.log(`[ws-server] cleaned up empty room ${room.id}`)
        })
      }
    }).catch(error => console.error('[ws-server] room cleanup failed', error))
  }, intervalMs)
}

// ── Per-connection handler ───────────────────────────────────────────────────

type ConnectionDeps = {
  authority?: RoomAuthority
  registry: RoomRegistry
  persistence: RoomPersistence
  checkpoint: RoomPersistenceCheckpoint
  broadcaster: Broadcaster
  lobby: Lobby
  committer?: RoomCommitter
  gameContextStore?: GameContextStore
  gamePreferences?: GamePreferencesStore
  commands: CommandStore
  activeUserSockets: Map<string, Set<WebSocket>>
  allowAnonymous: boolean
  tasks: ShutdownTasks
  accepting: () => boolean
}

const handleConnection = async (ws: WebSocket, req: IncomingMessage, deps: ConnectionDeps): Promise<Awaited<void>> => {
  if (!websocketAdmission(req).ok) {
    ws.close(1008, 'invalid origin')
    return
  }

  const buffered: Buffer[] = []
  const bufferMessage = (raw: Buffer): void => {
    if (!deps.accepting()) return
    if (buffered.length < 32) buffered.push(raw)
    else ws.close(1008, 'too many pending messages')
  }
  ws.on('message', bufferMessage)
  const preAdmission = await prereleaseRequestAdmission(req, true)
  if (!preAdmission.ok) { ws.off('message', bufferMessage); ws.close(1008, preAdmission.code); return }
  const token = websocketSessionToken(req)
  const user = (await validateSession(token))
  if (ws.readyState !== ws.OPEN) { ws.off('message', bufferMessage); return }
  const ctx = createConnectionCtx(ws, deps, deps.allowAnonymous || !!user, user?.id)
  ctx.sessionToken = user ? token : undefined
  trackPrereleaseSocket(ws, req)
  deps.broadcaster.authenticate(ws, ctx.sessionToken)
  let trackedUserId = user?.id

  const untrack = (userId: string): void => {
    const sockets = deps.activeUserSockets.get(userId)
    if (!sockets) return
    sockets.delete(ws)
    if (sockets.size === 0) deps.activeUserSockets.delete(userId)
  }

  if (trackedUserId) {
    const sockets = deps.activeUserSockets.get(trackedUserId) ?? new Set<WebSocket>()
    sockets.add(ws)
    deps.activeUserSockets.set(trackedUserId, sockets)
  }

  let authTimer: ReturnType<typeof setTimeout> | undefined
  if (!ctx.authenticated) {
    authTimer = setTimeout(() => {
      if (!ctx.authenticated) {
        deps.broadcaster.sendTo(ws, { type: 'error', error: 'authentication timeout' })
        ws.close()
      }
    }, WS_AUTH_TIMEOUT_MS)
  }

  const onMessage = async (raw: Buffer): Promise<void> => {
    safe(() => operationsMetrics.incomingBytes.inc(raw.byteLength))
    let msg: ClientCommand
    try { msg = JSON.parse(raw.toString()) as ClientCommand } catch { safe(() => operationsMetrics.socketErrors.inc({ kind: 'parse' })); return }
    if (!ctx.authenticated && msg.type !== 'auth') {
      deps.broadcaster.sendTo(ws, {
        type: 'error',
        error: 'not authenticated',
        requestId: (msg as { requestId?: string }).requestId,
      })
      return
    }
    try {
      await dispatch(ctx, msg)
    } catch (error) {
      if (error instanceof RoomOwnershipError) { ws.close(1012, 'room owner changed'); return }
      deps.broadcaster.sendTo(ws, {
        type: 'error', error: error instanceof Error ? error.message : String(error),
        ...(error instanceof RoomCapacityError ? { code: error.code } : {}),
        requestId: msg.requestId,
      })
      if (error instanceof RoomCapacityError) ws.close(1013, 'room admission unavailable')
      return
    }
    if (ctx.currentUserId && ctx.currentUserId !== trackedUserId) {
      if (trackedUserId) untrack(trackedUserId)
      trackedUserId = ctx.currentUserId
      const sockets = deps.activeUserSockets.get(trackedUserId) ?? new Set<WebSocket>()
      sockets.add(ws)
      deps.activeUserSockets.set(trackedUserId, sockets)
    }
    if (ctx.authenticated && authTimer) {
      clearTimeout(authTimer)
      authTimer = undefined
    }
  }
  const acceptMessage = (raw: Buffer): void => {
    if (deps.accepting()) void deps.tasks.run(() => onMessage(raw))
  }
  ws.off('message', bufferMessage)
  ws.on('message', acceptMessage)
  // These frames arrived before authentication completed, while admission was open.
  for (const raw of buffered) void deps.tasks.run(() => onMessage(raw))

  ws.on('close', () => {
    const disconnectedAt = Date.now()
    const disconnectedRoom = ctx.currentRoom
    if (disconnectedRoom && roomConnections(disconnectedRoom).includes(ws) && deps.authority && deps.registry.has(disconnectedRoom.id)) {
      if (roomConnectedPlayerCount(disconnectedRoom) === 0) deps.registry.touchActivity(disconnectedRoom.id, disconnectedAt)
      const authority = deps.authority
      void deps.tasks.run(() => authority.updatePresence(disconnectedRoom))
        .catch(error => console.error('[ws-server] presence update failed', error))
    }
    void deps.tasks.run(() => finishConnection(ctx, async () => {
    clearTimeout(authTimer)
    if (trackedUserId) untrack(trackedUserId)
    if (ctx.currentRoom && deps.registry.has(ctx.currentRoom.id)) {
      if (removeRoomSpectator(ctx.currentRoom, ws)) return
      const disconnectedSeats = controlledSeatIndexes(ctx.currentRoom, ws)
      const removal = removePlayerFromRoom(ctx.currentRoom, ws)
      if (removal !== 'not-present' && ctx.currentRoom.status === 'waiting' && ctx.currentRoom.session.state.team) {
        await publishTeamWaitingRoom({ room: ctx.currentRoom, broadcaster: deps.broadcaster })
      }
      if (removal === 'remaining') {
        for (const playerIndex of disconnectedSeats) await deps.broadcaster.broadcastEvent(ctx.currentRoom, {
          type: 'playerDisconnected', playerIndex,
        })
      } else if (removal === 'empty') {
        deps.broadcaster.endSpectating(ctx.currentRoom, 'offline')
        const now = Math.max(disconnectedAt, deps.registry.lastActivityOf(ctx.currentRoom.id) ?? disconnectedAt)
        deps.registry.touchActivity(ctx.currentRoom.id, now)
        if (deps.authority) await deps.authority.retainOffline(ctx.currentRoom, now)
        else await deps.gameContextStore?.ensureActiveExpiry(ctx.currentRoom.id, ctx.currentRoom.status === 'playing' ? 'playing' : 'waiting', now)
      }
    }
    })).catch(error => console.error('[ws-server] disconnect failed', error))
  })
}

// ── Public entry ─────────────────────────────────────────────────────────────

export type CreateWsServerResult = {
  observation: () => { users: string[]; values: Record<string, number> }
  wss: WebSocketServer
  registry: RoomRegistry
  broadcaster: Broadcaster
  lobby: Lobby
  checkpoint: RoomPersistenceCheckpoint
  committer?: RoomCommitter
  cleanupTimer: NodeJS.Timeout
  authority?: RoomAuthority
  applyInvalidation: (operation: InvalidationOperation) => Promise<void>
  closeUserConnections: (userId: string) => void
  stopAdmission: () => void
  abort: () => void
  shutdown: (context?: ShutdownContext) => Promise<void>
}

export async function createWsServer(
  server: HttpServer,
  deps: {
    persistence: RoomPersistence
    replay?: {
      viewerBuildId: string
      gameBuildId: string
    }
    gameContextStore?: GameContextStore
    gamePreferences?: GamePreferencesStore
    resources?: ReplayResources
    directory?: RoomDirectory
    instanceId?: string
    internalUrl?: string
    onLeaseLost?: () => void
  },
): Promise<Awaited<CreateWsServerResult>> {
  const registry = new RoomRegistry()
  const checkpoint = createRoomPersistenceCheckpoint({
    persistence: deps.persistence,
  })
  const replay = deps.replay ?? {
    viewerBuildId: process.env.REPLAY_VIEWER_BUILD_ID ?? '',
    gameBuildId: process.env.GAME_BUILD_ID ?? '',
  }
  if (!(deps.persistence instanceof PostgresRoomPersistence)) throw new Error('Rooms require PostgreSQL persistence')
  // Legacy cleanup belongs to the stopped-app importer, never a live node.
  const resources = deps.resources ?? new ReplayResources(getResources())
  const committer = new RoomCommitter({
        persistence: deps.persistence,
        viewerBuildId: replay.viewerBuildId,
        gameBuildId: replay.gameBuildId,
        viewerPackageVersion: async (buildId) => (await resources.viewer(buildId))?.replayPackageVersion,
        viewerBuildExists: async (buildId) => {
          const viewer = await resources.viewer(buildId)
          return !!viewer && (!isPrerelease() || supportsReplayBridge(viewer, REPLAY_SCHEMA_VERSION, viewer.replayPackageVersion))
        },
        resources,
      })
  const instanceId = deps.instanceId ?? randomUUID()
  const authority = deps.directory ? new RoomAuthority(deps.directory, instanceId, registry, deps.persistence, checkpoint, committer, deps.gameContextStore) : undefined
  const broadcaster = new Broadcaster(deps.directory)
  const tasks = new ShutdownTasks()
  let accepting = true
  let heartbeatTimer: NodeJS.Timeout | undefined
  let heartbeat: Promise<void> | undefined
  if (authority) {
    let leaseUntil = await authority.directory.register(instanceId, deps.internalUrl ?? `http://127.0.0.1:${process.env.BACKEND_PORT ?? 5175}`, replay.gameBuildId)
    heartbeatTimer = setInterval(() => {
      if (heartbeat) return
      heartbeat = authority.directory.heartbeat(instanceId, leaseUntil).then(async result => {
        leaseUntil = result.leaseUntil
        for (const id of result.lostRooms) {
          if (!accepting) break
          const room = registry.get(id)
          if (!room) continue
          await enqueueRoomTask(room, async () => {
            for (const ws of roomConnections(room)) ws.close(1012, 'room owner changed')
            for (const viewer of drainRoomSpectators(room)) viewer.close(1012, 'room owner changed')
            await committer.retireRoom(id)
            registry.delete(id)
            room.session.dispose()
          })
        }
      }).catch(error => {
        console.error('[ws-server] instance lease unavailable', error)
        if (error instanceof RoomOwnershipError) {
          clearInterval(heartbeatTimer)
          deps.onLeaseLost?.()
        }
      }).finally(() => { heartbeat = undefined })
    }, 5_000)
    heartbeatTimer.unref()
  }
  const activeUserSockets = new Map<string, Set<WebSocket>>()
  const lobby = createLobby({
    registry,
    checkpoint,
    broadcaster,
    onRoomRetired: async (roomId) => (await committer?.retireRoom(roomId)),
  })

  ;(await ensureFixedDevRooms(registry, deps.persistence, checkpoint, deps.gameContextStore, committer, authority))
  if (authority) {
    await authority.cleanupRetainedRooms()
    await authority.directory.activate(instanceId)
  } else {
    await restoreRooms(registry, deps.persistence, checkpoint, committer, deps.gameContextStore, Date.now())
  }
  const cleanupTimer = startRoomCleanup(registry, checkpoint, committer, tasks, ROOM_CLEANUP_INTERVAL_MS, authority, deps.gameContextStore)

  const allowAnonymous = allowAnonymousWs()
  const wss = new WebSocketServer({
    server, path: '/ws',
    verifyClient: ({ req }: { req: IncomingMessage }, done) => {
      if (!accepting) { done(false, 503, 'Application is shutting down'); return }
      const admission = websocketAdmission(req)
      if (!admission.ok) { done(false, admission.status, admission.code); return }
      void prereleaseRequestAdmission(req, true).then(result => {
        if (result.ok) done(true)
        else done(false, result.status, result.code)
      }, () => done(false, 503, 'prerelease_access_paused'))
    },
    handleProtocols: protocols => protocols.has(BROWSER_WS_PROTOCOL) ? BROWSER_WS_PROTOCOL : false,
  })
  wss.on('connection', (ws, req) => {
    void tasks.run(() => handleConnection(ws, req, {
      registry,
      authority,
      persistence: deps.persistence,
      checkpoint,
      committer,
      gameContextStore: deps.gameContextStore,
      gamePreferences: deps.gamePreferences,
      broadcaster,
      lobby,
      commands: new CommandStore(getDb()),
      activeUserSockets,
      allowAnonymous,
      tasks,
      accepting: () => accepting,
    })).catch(error => {
      console.error('[ws-server] connection initialization failed', error)
      ws.close(1013, 'authentication unavailable')
    })
  })

  const closeUserConnections = (userId: string): void => {
    const sockets = activeUserSockets.get(userId)
    if (!sockets) return
    for (const ws of [...sockets]) {
      if (isPrerelease()) closePrereleaseSocket(ws); else ws.close(1008, 'session revoked')
    }
    activeUserSockets.delete(userId)
  }

  const applyInvalidation = async (operation: InvalidationOperation): Promise<void> => {
    if (operation.kind === 'user') closeUserConnections(operation.subjectId)
    for (const room of [...registry.iter()]) {
      if (!operation.roomIds.includes(room.id)) continue
      // Release paused-command waiters before entering their queue, then
      // acknowledge only after all work has drained.
      await committer.retireRoom(room.id)
      await enqueueRoomTask(room, async () => {
        try {
          await broadcaster.broadcastEvent(room, { type: 'roomDissolved', roomId: room.id, ...(operation.kind === 'card' ? { reason: 'card_takedown' as const } : {}) })
        } catch (error) { if (!(error instanceof RoomOwnershipError)) throw error }
        registry.delete(room.id)
        registry.clearActivity(room.id)
        for (const ws of roomConnections(room)) { if (isPrerelease()) closePrereleaseSocket(ws); else ws.close(1008, 'session invalidated') }
        room.players = []
        room.session.dispose()
      })
    }
  }

  const stopAdmission = () => {
    accepting = false
    clearInterval(cleanupTimer)
  }
  const abort = () => {
    clearInterval(heartbeatTimer)
    committer.stopRetries()
    for (const client of wss.clients) client.terminate()
  }
  const shutdown = async (context?: ShutdownContext): Promise<void> => {
    const step = context?.step ?? (async <T>(_name: string, work: () => T | Promise<T>) => work())
    stopAdmission()
    if (!context) committer.stopRetries()
    await step('room-work', async () => {
      await tasks.drain()
      await drainRoomWork()
      committer.stopRetries()
      await committer.drainRetries()
    })
    await step('websocket-close', async () => {
      for (const client of wss.clients) client.close(1001, 'server shutdown')
      await new Promise<void>(resolve => wss.close(() => resolve()))
    })
    await step('room-disconnects', async () => {
      await tasks.drain()
      await drainRoomWork()
    })
    clearInterval(heartbeatTimer)
    if (context?.signal.aborted) return
    await step('lease-release', async () => {
      await heartbeat
      if (!context?.signal.aborted && authority) await authority.directory.stop(instanceId)
    })
    await step('room-dispose', () => {
      committer.shutdown()
      checkpoint.shutdown()
      for (const room of registry.iter()) {
        room.session.dispose()
        registry.delete(room.id)
      }
    })
  }

  return {
    wss,
    observation: () => {
      const users = [...activeUserSockets].filter(([, sockets]) => [...sockets].some(socket => socket.readyState === socket.OPEN)).map(([user]) => user)
      return { users, values: { connections: wss.clients.size, online_users_local: users.length, ws_buffered_bytes: [...wss.clients].reduce((sum, socket) => sum + socket.bufferedAmount, 0), ...committer?.observation() } }
    },
    authority,
    registry,
    broadcaster,
    lobby,
    checkpoint,
    committer,
    cleanupTimer,
    closeUserConnections,
    applyInvalidation,
    stopAdmission,
    abort,
    shutdown,
  }
}
