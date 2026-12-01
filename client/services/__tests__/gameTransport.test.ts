import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { serializeState } from '../../../shared/session/serialization'
import { createInitialState } from '../../../shared/session/state-bootstrap'
import type { GameSyncPayload, StateUpdateEnvelope } from '../../../shared/contract/protocol/game'
import { EngineStack } from '../../../shared/engine'
import type { SoloCreationConfiguration } from '../../../shared/contract/game-creation'
import { CLIENT_CAPABILITIES_HEADER } from '../../../shared/contract/client-capabilities'

const emptyCtx = () => ({ engineStack: new EngineStack() })

class FakeWebSocket {
  static OPEN = 1
  static instances: FakeWebSocket[] = []

  readyState = FakeWebSocket.OPEN
  onopen: (() => void) | null = null
  onmessage: ((event: { data: string }) => void) | null = null
  onerror: (() => void) | null = null
  onclose: (() => void) | null = null
  sent: Array<Record<string, unknown>> = []

  constructor(public readonly url: string, public readonly protocols?: string | string[]) {
    FakeWebSocket.instances.push(this)
    queueMicrotask(() => this.onopen?.())
  }

  send(raw: string) {
    const command = JSON.parse(raw) as Record<string, unknown>
    if (command.type === 'getCommandScope') {
      queueMicrotask(() => this.emit({ type: 'commandScope', scope: { scopeId: '01800000-0000-4000-8000-000000000001', expiresAt: Date.now() + 86400000 } }))
      return
    }
    this.sent.push(command)
  }

  close() {
    this.readyState = 3
    this.onclose?.()
  }

  emit(message: Record<string, unknown>) {
    this.onmessage?.({ data: JSON.stringify(message) })
  }
}

const buildPayload = (historyLength: number): GameSyncPayload => ({
  state: serializeState(createInitialState(42), emptyCtx()),
  interaction: {
    stateId: 'idle',
    allowedCommands: ['takeAction', 'undoStep', 'undoAction'],
    anytimeActions: [],
  },
  scores: null,
  historyLength,
  hasActionStartSnapshot: false,
  ok: true,
})

const buildEnvelope = (requestId: string, historyLength: number): StateUpdateEnvelope & { requestId: string } => ({
  type: 'stateUpdate',
  roomId: 'room-1',
  version: historyLength,
  sync: 'snapshot',
  cause: 'reconnect',
  requestId,
  payload: buildPayload(historyLength),
  emittedAt: Date.now(),
})

it('declares capability on HTTP snapshots, commands, fence quotes and validation without changing their payloads', async () => {
  const calls: Array<{ url: string; init: RequestInit | undefined }> = []
  const payload = buildPayload(3)
  const quote = { requestKey: 'selected-fence', woodCost: 6, affordable: true, valid: true, error: null }
  vi.stubGlobal('window', { location: { hostname: 'localhost' } })
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    calls.push({ url, init })
    return { ok: true, json: async () => url.endsWith('/fence-quote') ? quote : url.endsWith('/validate') ? { valid: true } : payload }
  })
  try {
    const { HttpGameTransport, WsGameTransport } = await import('../gameTransport')
    const transport = new HttpGameTransport()
    await expect(transport.getState()).resolves.toEqual(payload)
    await expect(transport.takeAction(0, 'forest')).resolves.toEqual(payload)
    await expect(transport.quoteFenceSelection(0, 'selected-fence', { edges: ['h-0-0'] })).resolves.toEqual(quote)
    await expect(transport.validateFarmChoice('fencing', 'p1', { edges: ['h-0-0'] })).resolves.toEqual({ valid: true })
    const ws = new WsGameTransport('ws://test', undefined, undefined, { route: false })
    await expect(ws.validateFarmChoice('rooms', 'p3', { positions: [{ row: 0, col: 0 }] })).resolves.toEqual({ valid: true })
    expect(calls.map(call => [new URL(call.url, 'http://localhost').pathname, call.init?.method ?? 'GET'])).toEqual([
      ['/api/game/state', 'GET'], ['/api/game/action', 'POST'], ['/api/game/fence-quote', 'POST'],
      ['/api/game/validate', 'POST'], ['/api/game/validate', 'POST'],
    ])
    for (const { init } of calls) {
      const headers = new Headers(init?.headers)
      expect(headers.has(CLIENT_CAPABILITIES_HEADER)).toBe(true)
      expect(headers.get(CLIENT_CAPABILITIES_HEADER)).toBe('')
    }
    expect(JSON.parse(String(calls[1]!.init?.body))).toEqual({ playerIndex: 0, spaceId: 'forest' })
    expect(JSON.parse(String(calls[2]!.init?.body))).toEqual({ playerIndex: 0, requestKey: 'selected-fence', payload: { edges: ['h-0-0'] } })
    expect(JSON.parse(String(calls[4]!.init?.body))).toEqual({ type: 'rooms', playerId: 'p3', payload: { positions: [{ row: 0, col: 0 }] } })
    transport.destroy(); ws.destroy()
  } finally { vi.unstubAllGlobals(); vi.resetModules() }
})

