import { firstDraftPick } from '../../../shared/draft/__tests__/draft-fixtures'
import { processSubmit } from '../../../shared/draft/draft-manager'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { serializeState } from '../../../shared/session/serialization'
import { createInitialState } from '../../../shared/session/state-bootstrap'
import { EngineStack } from '../../../shared/engine'
import type { ClientCommand, ServerEvent } from '../../../shared/contract/protocol/ws'
import type { SoloCreationConfiguration, SoloCreationIssue } from '../../../shared/contract/game-creation'

type SentCommand = Record<string, unknown> & { type: string; requestId: string; commandContext: NonNullable<ClientCommand['commandContext']> }
const scope = { scopeId: '01800000-0000-4000-8000-000000000001', expiresAt: Date.now() + 86400000 }
class Socket {
  static OPEN = 1
  static all: Socket[] = []
  readyState = 1
  onopen: (() => void) | null = null
  onmessage: ((event: { data: string }) => void) | null = null
  onclose: ((event: { code: number; reason: string }) => void) | null = null
  onerror: (() => void) | null = null
  sent: SentCommand[] = []
  constructor(readonly url: string) { Socket.all.push(this); queueMicrotask(() => this.onopen?.()) }
  send(raw: string) {
    const msg = JSON.parse(raw)
    this.sent.push(msg)
    if (msg.type === 'getCommandScope') queueMicrotask(() => this.emit({ type: 'commandScope', scope }))
  }
  emit(message: ServerEvent) { this.onmessage?.({ data: JSON.stringify(message) }) }
  close(code = 1000, reason = '') { this.readyState = 3; this.onclose?.({ code, reason }) }
}
const snapshot = (version = 1, roomId = 'room-1'): ServerEvent => ({
  type: 'stateUpdate', roomId, version, sync: 'snapshot', cause: 'reconnect', emittedAt: Date.now(),
  payload: { state: serializeState(createInitialState(42), { engineStack: new EngineStack() }), interaction: { stateId: 'idle', allowedCommands: ['takeAction'], anytimeActions: [] }, scores: null, historyLength: version, hasActionStartSnapshot: false, ok: true },
})
const joined = (roomId = 'room-1'): ServerEvent => ({ type: 'roomJoined', roomId, playerIndex: 1, status: 'playing', players: [], maxPlayers: 2, playerColors: ['red', 'blue'] })
const tick = async () => { await vi.waitFor(() => expect(Socket.all).toHaveLength(2)) }