it('resets the active HTTP sandbox by instance without emitting rejected snapshots', async () => {
  const payload = { ...buildPayload(3), gameInstanceId: 'sandbox-instance' }
  const request = vi.fn(async (url: string, init?: RequestInit) => {
    void init
    return { json: async () => url.endsWith('/reset-sandbox')
      ? { ok: false, code: 'classic_edition_disabled', error: 'Classic card games are not available' }
      : payload }
  })
  vi.stubGlobal('window', { location: { hostname: 'localhost' } })
  vi.stubGlobal('fetch', request)
  try {
    const { HttpGameTransport } = await import('../gameTransport')
    const transport = new HttpGameTransport()
    const onSnapshot = vi.fn()
    transport.onSnapshot(onSnapshot)
    await transport.getState()
    await expect(transport.resetSandbox(93)).rejects.toMatchObject({ code: 'classic_edition_disabled' })
    const [url, init] = request.mock.calls[1]!
    expect(url).toMatch(/\/api\/game\/reset-sandbox$/)
    expect(JSON.parse(String(init?.body))).toEqual({ gameInstanceId: 'sandbox-instance', seed: 93 })
    expect(onSnapshot).toHaveBeenCalledExactlyOnceWith(payload)
  } finally { vi.unstubAllGlobals(); vi.resetModules() }
})

describe('WsGameTransport request correlation', () => {
  beforeEach(() => {
    FakeWebSocket.instances = []
    vi.stubGlobal('window', { location: { hostname: 'localhost' } })
    vi.stubGlobal('WebSocket', FakeWebSocket)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  it.each(['roomCreated', 'roomJoined'])('preserves %s account control and private hand audiences', async type => {
    const { WsGameTransport } = await import('../gameTransport')
    const transport = new WsGameTransport('ws://test', undefined, undefined, { route: false })
    await transport.connect()
    expect(FakeWebSocket.instances[0]?.protocols).toBe('oa.browser.v2')
    FakeWebSocket.instances[0]!.emit({ type, roomId: 'shared-ownership', playerIndex: 0,
      controlledPlayerIndexes: [0, 2], visiblePlayerIds: ['p1', 'p3'],
      status: 'playing', maxPlayers: 4, players: [], playerColors: [],
    })
    expect(transport.viewer).toEqual({ kind: 'participant', playerIndex: 0,
      controlledPlayerIndexes: [0, 2], visiblePlayerIds: ['p1', 'p3'],
    })
    transport.destroy()
  })

  it('waits for the identified creation receipt and preserves its complete configuration adjustment', async () => {
    const { WsGameTransport } = await import('../gameTransport')
    const transport = new WsGameTransport('ws://test', undefined, undefined, { route: false })
    await transport.connect()
    const socket = FakeWebSocket.instances[0]!
    const configuration = {
      kind: 'standard-solo', maxPlayers: 1, soloHandMode: 'random', officialCardPool: 'default-implemented-A-E',
      enableCommunityDeck: true, customCardIds: ['missing-card'], enableParentCards: false, draftParents: true,
      enableThroughTheSeasons: false, enableFarmersOfTheMoor: false,
      enableMoorBalanceRules: false,
    } satisfies SoloCreationConfiguration
    const creation = transport.createRoom({ sourceGameContextId: 'completed-solo' })
    let settled = false
    void creation.then(() => { settled = true }, () => { settled = true })
    const command = socket.sent.at(-1)!
    expect(command).toMatchObject({ type: 'createRoom', sourceGameContextId: 'completed-solo' })
    expect(command.commandContext).not.toHaveProperty('roomId')
    socket.emit({ type: 'error', requestId: command.requestId, code: 'creation_requires_adjustment', error: 'Adjust card sources' })
    await Promise.resolve()
    expect(settled).toBe(false)
    const context = command.commandContext
    if (!context || typeof context !== 'object' || !('commandId' in context)) throw new Error('Expected identified command')
    const creationAdjustment = { configuration, issues: [{ workshopCardId: 'missing-card', reason: 'missing' }] }
    socket.emit({ type: 'commandReceipt', requestId: command.requestId, status: 'completed', receipt: {
      commandId: context.commandId, scopeId: '01800000-0000-4000-8000-000000000001',
      outcome: { ok: false, code: 'creation_requires_adjustment', error: 'Adjust card sources', creationAdjustment },
    } })
    await expect(creation).rejects.toMatchObject({ code: 'creation_requires_adjustment', creationAdjustment })
    expect(transport.recoveringCommands).toBe(false)
    transport.destroy()
  })

  it('settles creation only after its new snapshot and durable receipt instead of an earlier room payload', async () => {
    const { WsGameTransport } = await import('../gameTransport')
    const transport = new WsGameTransport('ws://test', undefined, undefined, { route: false })
    await transport.connect()
    const socket = FakeWebSocket.instances[0]!
    socket.emit({ ...buildEnvelope('old', 4), roomId: 'completed-old' })
    const creation = transport.createRoom({ sourceGameContextId: 'completed-old' })
    let settled = false
    void creation.then(() => { settled = true }, () => { settled = true })
    const command = socket.sent.at(-1)!
    socket.emit({ ...buildEnvelope(String(command.requestId), 0), roomId: 'fresh-solo' })
    await Promise.resolve()
    expect(settled).toBe(false)
    const context = command.commandContext
    if (!context || typeof context !== 'object' || !('commandId' in context)) throw new Error('Expected identified command')
    socket.emit({ type: 'commandReceipt', status: 'completed', receipt: {
      commandId: context.commandId, scopeId: '01800000-0000-4000-8000-000000000001',
      outcome: { ok: true, roomId: 'fresh-solo', roomVersion: 0, stepNo: 0 },
    } })
    await expect(creation).resolves.toBeUndefined()
    expect(transport.roomId).toBe('fresh-solo')
    expect(transport.recoveringCommands).toBe(false)
    transport.destroy()
  })

  it('keeps proposal queries out of the write journal so repeated refreshes do not block voting', async () => {
    const { WsGameTransport } = await import('../gameTransport')
    const transport = new WsGameTransport('ws://test', undefined, undefined, { route: false })
    await transport.connect()
    const socket = FakeWebSocket.instances[0]!
    socket.emit(buildEnvelope('initial', 4))
    for (let index = 0; index < 40; index++) transport.sendRoomCommand('getGameEndProposal')
    transport.sendRoomCommand('proposeGameEnd', { intent: 'end' })
    expect(socket.sent.filter(command => command.type === 'getGameEndProposal')).toHaveLength(40)
    expect(socket.sent.filter(command => command.type === 'getGameEndProposal').every(command => command.commandContext === undefined)).toBe(true)
    expect(socket.sent.at(-1)).toMatchObject({ type: 'proposeGameEnd', commandContext: expect.any(Object) })
    transport.destroy()
  })

  it('correlates read-only fence quotes and rejects replies after a newer snapshot', async () => {
    const { WsGameTransport } = await import('../gameTransport')
    const transport = new WsGameTransport('ws://test', undefined, undefined, { route: false })
    await transport.connect()
    const socket = FakeWebSocket.instances[0]!
    socket.emit(buildEnvelope('initial', 4))
    const quote = { requestKey: 'fence-1', woodCost: 3, affordable: true, valid: true, error: null }
    const first = transport.quoteFenceSelection(0, 'fence-1', { edges: ['H-0-0'] })
    const sent = socket.sent.at(-1)!
    expect(sent).toMatchObject({ type: 'quoteFenceSelection', expectedVersion: 4, requestKey: 'fence-1' })
    expect(sent.commandContext).toBeUndefined()
    socket.emit({ type: 'fenceSelectionQuote', requestId: sent.requestId, roomId: 'room-1', version: 4, quote })
    await expect(first).resolves.toEqual(quote)
    const second = transport.quoteFenceSelection(0, 'fence-1', { edges: ['H-0-0'] })
    const secondRequest = socket.sent.at(-1)!
    socket.emit(buildEnvelope('next', 5))
    socket.emit({ type: 'fenceSelectionQuote', requestId: secondRequest.requestId, roomId: 'room-1', version: 4, quote })
    await expect(second).rejects.toThrow('Fence quote is stale')
    transport.destroy()
  })

  it('accepts only private replies for the requested seat and version, including the final committed draw', async () => {
    const { WsGameTransport } = await import('../gameTransport')
    const transport = new WsGameTransport('ws://test', 'room-1', 0, { route: false })
    try {
      await transport.connect()
      const socket = FakeWebSocket.instances[0]!
      const real = buildEnvelope('initial', 4)
      socket.emit(real)
      const event = { type: 'outcomeRehearsalUpdate', roomId: real.roomId, version: real.version, playerIndex: 0 }
      const active = { status: 'active', id: 'run', position: 1, total: 3, candidate: 'D162_ClayFirer', response: real.payload }
      for (const mismatch of [{ playerIndex: 1 }, { roomId: 'other' }, { version: 3 }]) {
        const pending = transport.startOutcomeRehearsal(0, 'old-offer')
        socket.emit({ ...event, ...mismatch, requestId: socket.sent.at(-1)!.requestId, update: active })
        expect(await pending).toEqual({ status: 'rejected' })
      }
      const snapshots = vi.fn()
      transport.onSnapshot(snapshots)
      const final = transport.applyOutcomeRehearsalCommand(0, 'last-run', { type: 'choice', value: 'play' })
      const requestId = String(socket.sent.at(-1)!.requestId)
      socket.emit(buildEnvelope(requestId, 5))
      socket.emit({ ...event, requestId, version: 5, update: { status: 'completed' } })
      expect(await final).toEqual({ status: 'completed' })
      expect(snapshots).toHaveBeenCalledTimes(1)
      expect(snapshots.mock.calls[0]?.[0]?.historyLength).toBe(5)
    } finally { transport.destroy() }
  })

  it('sends request ids and only resolves the matching pending command', async () => {
    const { WsGameTransport } = await import('../gameTransport')
    const transport = new WsGameTransport('ws://test', undefined, undefined, { route: false })
    await transport.connect()

    const socket = FakeWebSocket.instances[0]!
    const firstPromise = transport.getState()
    const secondPromise = transport.undoAction()

    expect(socket.sent).toHaveLength(2)
    expect(socket.sent[0]?.requestId).toBeTypeOf('string')
    expect(socket.sent[1]?.requestId).toBeTypeOf('string')
    expect(socket.sent[0]?.requestId).not.toBe(socket.sent[1]?.requestId)

    let firstResolved = false
    firstPromise.then(() => {
      firstResolved = true
    })

    socket.emit(buildEnvelope(String(socket.sent[1]?.requestId), 2))
    await Promise.resolve()

    expect(firstResolved).toBe(false)
    await expect(secondPromise).resolves.toMatchObject({ historyLength: 2 })

    socket.emit(buildEnvelope(String(socket.sent[0]?.requestId), 1))
    await expect(firstPromise).resolves.toMatchObject({ historyLength: 2 })

    transport.destroy()
  })

  it('requests an unredacted snapshot for developer state saves', async () => {
    const { WsGameTransport } = await import('../gameTransport')
    const transport = new WsGameTransport('ws://test', undefined, undefined, { route: false })
    await transport.connect()

    const socket = FakeWebSocket.instances[0]!
    const pending = transport.getState({ unredacted: true })

    expect(socket.sent[0]).toMatchObject({ type: 'getState', unredacted: true })
    socket.emit(buildEnvelope(String(socket.sent[0]?.requestId), 1))
    await pending
    transport.destroy()
  })

  it('switches its room reference from each authoritative state envelope', async () => {
    const { WsGameTransport } = await import('../gameTransport')
    const transport = new WsGameTransport('ws://test', 'old-room', undefined, { route: false })
    const listener = vi.fn()
    transport.onSnapshot(listener)
    await transport.connect()

    const socket = FakeWebSocket.instances[0]!
    socket.emit(buildEnvelope('server-event', 1))

    expect(transport.roomId).toBe('room-1')
    expect(listener).toHaveBeenCalledWith(expect.any(Object), 'room-1')
    transport.destroy()
  })

  it('reports room persistence pause and resume events', async () => {
    const { WsGameTransport } = await import('../gameTransport')
    const transport = new WsGameTransport('ws://test', 'room-1', undefined, { route: false })
    await transport.connect()

    const socket = FakeWebSocket.instances[0]!
    socket.emit({ type: 'roomPersistencePaused', roomId: 'room-1' })
    const listener = vi.fn()
    transport.onPersistenceStatus(listener)
    socket.emit({ type: 'roomPersistenceResumed', roomId: 'room-1' })

    expect(listener.mock.calls).toEqual([[true], [false]])
    transport.destroy()
  })

  it('sends dedicated dev commands for setResources and setRound', async () => {
    const { WsGameTransport } = await import('../gameTransport')
    const transport = new WsGameTransport('ws://test', undefined, undefined, { route: false })
    await transport.connect()

    const socket = FakeWebSocket.instances[0]!
    const setResourcesPromise = transport.devSetResources(1, { wood: 7, clay: 3 })
    const setRoundPromise = transport.devSetRound(6)

    expect(socket.sent[0]).toMatchObject({
      type: 'devSetResources',
      playerIndex: 1,
      resources: { wood: 7, clay: 3 },
    })
    expect(socket.sent[1]).toMatchObject({
      type: 'devSetRound',
      round: 6,
    })

    socket.emit(buildEnvelope(String(socket.sent[0]?.requestId), 3))
    socket.emit(buildEnvelope(String(socket.sent[1]?.requestId), 4))

    await expect(setResourcesPromise).resolves.toMatchObject({ historyLength: 3 })
    await expect(setRoundPromise).resolves.toMatchObject({ historyLength: 4 })

    transport.destroy()
  })

  it('threads optional payload into choice msg', async () => {
    const { WsGameTransport } = await import('../gameTransport')
    const transport = new WsGameTransport('ws://test', undefined, undefined, { route: false })
    await transport.connect()

    const socket = FakeWebSocket.instances[0]!
    const ctx = { animal: 'sheep', count: 2 }
    const choicePromise = transport.resolveChoice(0, 'option-a', ctx)

    expect(socket.sent[0]).toMatchObject({
      type: 'choice',
      value: 'option-a',
      payload: ctx,
    })

    socket.emit(buildEnvelope(String(socket.sent[0]?.requestId), 9))
    await expect(choicePromise).resolves.toMatchObject({ historyLength: 9 })

    transport.destroy()
  })

  it('omits payload field when not provided in choice msg', async () => {
    const { WsGameTransport } = await import('../gameTransport')
    const transport = new WsGameTransport('ws://test', undefined, undefined, { route: false })
    await transport.connect()

    const socket = FakeWebSocket.instances[0]!
    const choicePromise = transport.resolveChoice(0, 'option-b')

    expect(socket.sent[0]).toMatchObject({
      type: 'choice',
      value: 'option-b',
    })
    expect(socket.sent[0]?.payload).toBeUndefined()

    socket.emit(buildEnvelope(String(socket.sent[0]?.requestId), 10))
    await expect(choicePromise).resolves.toMatchObject({ historyLength: 10 })

    transport.destroy()
  })

  it('sends draftSubmit with playerId and pick payload', async () => {
    const { WsGameTransport } = await import('../gameTransport')
    const transport = new WsGameTransport('ws://test', undefined, undefined, { route: false })
    await transport.connect()

    const socket = FakeWebSocket.instances[0]!
    const pick = { opportunityKey: '0:1', occCardId: 'occ-12', minorCardId: 'min-34' }
    const submitPromise = transport.draftSubmit('p1', pick)

    expect(socket.sent[0]).toMatchObject({
      type: 'draftSubmit',
      playerId: 'p1',
      pick,
    })
    expect(socket.sent[0]?.requestId).toBeTypeOf('string')

    socket.emit(buildEnvelope(String(socket.sent[0]?.requestId), 5))
    await expect(submitPromise).resolves.toMatchObject({ historyLength: 5 })

    transport.destroy()
  })

  it('sends the complete solo hand selection as one command', async () => {
    const { WsGameTransport } = await import('../gameTransport')
    const transport = new WsGameTransport('ws://test', undefined, undefined, { route: false })
    await transport.connect()
    const socket = FakeWebSocket.instances[0]!
    const selection = { groups: [{ kind: 'occupation' as const, cardIds: ['o1', 'o2'] }, { kind: 'minor' as const, cardIds: ['m1'] }] }
    const submitted = transport.soloHandSubmit(0, selection)
    expect(socket.sent).toHaveLength(1)
    expect(socket.sent[0]).toMatchObject({ type: 'soloHandSubmit', playerIndex: 0, selection })
    socket.emit(buildEnvelope(String(socket.sent[0]?.requestId), 5))
    await expect(submitted).resolves.toMatchObject({ historyLength: 5 })
    transport.destroy()
  })

  it('sends parentSubmit with playerIndex and selection payload', async () => {
    const { WsGameTransport } = await import('../gameTransport')
    const transport = new WsGameTransport('ws://test', undefined, undefined, { route: false })
    await transport.connect()

    const socket = FakeWebSocket.instances[0]!
    const selection = { mother: 'PR01', father: 'PS01' } as const
    const submitPromise = transport.parentSubmit(0, selection)

    expect(socket.sent[0]).toMatchObject({
      type: 'parentSubmit',
      playerIndex: 0,
      selection,
    })
    expect(socket.sent[0]?.requestId).toBeTypeOf('string')

    socket.emit(buildEnvelope(String(socket.sent[0]?.requestId), 6))
    await expect(submitPromise).resolves.toMatchObject({ historyLength: 6 })

    transport.destroy()
  })

  it('sends ordinaryDrawKeep with playerIndex, choiceId, and keepCardId', async () => {
    const { WsGameTransport } = await import('../gameTransport')
    const transport = new WsGameTransport('ws://test', undefined, undefined, { route: false })
    await transport.connect()

    const socket = FakeWebSocket.instances[0]!
    const keepPromise = transport.ordinaryDrawKeep(1, 'ordinary-card-draw-7', 'minor-a')

    expect(socket.sent[0]).toMatchObject({
      type: 'ordinaryDrawKeep',
      playerIndex: 1,
      choiceId: 'ordinary-card-draw-7',
      keepCardId: 'minor-a',
    })
    expect(socket.sent[0]?.requestId).toBeTypeOf('string')

    socket.emit(buildEnvelope(String(socket.sent[0]?.requestId), 11))
    await expect(keepPromise).resolves.toMatchObject({ historyLength: 11 })

    transport.destroy()
  })

  it('sends Farmers of the Moor special actions as dedicated specialAction commands', async () => {
    const { WsGameTransport } = await import('../gameTransport')
    const transport = new WsGameTransport('ws://test', undefined, undefined, { route: false })
    await transport.connect()

    const socket = FakeWebSocket.instances[0]!
    const payload = { tile: { row: 1, col: 2 } }
    const specialActionPromise = transport.takeSpecialAction(
      0,
      'moor-special-cut-peat',
      'cut-peat',
      payload,
    )

    expect(socket.sent[0]).toMatchObject({
      type: 'specialAction',
      cardId: 'moor-special-cut-peat',
      actionId: 'cut-peat',
      payload,
    })
    expect(socket.sent[0]).not.toMatchObject({ type: 'action' })
    expect(socket.sent[0]?.requestId).toBeTypeOf('string')

    socket.emit(buildEnvelope(String(socket.sent[0]?.requestId), 13))
    await expect(specialActionPromise).resolves.toMatchObject({ historyLength: 13 })

    transport.destroy()
  })
})

describe('HttpGameTransport parentSubmit', () => {
  it('POSTs to /api/game/parent-submit with playerIndex and selection', async () => {
    const fakePayload = {
      state: serializeState(createInitialState(42), emptyCtx()),
      pending: { type: 'none' },
      interaction: { stateId: 'idle', allowedCommands: [], anytimeActions: [] },
      scores: null,
      historyLength: 9,
      hasActionStartSnapshot: false,
      ok: true,
    }
    const calls: Array<{ url: string; init: RequestInit | undefined }> = []
    const fakeFetch = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, init })
      return {
        ok: true,
        json: async () => fakePayload,
      } as unknown as Response
    })
    vi.stubGlobal('window', { location: { hostname: 'localhost' } })
    vi.stubGlobal('fetch', fakeFetch)
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
    })

    try {
      const { HttpGameTransport } = await import('../gameTransport')
      const transport = new HttpGameTransport()
      const selection = { mother: 'PR02', father: 'PS02' } as const
      const payload = await transport.parentSubmit(1, selection)

      expect(calls).toHaveLength(1)
      expect(calls[0]?.url).toMatch(/\/api\/game\/parent-submit$/)
      expect(calls[0]?.init?.method).toBe('POST')
      const body = JSON.parse(String(calls[0]?.init?.body)) as unknown
      expect(body).toEqual({ playerIndex: 1, selection })
      expect(payload).toEqual(fakePayload)

      transport.destroy()
    } finally {
      vi.unstubAllGlobals()
      vi.resetModules()
    }
  })
})