describe('Room reconnect and durable commands', () => {
  beforeEach(() => {
    Socket.all = []
    const storage = new Map<string, string>()
    vi.stubGlobal('sessionStorage', { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value), removeItem: (key: string) => storage.delete(key) })
    vi.stubGlobal('window', { location: { hostname: 'localhost' } })
    vi.stubGlobal('WebSocket', Socket)
  })
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules() })

  it('restores only consecutive same-view history on this socket before resolving commands and notifying listeners', async () => {
    const { WsGameTransport } = await import('../gameTransport')
    const transport = new WsGameTransport('ws://test', 'room-1', 0, { route: false, reconnectDelayMs: 0 })
    const updates: ServerEvent[] = []
    transport.onEvent(event => updates.push(event))
    const received = vi.fn()
    transport.onSnapshot(received)
    const first = snapshot(1)
    if (first.type !== 'stateUpdate') throw new Error('expected snapshot')
    first.payload.historyWindow = { branchId: 'branch.p1', projectionHeads: [null, null, null], operationGroupIds: [],
      nextCursor: null, logRecords: [], eventRecords: [], archiveRecords: [] }
    const reference = (baseVersion: number, requestId?: string) => JSON.stringify({
      ...first, requestId, cause: 'action', version: baseVersion + 1, sync: 'history-reference', baseVersion,
      branchId: 'branch.p1', payload: { ...first.payload, historyWindow: undefined,
        state: { ...first.payload.state, round: 3, log: undefined, events: undefined, publicEventArchive: undefined } },
    })
    try {
      await transport.connect()
      const socket = Socket.all[0]!
      socket.emit(first)
      const action = transport.takeAction(0, 'day-laborer')
      const requestId = socket.sent.at(-1)!.requestId
      socket.onmessage!({ data: reference(1, requestId) })
      await expect(action).resolves.toMatchObject({ state: { round: 3, log: first.payload.state.log }, historyWindow: first.payload.historyWindow })
      socket.onmessage!({ data: reference(2) })
      expect(received).toHaveBeenCalledTimes(3)
      expect(updates.at(-1)).toMatchObject({ type: 'stateUpdate', sync: 'snapshot', version: 3,
        payload: { historyWindow: first.payload.historyWindow, state: { events: first.payload.state.events, publicEventArchive: first.payload.state.publicEventArchive } } })
      socket.onmessage!({ data: reference(5) })
      expect(socket.readyState).toBe(3)
      expect(received).toHaveBeenCalledTimes(3)
      await tick()
      const next = Socket.all[1]!
      next.onmessage!({ data: reference(3) })
      expect(next.readyState).toBe(3)
      expect(received).toHaveBeenCalledTimes(3)
    } finally { transport.destroy() }
  })

  it('acknowledges a Team member without a player seat and resumes its waiting room before any game command', async () => {
    const { WsGameTransport } = await import('../gameTransport')
    const transport = new WsGameTransport('ws://test', undefined, undefined, { route: false })
    const waiting: Extract<ServerEvent, { type: 'teamRoomWaiting' }> = { type: 'teamRoomWaiting', roomId: 'team-room',
      maxPlayers: 4, teamConfig: { mode: 'multihand', seatsPerTeam: 2, seating: 'separated', scoring: 'sum' },
      selfMemberId: 'member-a', isHost: true, canStart: false,
      members: [{ memberId: 'member-a', name: 'Alice', teamIndex: 0, seatCount: 2, isHost: true, connected: true }] }
    try {
      await transport.connect()
      const socket = Socket.all[0]!
      const creating = transport.createRoom({ maxPlayers: 4, teamConfig: waiting.teamConfig })
      const command = socket.sent.at(-1)!
      socket.emit(waiting)
      socket.emit({ type: 'commandReceipt', status: 'completed', receipt: { scopeId: command.commandContext.scopeId,
        commandId: command.commandContext.commandId, outcome: { ok: true, roomId: waiting.roomId, roomVersion: 0 } } })
      await creating
      expect(transport.viewer).toEqual({ kind: 'team-member', memberId: 'member-a' })
      expect(transport.playerIndex).toBeNull()
      await expect(transport.takeAction(0, 'day-laborer')).rejects.toThrow('Game has not started')
      expect(socket.sent.some(message => message.type === 'action')).toBe(false)
      socket.close(1006)
      await tick()
      const resumed = Socket.all[1]!
      await vi.waitFor(() => expect(resumed.sent.some(message => message.type === 'joinRoom' && message.intent === 'resume')).toBe(true))
      resumed.emit(waiting)
      await vi.waitFor(() => expect(transport.connected).toBe(true))
      expect(transport.viewer).toEqual({ kind: 'team-member', memberId: 'member-a' })
      transport.sendRoomCommand('startTeamGame')
      expect(resumed.sent.at(-1)).toMatchObject({ type: 'startTeamGame', commandContext: { roomId: 'team-room', expectedVersion: 0 } })
    } finally { transport.destroy() }
  })

  it('keeps the connection alive for its durable rejection before stopping for a required refresh', async () => {
    const { WsGameTransport } = await import('../gameTransport')
    const transport = new WsGameTransport('ws://test', undefined, undefined, { route: false })
    const statuses = vi.fn()
    transport.onConnectionStatus(statuses)
    try {
      await transport.connect()
      const socket = Socket.all[0]!
      const creation = transport.createRoom({ maxPlayers: 4 })
      const command = socket.sent.at(-1)!
      let settled = false
      void creation.then(() => { settled = true }, () => { settled = true })
      socket.emit({ type: 'error', code: 'client_refresh_required', error: 'Please refresh this page to continue.' })
      await Promise.resolve()
      expect(settled).toBe(false)
      expect(transport.connected).toBe(true)
      socket.emit({ type: 'commandReceipt', status: 'completed', receipt: {
        scopeId: command.commandContext.scopeId, commandId: command.commandContext.commandId,
        outcome: { ok: false, code: 'client_refresh_required', error: 'Please refresh this page to continue.' },
      } })
      await expect(creation).rejects.toMatchObject({ code: 'client_refresh_required' })
      expect(transport.recoveringCommands).toBe(false)
      expect(transport.connected).toBe(false)
      expect(statuses).toHaveBeenLastCalledWith({ phase: 'stopped', code: 'client_refresh_required', message: 'Please refresh this page to continue.' })
    } finally { transport.destroy() }
  })

  it('declares capability on both an expired idle scope and its fresh fallback', async () => {
    const send = vi.spyOn(Socket.prototype, 'send').mockImplementation(function (this: Socket, raw: string) {
      const message = JSON.parse(raw)
      this.sent.push(message)
      if (message.type !== 'getCommandScope') return
      queueMicrotask(() => this.emit(this.sent.length === 1
        ? { type: 'error', code: 'command_scope_expired', error: 'Command scope expired' }
        : { type: 'commandScope', scope }))
    })
    const { WsGameTransport } = await import('../gameTransport')
    const transport = new WsGameTransport('ws://test', undefined, undefined, { route: false })
    try {
      await transport.connect()
      expect(Socket.all[0]!.sent).toEqual([
        { type: 'getCommandScope', clientCapabilities: ['history-reuse-v1'] },
        { type: 'getCommandScope', clientCapabilities: ['history-reuse-v1'] },
      ])
    } finally { transport.destroy(); send.mockRestore() }
  })

  it('settles a recovered refresh rejection before stopping without replaying creation or returning to connected', async () => {
    const { WsGameTransport } = await import('../gameTransport')
    const options = { route: false, journalKey: 'refresh-recovery' } as const
    const first = new WsGameTransport('ws://test', undefined, undefined, options)
    let restored: InstanceType<typeof WsGameTransport> | undefined
    try {
      await first.connect()
      const creation = first.createRoom({ maxPlayers: 4 })
      void creation.catch(() => undefined)
      const command = Socket.all[0]!.sent.find(message => message.type === 'createRoom')!
      first.destroy()
      restored = new WsGameTransport('ws://test', undefined, undefined, options)
      const statuses = vi.fn()
      restored.onConnectionStatus(statuses)
      const resumed = restored.resumeRoomCreation()
      expect(resumed).not.toBeNull()
      const rejected = expect(resumed).rejects.toMatchObject({ code: 'client_refresh_required' })
      const connecting = restored.connect()
      await tick()
      const socket = Socket.all[1]!
      await vi.waitFor(() => expect(socket.sent.some(message => message.type === 'getCommandReceipt')).toBe(true))
      const request = socket.sent.find(message => message.type === 'getCommandReceipt')!
      socket.emit({ type: 'commandReceipt', status: 'completed', requestId: request.requestId, receipt: {
        scopeId: command.commandContext.scopeId, commandId: command.commandContext.commandId,
        outcome: { ok: false, code: 'client_refresh_required', error: 'Please refresh this page to continue.' },
      } })
      await connecting
      await rejected
      expect(restored.connected).toBe(false)
      expect(restored.recoveringCommands).toBe(false)
      expect(statuses).toHaveBeenLastCalledWith({ phase: 'stopped', code: 'client_refresh_required', message: 'Please refresh this page to continue.' })
      expect(socket.sent.filter(message => message.type === 'createRoom' || message.type === 'joinRoom')).toEqual([])
    } finally { first.destroy(); restored?.destroy() }
  })

  it('drops a private rehearsal request and offer when the same room version reconnects', async () => {
    const { WsGameTransport } = await import('../gameTransport')
    const transport = new WsGameTransport('ws://test', 'room-1', undefined, {
      route: false, reconnectDelayMs: 1, journalKey: 'rehearsal-journal',
    })
    const offers = vi.fn()
    const snapshots = vi.fn()
    transport.onOutcomeRehearsalOffer(offers)
    transport.onSnapshot(snapshots)
    try {
      await transport.connect()
      const first = Socket.all[0]!
      first.emit(joined())
      first.emit(snapshot(4))
      const event = { type: 'outcomeRehearsalUpdate', roomId: 'room-1', version: 4, playerIndex: 1 } as const
      first.emit({ ...event, playerIndex: 0, update: { status: 'offered', offerId: 'other-seat' } })
      expect(offers).not.toHaveBeenCalledWith(expect.objectContaining({ offerId: 'other-seat' }))
      first.emit({ ...event, update: { status: 'offered', offerId: 'offer' } })
      expect(offers).toHaveBeenLastCalledWith({ playerIndex: 1, offerId: 'offer' })

      const starting = transport.startOutcomeRehearsal(1, 'offer')
      const start = first.sent.at(-1)!
      expect(start).toEqual({ type: 'startOutcomeRehearsal', offerId: 'offer', playerIndex: 1,
        expectedVersion: 4, requestId: expect.any(String) })
      const branch = snapshot(4)
      if (branch.type !== 'stateUpdate') throw new Error('Expected snapshot fixture')
      first.emit({ ...event, requestId: start.requestId, update: {
        status: 'active', id: 'run', position: 1, total: 3, candidate: 'D162_ClayFirer', response: branch.payload,
      } })
      expect(await starting).toMatchObject({ status: 'active', id: 'run' })
      expect(snapshots).toHaveBeenCalledTimes(1)

      const applying = transport.applyOutcomeRehearsalCommand(1, 'run', { type: 'choice', value: 'confirm' })
      expect(first.sent.at(-1)).toEqual({ type: 'outcomeRehearsal', playerIndex: 1, rehearsalId: 'run',
        command: { type: 'choice', value: 'confirm' }, expectedVersion: 4, requestId: expect.any(String) })
      expect(sessionStorage.getItem('rehearsal-journal')).toBeNull()
      const dropped = expect(applying).rejects.toThrow('disconnected')
      first.close(1006)
      await dropped
      expect(offers).toHaveBeenLastCalledWith(null)
      await tick()
      const second = Socket.all[1]!
      await vi.waitFor(() => expect(second.sent.some(msg => msg.type === 'joinRoom')).toBe(true))
      second.emit(joined())
      second.emit(snapshot(4))
      await vi.waitFor(() => expect(transport.connected).toBe(true))
      expect(second.sent.map(msg => msg.type)).toEqual(['getCommandScope', 'joinRoom'])
      expect(snapshots).toHaveBeenCalledTimes(2)
    } finally { transport.destroy() }
  })

  it('reconnects a spectator without a seat or command replay and stops after an offline notice', async () => {
    const { WsGameTransport } = await import('../gameTransport')
    const transport = new WsGameTransport('ws://test', 'room-1', undefined, { route: false, reconnectDelayMs: 1 })
    try {
      await transport.connect()
      const first = Socket.all[0]!
      first.emit({ type: 'roomSpectated', roomId: 'room-1' })
      first.emit(snapshot(1))
      expect(transport.viewer).toEqual({ kind: 'spectator' })
      expect(transport.playerIndex).toBeNull()
      await expect(transport.takeAction(0, 'forest')).rejects.toThrow('Spectators cannot issue game commands')
      expect(first.sent.some(command => command.type === 'action')).toBe(false)
      first.close(1006)
      await tick()
      const second = Socket.all[1]!
      await vi.waitFor(() => expect(second.sent).toContainEqual({ type: 'spectateRoom', roomId: 'room-1' }))
      expect(second.sent.some(command => command.type === 'joinRoom' || command.type === 'action')).toBe(false)
      second.emit({ type: 'roomSpectated', roomId: 'room-1' })
      second.emit(snapshot(2))
      await vi.waitFor(() => expect(transport.connected).toBe(true))
      second.emit({ type: 'spectatingEnded', roomId: 'room-1', reason: 'offline' })
      second.close()
      expect(transport.spectatingEndReason).toBe('offline')
      expect(transport.connected).toBe(false)
      expect(Socket.all).toHaveLength(2)
    } finally { transport.destroy() }
  })

  it('recovers an independent creation journal without replacing the old game intent or losing adjustment details', async () => {
    const { WsGameTransport } = await import('../gameTransport')
    const old = new WsGameTransport('ws://test', 'old-room', undefined, { route: false })
    const options = { route: false, journalKey: 'solo-creation-test' } as const
    const first = new WsGameTransport('ws://test', undefined, undefined, options)
    let recovered: InstanceType<typeof WsGameTransport> | undefined
    try {
      await old.connect()
      Socket.all[0]!.emit(joined('old-room'))
      Socket.all[0]!.emit(snapshot(4, 'old-room'))
      void old.takeAction(0, 'wood').catch(() => undefined)
      const originalIntent = sessionStorage.getItem('agricola.pending-commands:ws://test')
      await first.connect()
      const creation = first.createRoom({ sourceGameContextId: 'finished-room' })
      void creation.catch(() => undefined)
      expect(sessionStorage.getItem('agricola.pending-commands:ws://test')).toBe(originalIntent)
      const command = Socket.all[1]!.sent.find(message => message.type === 'createRoom')!
      first.destroy()
      await expect(creation).rejects.toThrow('Transport destroyed')

      recovered = new WsGameTransport('ws://test', undefined, undefined, options)
      const resumed = recovered.resumeRoomCreation()
      expect(resumed).not.toBeNull()
      const connecting = recovered.connect()
      await vi.waitFor(() => expect(Socket.all).toHaveLength(3))
      const socket = Socket.all[2]!
      await vi.waitFor(() => expect(socket.sent.some(message => message.type === 'getCommandReceipt')).toBe(true))
      const request = socket.sent.find(message => message.type === 'getCommandReceipt')!
      expect(request.identity).toEqual({ scopeId: command.commandContext.scopeId, commandId: command.commandContext.commandId })
      const configuration: SoloCreationConfiguration = {
        kind: 'standard-solo', maxPlayers: 1, soloHandMode: 'random', officialCardPool: 'default-implemented-A-E',
        enableCommunityDeck: true, customCardIds: ['missing'], enableParentCards: false, draftParents: true,
        enableThroughTheSeasons: false, enableFarmersOfTheMoor: false,
        enableMoorBalanceRules: false,
      }
      const issues: SoloCreationIssue[] = [{ workshopCardId: 'missing', reason: 'missing' }]
      const rejected = expect(resumed).rejects.toMatchObject({ code: 'creation_requires_adjustment', creationAdjustment: { configuration, issues } })
      socket.emit({ type: 'commandReceipt', status: 'completed', requestId: request.requestId,
        receipt: { scopeId: command.commandContext.scopeId, commandId: command.commandContext.commandId,
          outcome: { ok: false, code: 'creation_requires_adjustment', creationAdjustment: { configuration, issues } } } })
      await connecting
      await rejected
      expect(socket.sent.filter(message => message.type === 'createRoom')).toHaveLength(0)
      expect(sessionStorage.getItem('solo-creation-test')).toBeNull()
      expect(sessionStorage.getItem('agricola.pending-commands:ws://test')).toBe(originalIntent)
    } finally { old.destroy(); first.destroy(); recovered?.destroy() }
  })

  it.each([undefined, 1])('does not invent a seat before join acknowledgement (hint %s)', async (hint) => {
    const { WsGameTransport } = await import('../gameTransport')
    const transport = new WsGameTransport('ws://test', 'dev2', hint, { route: false, reconnectDelayMs: 1 })
    try {
      await transport.connect()
      Socket.all[0]!.close()
      await tick()
      const next = Socket.all[1]!
      await vi.waitFor(() => expect(next.sent.at(-1)?.type).toBe('joinRoom'))
      expect(next.sent.at(-1)?.requestedPlayerIndex).toBe(hint)
    } finally {
      transport.destroy()
    }
  })

  it('sends the acknowledged player seat when resuming a development room', async () => {
    const { WsGameTransport } = await import('../gameTransport')
    const transport = new WsGameTransport('ws://test', 'dev2', undefined, { route: false, reconnectDelayMs: 1 })
    try {
      await transport.connect()
      const old = Socket.all[0]!
      old.emit(joined('dev2'))
      old.emit(snapshot(1, 'dev2'))
      old.close()
      await tick()
      const next = Socket.all[1]!
      await vi.waitFor(() => expect(next.sent.at(-1)?.type).toBe('joinRoom'))
      expect(next.sent.at(-1)).toMatchObject({
        type: 'joinRoom',
        roomId: 'dev2',
        intent: 'resume',
        requestedPlayerIndex: 1,
      })
      next.emit(joined('dev2'))
      expect(transport.connected).toBe(false)
      next.emit(snapshot(1, 'dev2'))
      await vi.waitFor(() => expect(transport.connected).toBe(true))
      expect(transport.playerIndex).toBe(1)
    } finally {
      transport.destroy()
    }
  })

  it('preserves an automatically assigned dev seat across a pending-command reload', async () => {
    const { WsGameTransport } = await import('../gameTransport')
    const first = new WsGameTransport('ws://test', 'dev2', undefined, { route: false })
    await first.connect()
    const old = Socket.all[0]!
    old.emit(joined('dev2'))
    old.emit(snapshot(1, 'dev2'))
    const action = first.takeAction(1, 'forest')
    const rejected = expect(action).rejects.toThrow('Transport destroyed')
    const command = old.sent.at(-1)!
    first.destroy()
    await rejected

    const restored = new WsGameTransport('ws://test', 'dev2', undefined, { route: false })
    const connection = restored.connect()
    void connection.catch(() => {})
    try {
      await tick()
      const next = Socket.all[1]!
      await vi.waitFor(() => expect(next.sent.at(-1)?.type).toBe('getCommandReceipt'))
      next.emit({ type: 'commandReceipt', status: 'completed', receipt: {
        ...command.commandContext, outcome: { ok: true, roomId: 'dev2', roomVersion: 2 },
      }, requestId: next.sent.at(-1)!.requestId })
      await vi.waitFor(() => expect(next.sent.at(-1)?.type).toBe('joinRoom'))
      expect(next.sent.at(-1)).toMatchObject({ intent: 'resume', requestedPlayerIndex: 1 })
      next.emit(joined('dev2'))
      expect(restored.connected).toBe(false)
      next.emit(snapshot(2, 'dev2'))
      await connection
      expect(restored.playerIndex).toBe(1)
      expect(next.sent.some(message => message.type === 'action')).toBe(false)
    } finally {
      restored.destroy()
      await connection.catch(() => {})
    }
  })

  it('looks up a lost action receipt before resuming and waits for a full snapshot', async () => {
    const { WsGameTransport } = await import('../gameTransport')
    const route = vi.fn(async () => 'ws://test/owner')
    const transport = new WsGameTransport('ws://test', 'room-1', 1, { route, reconnectDelayMs: 1 })
    const status = vi.fn(); transport.onConnectionStatus(status)
    await transport.connect()
    const old = Socket.all[0]!
    old.emit(joined()); old.emit(snapshot())
    const action = transport.takeAction(1, 'forest')
    const command = old.sent.at(-1)!
    old.close()
    await tick()
    const next = Socket.all[1]!
    await vi.waitFor(() => expect(next.sent.at(-1)).toMatchObject({ type: 'getCommandReceipt', identity: { scopeId: command.commandContext.scopeId, commandId: command.commandContext.commandId } }))
    const query = next.sent.at(-1)!
    next.emit({ type: 'commandReceipt', status: 'completed', receipt: { ...command.commandContext, outcome: { ok: true, roomId: 'room-1', roomVersion: 2 } }, requestId: query.requestId })
    await vi.waitFor(() => expect(next.sent.at(-1)).toMatchObject({ type: 'joinRoom', roomId: 'room-1', intent: 'resume' }))
    expect(route).toHaveBeenCalledTimes(2)
    next.emit(joined())
    expect(transport.connected).toBe(false)
    await expect(transport.undoStep()).rejects.toThrow(/reconnect/i)
    next.emit(snapshot(2))
    await expect(action).resolves.toMatchObject({ historyLength: 2, ok: true })
    await vi.waitFor(() => expect(transport.connected).toBe(true))
    expect(next.sent.filter(msg => msg.type === 'action')).toEqual([])
    const listener = vi.fn(); transport.onSnapshot(listener)
    old.emit(snapshot(999))
    expect(listener).not.toHaveBeenCalled()
    transport.destroy()
  })

  it('retries an uncommitted command with exactly its old identity only in the same input context', async () => {
    const { WsGameTransport } = await import('../gameTransport')
    const transport = new WsGameTransport('ws://test', 'room-1', 1, { route: false, reconnectDelayMs: 1 })
    await transport.connect()
    const old = Socket.all[0]!; old.emit(joined()); old.emit(snapshot())
    const action = transport.takeAction(1, 'forest'); const command = old.sent.at(-1)!
    old.close(); await tick()
    const next = Socket.all[1]!
    await vi.waitFor(() => expect(next.sent.at(-1)?.type).toBe('getCommandReceipt'))
    next.emit({ type: 'commandReceipt', status: 'pending', identity: command.commandContext, requestId: next.sent.at(-1)!.requestId })
    await vi.waitFor(() => expect(next.sent.at(-1)?.type).toBe('joinRoom'))
    next.emit(joined()); next.emit(snapshot())
    await vi.waitFor(() => expect(next.sent.at(-1)?.type).toBe('action'))
    expect(next.sent.at(-1)?.commandContext).toEqual(command.commandContext)
    expect(next.sent.at(-1)?.requestId).not.toBe(command.requestId)
    next.emit({ type: 'commandReceipt', status: 'completed', receipt: { ...command.commandContext, outcome: { ok: true, roomId: 'room-1', roomVersion: 2 } } })
    next.emit(snapshot(2))
    await expect(action).resolves.toMatchObject({ historyLength: 2 })
    transport.destroy()
  })

  it('does not replay an old action into a newer snapshot', async () => {
    const { WsGameTransport } = await import('../gameTransport')
    const transport = new WsGameTransport('ws://test', 'room-1', 1, { route: false, reconnectDelayMs: 1 })
    const recovered = vi.fn(); transport.onRecoveryNotice(recovered)
    await transport.connect(); const old = Socket.all[0]!; old.emit(joined()); old.emit(snapshot())
    const action = transport.takeAction(1, 'forest'); const rejected = expect(action).rejects.toThrow(/choose again/)
    const command = old.sent.at(-1)!; old.close(); await tick(); const next = Socket.all[1]!
    await vi.waitFor(() => expect(next.sent.at(-1)?.type).toBe('getCommandReceipt'))
    next.emit({ type: 'commandReceipt', status: 'unknown', identity: command.commandContext, requestId: next.sent.at(-1)!.requestId })
    await vi.waitFor(() => expect(next.sent.at(-1)?.type).toBe('joinRoom'))
    next.emit(joined()); next.emit(snapshot(3))
    await rejected
    expect(next.sent.filter(msg => msg.type === 'action')).toEqual([])
    expect(recovered).toHaveBeenCalledWith('command_input_stale')
    transport.destroy()
  })

  it('recovers a creation whose room id reply was lost and never creates a second room', async () => {
    const { WsGameTransport } = await import('../gameTransport')
    const transport = new WsGameTransport('ws://test', undefined, undefined, { route: false, reconnectDelayMs: 1 })
    const events = vi.fn(); transport.onEvent(events)
    await transport.connect(); const old = Socket.all[0]!
    transport.sendRoomCommand('createRoom', { maxPlayers: 2 }); const command = old.sent.at(-1)!
    old.close(); await tick(); const next = Socket.all[1]!
    await vi.waitFor(() => expect(next.sent.at(-1)?.type).toBe('getCommandReceipt'))
    next.emit({ type: 'commandReceipt', status: 'completed', receipt: { ...command.commandContext, outcome: { ok: true, roomId: 'created-room', playerIndex: 0 } }, requestId: next.sent.at(-1)!.requestId })
    await vi.waitFor(() => expect(next.sent.at(-1)).toMatchObject({ type: 'joinRoom', roomId: 'created-room', intent: 'resume' }))
    next.emit({ type: 'roomJoined', roomId: 'created-room', playerIndex: 0, status: 'waiting', players: [], maxPlayers: 2, playerColors: ['red', 'blue'] })
    await vi.waitFor(() => expect(transport.connected).toBe(true))
    expect(transport.roomId).toBe('created-room')
    expect(next.sent.filter(msg => msg.type === 'createRoom')).toEqual([])
    expect(events).toHaveBeenCalledWith(expect.objectContaining({ type: 'roomJoined' }))
    transport.destroy()
  })

  it('keeps the command journal across a page reload and resolves an already completed rematch before the old room', async () => {
    const { WsGameTransport } = await import('../gameTransport')
    const oldTransport = new WsGameTransport('ws://test', 'room-1', undefined, { route: false })
    await oldTransport.connect(); const old = Socket.all[0]!; old.emit(joined()); old.emit(snapshot())
    const rematch = oldTransport.newGame(42); const rejected = expect(rematch).rejects.toThrow('Transport destroyed')
    const command = old.sent.at(-1)!
    oldTransport.destroy(); await rejected
    const restored = new WsGameTransport('ws://test', 'room-1', undefined, { route: false })
    const connection = restored.connect()
    await tick(); const next = Socket.all[1]!
    await vi.waitFor(() => expect(next.sent.at(-1)?.type).toBe('getCommandReceipt'))
    expect(next.sent.at(-1)?.identity.commandId).toBe(command.commandContext.commandId)
    next.emit({ type: 'commandReceipt', status: 'completed', receipt: { ...command.commandContext, outcome: { ok: true, roomId: 'new-room', roomVersion: 0 } }, requestId: next.sent.at(-1)!.requestId })
    await vi.waitFor(() => expect(next.sent.at(-1)).toMatchObject({ type: 'joinRoom', roomId: 'new-room', intent: 'resume' }))
    next.emit(joined('new-room')); next.emit(snapshot(0, 'new-room'))
    await connection
    expect(next.sent.some(msg => msg.type === 'newGame' || msg.roomId === 'room-1')).toBe(false)
    restored.destroy()
  })

  it.each([false, true])('recovers only the original personal draft opportunity (changed=%s)', async changed => {
    const { WsGameTransport } = await import('../gameTransport')
    const state = createInitialState(42, { playerCount: 2, draftMode: 'simultaneous' })
    const draft = state.draft!
    const pick = firstDraftPick(draft, 'p2')
    const frame = (version: number): ServerEvent => ({
      ...snapshot(version), type: 'stateUpdate', roomId: 'room-1', version, sync: 'snapshot', cause: 'reconnect', emittedAt: 0,
      inputWindow: { id: 'draft-window', kind: 'draft' },
      payload: { state: serializeState(state, { engineStack: new EngineStack() }), interaction: { stateId: 'idle', allowedCommands: [], anytimeActions: [] }, scores: null, historyLength: 0, hasActionStartSnapshot: false, ok: true },
    })
    const transport = new WsGameTransport('ws://test', 'room-1', 1, { route: false, reconnectDelayMs: 1 })
    try {
      await transport.connect()
      const old = Socket.all[0]!
      old.emit(joined()); old.emit(frame(1))
      const submitted = transport.draftSubmit('p2', pick)
      const outcome = changed ? expect(submitted).rejects.toThrow('input changed') : submitted
      const command = old.sent.at(-1)!
      const peer = processSubmit(draft, 'p1', firstDraftPick(draft, 'p1'))
      if (peer.kind !== 'accepted') throw new Error(peer.error)
      state.draft = peer.draft
      if (changed) {
        const own = processSubmit(peer.draft, 'p2', pick)
        if (own.kind !== 'accepted') throw new Error(own.error)
        state.draft = own.draft
      }
      old.close(); await tick()
      const next = Socket.all[1]!
      await vi.waitFor(() => expect(next.sent.at(-1)?.type).toBe('getCommandReceipt'))
      next.emit({ type: 'commandReceipt', status: 'pending', identity: command.commandContext, requestId: next.sent.at(-1)!.requestId })
      await vi.waitFor(() => expect(next.sent.at(-1)?.type).toBe('joinRoom'))
      next.emit(joined()); next.emit(frame(2))
      if (changed) {
        await outcome
        expect(next.sent.some(message => message.type === 'draftSubmit')).toBe(false)
      } else {
        await vi.waitFor(() => expect(next.sent.at(-1)?.type).toBe('draftSubmit'))
        expect(next.sent.at(-1)?.commandContext).toEqual(command.commandContext)
        next.emit({ ...frame(3), requestId: next.sent.at(-1)!.requestId } as ServerEvent)
        next.emit({ type: 'commandReceipt', status: 'completed', receipt: { ...command.commandContext, outcome: { ok: true, roomId: 'room-1', roomVersion: 3 } } })
        await outcome
      }
    } finally { transport.destroy() }
  })

  it('recovers one pending solo confirmation in its original input window', async () => {
    const { WsGameTransport } = await import('../gameTransport')
    const transport = new WsGameTransport('ws://test', 'room-1', 0, { route: false, reconnectDelayMs: 1 })
    await transport.connect(); const old = Socket.all[0]!; old.emit(joined())
    old.emit({ ...snapshot(), inputWindow: { id: 'solo-window', kind: 'solo-hand' } })
    const submitted = transport.soloHandSubmit(0, { groups: [{ kind: 'occupation', cardIds: ['a'] }, { kind: 'minor', cardIds: ['b'] }] })
    const command = old.sent.at(-1)!
    old.close(); await tick(); const next = Socket.all[1]!
    await vi.waitFor(() => expect(next.sent.at(-1)?.type).toBe('getCommandReceipt'))
    next.emit({ type: 'commandReceipt', status: 'pending', identity: command.commandContext, requestId: next.sent.at(-1)!.requestId })
    await vi.waitFor(() => expect(next.sent.at(-1)?.type).toBe('joinRoom'))
    next.emit(joined()); next.emit({ ...snapshot(2), inputWindow: { id: 'solo-window', kind: 'solo-hand' } })
    await vi.waitFor(() => expect(next.sent.at(-1)?.type).toBe('soloHandSubmit'))
    expect(next.sent.at(-1)?.commandContext).toEqual(command.commandContext)
    expect(next.sent.at(-1)?.selection).toEqual(command.selection)
    next.emit({ ...snapshot(3), requestId: next.sent.at(-1)!.requestId })
    next.emit({ type: 'commandReceipt', status: 'completed', receipt: { ...command.commandContext, outcome: { ok: true, roomId: 'room-1', roomVersion: 3 } } })
    await submitted
    transport.destroy()
  })

  it('never replaces an expired pending scope with a new command identity', async () => {
    const { WsGameTransport } = await import('../gameTransport')
    const first = new WsGameTransport('ws://test', undefined, undefined, { route: false })
    await first.connect(); first.sendRoomCommand('createRoom', { maxPlayers: 2 })
    const command = Socket.all[0]!.sent.at(-1)!
    first.destroy()
    const send = vi.spyOn(Socket.prototype, 'send').mockImplementation(function (this: Socket, raw: string) {
      const message = JSON.parse(raw); this.sent.push(message)
      if (message.type === 'getCommandScope') queueMicrotask(() => this.emit({ type: 'error', code: 'command_scope_expired', error: 'Command scope expired' }))
    })
    const next = new WsGameTransport('ws://test', undefined, undefined, { route: false })
    await expect(next.connect()).rejects.toThrow('Command scope expired')
    expect(Socket.all[1]!.sent).toEqual([{ type: 'getCommandScope', scopeId: command.commandContext.scopeId, clientCapabilities: ['history-reuse-v1'] }])
    next.destroy(); send.mockRestore()
  })

  it('stops on seat replacement and never opens another connection', async () => {
    const { WsGameTransport } = await import('../gameTransport')
    const transport = new WsGameTransport('ws://test', 'room-1', 1, { route: false, reconnectDelayMs: 1 })
    const status = vi.fn(); transport.onConnectionStatus(status)
    await transport.connect(); Socket.all[0]!.emit(joined()); Socket.all[0]!.emit(snapshot())
    Socket.all[0]!.emit({ type: 'seat_replaced', roomId: 'room-1', playerIndex: 1 })
    Socket.all[0]!.close(4001, 'seat replaced')
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(Socket.all).toHaveLength(1)
    expect(status).toHaveBeenLastCalledWith(expect.objectContaining({ phase: 'stopped', code: 'seat_replaced' }))
    transport.destroy()
  })

  it('closes an admitted prerelease socket on local sign-out and refuses another connection', async () => {
    const build = 'a'.repeat(40), generation = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    vi.stubEnv('VITE_RELEASE_CHANNEL', 'prerelease'); vi.stubEnv('VITE_GAME_BUILD_ID', build)
    vi.stubGlobal('window', { location: new URL('https://pre.agricola.test/open-agricola/') })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ ok: true, channel: 'prerelease', buildId: build, generationId: generation,
      appOrigin: window.location.origin, formalAppOrigin: 'https://formal.agricola.test', formalApiBase: 'https://api.agricola.test', targetId: 'prerelease-main' })))
    const pre = await import('../prerelease-runtime')
    await pre.loadPrereleaseRuntime()
    pre.acceptPrereleaseSession({ ok: true, user: { id: 'u1', username: 'beta', displayName: 'Beta', isAdmin: false, betaAccess: true },
      prerelease: { buildId: build, generationId: generation, expiresAt: Date.now() + 100_000, validUntil: Date.now() + 30_000, serverTime: Date.now() } })
    const { WsGameTransport } = await import('../gameTransport')
    const transport = new WsGameTransport('wss://pre.agricola.test/ws', undefined, undefined, { route: false, reconnectDelayMs: 1 })
    const status = vi.fn(); transport.onConnectionStatus(status)
    try {
      await transport.connect()
      pre.endPrereleaseSession()
      expect(Socket.all[0]!.readyState).toBe(3)
      expect(transport.connected).toBe(false)
      expect(status).toHaveBeenLastCalledWith({ phase: 'stopped', code: 'prerelease_auth_required', message: 'prerelease_auth_required' })
      await new Promise(resolve => setTimeout(resolve, 20))
      expect(Socket.all).toHaveLength(1)
      const stale = new WsGameTransport('wss://pre.agricola.test/ws', undefined, undefined, { route: false })
      try { await expect(stale.connect()).rejects.toThrow('prerelease_auth_required') }
      finally { stale.destroy() }
      expect(Socket.all).toHaveLength(1)
    } finally { transport.destroy() }
  })

})