describe('HttpGameTransport ordinaryDrawKeep', () => {
  it('POSTs to /api/game/ordinary-draw/keep with playerIndex, choiceId, and keepCardId', async () => {
    const fakePayload = {
      state: serializeState(createInitialState(42), emptyCtx()),
      pending: { type: 'none' },
      interaction: { stateId: 'idle', allowedCommands: [], anytimeActions: [] },
      scores: null,
      historyLength: 12,
      hasActionStartSnapshot: false,
      ok: true,
    }
    const calls: Array<{ url: string; init: RequestInit | undefined }> = []
    const fakeFetch = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, init })
      return {
        ok: true,
        json: async () => fakePayload,
      } as unknown as Response
    })
    vi.stubGlobal('window', { location: { hostname: 'localhost' } })
    vi.stubGlobal('fetch', fakeFetch)
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
    })

    try {
      const { HttpGameTransport } = await import('../gameTransport')
      const transport = new HttpGameTransport()
      const payload = await transport.ordinaryDrawKeep(0, 'ordinary-card-draw-2', 'occ-a')

      expect(calls).toHaveLength(1)
      expect(calls[0]?.url).toMatch(/\/api\/game\/ordinary-draw\/keep$/)
      expect(calls[0]?.init?.method).toBe('POST')
      const body = JSON.parse(String(calls[0]?.init?.body)) as unknown
      expect(body).toEqual({ playerIndex: 0, choiceId: 'ordinary-card-draw-2', keepCardId: 'occ-a' })
      expect(payload).toEqual(fakePayload)

      transport.destroy()
    } finally {
      vi.unstubAllGlobals()
      vi.resetModules()
    }
  })
})

describe('HttpGameTransport draftSubmit', () => {
  it('POSTs to /api/game/draft-submit with playerId and pick', async () => {
    const fakePayload = {
      state: serializeState(createInitialState(42), emptyCtx()),
      pending: { type: 'none' },
      interaction: { stateId: 'idle', allowedCommands: [], anytimeActions: [] },
      scores: null,
      historyLength: 7,
      hasActionStartSnapshot: false,
      ok: true,
    }
    const calls: Array<{ url: string; init: RequestInit | undefined }> = []
    const fakeFetch = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, init })
      return {
        ok: true,
        json: async () => fakePayload,
      } as unknown as Response
    })
    vi.stubGlobal('window', { location: { hostname: 'localhost' } })
    vi.stubGlobal('fetch', fakeFetch)
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
    })

    try {
      const { HttpGameTransport } = await import('../gameTransport')
      const transport = new HttpGameTransport()
      const pick = { opportunityKey: '0:1', occCardId: 'occ-99', minorCardId: 'min-11' }
      const payload = await transport.draftSubmit('p2', pick)

      expect(calls).toHaveLength(1)
      expect(calls[0]?.url).toMatch(/\/api\/game\/draft-submit$/)
      expect(calls[0]?.init?.method).toBe('POST')
      const body = JSON.parse(String(calls[0]?.init?.body)) as unknown
      expect(body).toEqual({ playerId: 'p2', pick })
      expect(payload).toEqual(fakePayload)

      transport.destroy()
    } finally {
      vi.unstubAllGlobals()
      vi.resetModules()
    }
  })
})

describe('HttpGameTransport resolveChoice', () => {
  it('POSTs to /api/game/choice with playerIndex, value and optional payload', async () => {
    const fakePayload = {
      state: serializeState(createInitialState(42), emptyCtx()),
      pending: { type: 'none' },
      interaction: { stateId: 'idle', allowedCommands: [], anytimeActions: [] },
      scores: null,
      historyLength: 8,
      hasActionStartSnapshot: false,
      ok: true,
    }
    const calls: Array<{ url: string; init: RequestInit | undefined }> = []
    const fakeFetch = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, init })
      return {
        ok: true,
        json: async () => fakePayload,
      } as unknown as Response
    })
    vi.stubGlobal('window', { location: { hostname: 'localhost' } })
    vi.stubGlobal('fetch', fakeFetch)
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
    })

    try {
      const { HttpGameTransport } = await import('../gameTransport')
      const transport = new HttpGameTransport()

      const ctx = { animal: 'cattle', count: 1 }
      await transport.resolveChoice(0, 'opt-x', ctx)
      expect(calls).toHaveLength(1)
      expect(calls[0]?.url).toMatch(/\/api\/game\/choice$/)
      expect(calls[0]?.init?.method).toBe('POST')
      const bodyWithPayload = JSON.parse(String(calls[0]?.init?.body)) as unknown
      expect(bodyWithPayload).toEqual({ playerIndex: 0, value: 'opt-x', payload: ctx })

      await transport.resolveChoice(1, 'opt-y')
      expect(calls).toHaveLength(2)
      const bodyWithoutPayload = JSON.parse(String(calls[1]?.init?.body)) as Record<string, unknown>
      expect(bodyWithoutPayload).toMatchObject({ playerIndex: 1, value: 'opt-y' })
      expect(bodyWithoutPayload.payload).toBeUndefined()

      transport.destroy()
    } finally {
      vi.unstubAllGlobals()
      vi.resetModules()
    }
  })
})
