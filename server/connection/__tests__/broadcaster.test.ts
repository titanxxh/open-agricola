import { describe, expect, it, vi } from 'vitest'
import { Broadcaster } from '../broadcaster.ts'
import { GameSession } from '../../game/authoritative-session.ts'
import type { Room } from '../../game/room.ts'
import WebSocket from 'ws'
import { addRoomSpectator } from '../../game/room-spectators'
import * as serialization from '../../../shared/session/serialization'

const makeFakeWs = () => {
  const sent: string[] = []
  return {
    OPEN: 1,
    readyState: 1,
    send: (data: string) => { sent.push(data) },
    close: vi.fn(),
    sent,
  }
}

const makeRoom = (id: string, playerCount = 2): Room => {
  const session = new GameSession(961, undefined, { playerCount: 2 })
  const players = Array.from({ length: playerCount }, (_, i) => ({
    ws: makeFakeWs() as never,
    playerIndex: i,
    name: `p${i}`,
    userId: `u${i}`,
  }))
  return { id, session, players, maxPlayers: playerCount, version: 0, status: 'playing' }
}

describe('Broadcaster.broadcastCommitted', () => {
  it('reuses a projected history only for a negotiated socket and a continuous sequence of versions', () => {
    const room = makeRoom('negotiated')
    const b = new Broadcaster()
    const [seat, other] = room.players
    const packets = (seat!.ws as unknown as ReturnType<typeof makeFakeWs>).sent
    const raw = (other!.ws as unknown as ReturnType<typeof makeFakeWs>).sent
    const spectator = makeFakeWs()
    const legacySpectator = makeFakeWs()
    addRoomSpectator(room, spectator as never)
    addRoomSpectator(room, legacySpectator as never)
    b.declareClientCapabilities(seat!.ws, ['history-reuse-v1'])
    b.declareClientCapabilities(other!.ws, ['unknown'])
    b.declareClientCapabilities(spectator as never, ['history-reuse-v1'])
    const response = room.session.getState()
    const publish = (version: number, cause: 'action' | 'undo' = 'action') => {
      room.version = version
      b.broadcastCommitted(room, response, cause, 'req')
      return JSON.parse(packets.at(-1)!)
    }
    try {
      const first = publish(1)
      expect(first.sync).toBe('snapshot')
      const second = publish(2)
      expect(second).toMatchObject({ sync: 'history-reference', baseVersion: 1, version: 2, requestId: 'req',
        branchId: first.payload.historyWindow.branchId })
      expect(second.payload).not.toHaveProperty('historyWindow')
      for (const key of ['log', 'events', 'publicEventArchive']) expect(second.payload.state).not.toHaveProperty(key)
      expect(JSON.parse(raw.at(-1)!).sync).toBe('snapshot')
      expect(JSON.parse(legacySpectator.sent.at(-1)!).sync).toBe('snapshot')
      const watch = JSON.parse(spectator.sent.at(-1)!)
      expect(watch.sync).toBe('history-reference')
      expect(watch.branchId).not.toBe(second.branchId)
      expect(publish(3).baseVersion).toBe(2)
      expect(publish(5).sync).toBe('snapshot')
      expect(publish(5).sync).toBe('snapshot')
      expect(publish(6, 'undo').sync).toBe('snapshot')
      seat!.name = 'Renamed'
      expect(publish(7).sync).toBe('snapshot')
      room.seatOwners = [{ playerIndex: 1, userId: seat!.userId! }]
      expect(publish(8).sync).toBe('snapshot')
      expect(publish(9).sync).toBe('history-reference')
      b.sendStateTo(seat!.ws, room, response)
      expect(JSON.parse(packets.at(-1)!).sync).toBe('snapshot')
      expect(publish(10).sync).toBe('snapshot')
      b.declareClientCapabilities(seat!.ws, [])
      expect(publish(11).sync).toBe('snapshot')
      b.declareClientCapabilities(seat!.ws, ['history-reuse-v1'])
      expect(publish(12).sync).toBe('snapshot')
      const next = room.session.takeAction(0, 'day-laborer')
      expect(next.ok).toBe(true)
      b.broadcastCommitted({ ...room, version: 13 }, next, 'action')
      const changed = JSON.parse(packets.at(-1)!)
      expect(changed.sync).toBe('snapshot')
      expect(changed.payload.historyWindow.projectionHeads).not.toEqual(first.payload.historyWindow.projectionHeads)
    } finally { room.session.dispose() }
  })

  it('does not advance the history baseline for a failed delivery or a different room', () => {
    const room = makeRoom('a')
    const b = new Broadcaster()
    const ws = room.players[0]!.ws
    const socket = ws as unknown as ReturnType<typeof makeFakeWs>
    b.declareClientCapabilities(ws, ['history-reuse-v1'])
    try {
      const state = room.session.getState()
      const send = (version: number, id = 'a') => {
        b.broadcastCommitted({ ...room, id, version }, state, 'action')
        return JSON.parse(socket.sent.at(-1)!).sync
      }
      expect(send(1)).toBe('snapshot')
      vi.spyOn(socket, 'send').mockImplementationOnce(() => { throw new Error('connection interrupted') })
      expect(() => send(2)).toThrow('connection interrupted')
      expect(send(3)).toBe('snapshot')
      expect(send(4)).toBe('history-reference')
      expect(send(5, 'b')).toBe('snapshot')
    } finally { room.session.dispose() }
  })

  it('serializes each state once per publication and keeps requester data and spectator permissions separate', () => {
    const room = makeRoom('r1')
    const b = new Broadcaster()
    const [first, second] = room.players.map(seat => seat.ws as unknown as ReturnType<typeof makeFakeWs>)
    const spectator = makeFakeWs()
    addRoomSpectator(room, spectator as never)
    const response = room.session.getState()
    response.privateEvents = [{ schemaVersion: 1, type: 'private.handChanged', recipientPlayerId: 'p1',
      cardIds: ['A075_HouseExtension'], cardType: 'minor', reason: 'dev-draw-card' }]
    const requester = { ws: room.players[0]!.ws, response: { ...response, ok: false, error: 'only for requester' } }
    const serialize = vi.spyOn(serialization, 'serializeState')
    try {
      b.broadcastCommitted(room, response, 'action', 'req', requester)
      expect(serialize).toHaveBeenCalledTimes(1)
      const owner = JSON.parse(first!.sent[0]!)
      expect(owner).toMatchObject({ requestId: 'req', payload: { error: 'only for requester', privateEvents: response.privateEvents } })
      for (const ws of [second!, spectator]) {
        const other = JSON.parse(ws.sent[0]!)
        expect(other.requestId).toBeUndefined()
        expect(other.payload.error).toBeUndefined()
        expect(other.payload.privateEvents).toBeUndefined()
        expect(other.payload.historyWindow.branchId).not.toBe(owner.payload.historyWindow.branchId)
      }
      expect(JSON.parse(spectator.sent[0]!).payload.interaction.allowedCommands).toEqual([])

      const round = response.state.round
      requester.response.state = { ...response.state, round: round + 1 }
      b.broadcastCommitted(room, response, 'action', 'next', requester)
      expect(serialize).toHaveBeenCalledTimes(3)
      expect(JSON.parse(first!.sent[1]!).payload.state.round).toBe(round + 1)
      expect(JSON.parse(second!.sent[1]!).payload.state.round).toBe(round)
      expect(JSON.parse(spectator.sent[1]!).payload.state.round).toBe(round)
    } finally {
      serialize.mockRestore()
      room.session.dispose()
    }
  })

  it('publishes the committed version and separate player perspectives', () => {
    const b = new Broadcaster()
    const room = makeRoom('r1')
    room.version = 12
    const response = room.session.getState()
    b.broadcastCommitted(room, response, 'action', 'request')
    expect(room.version).toBe(12)
    for (const seat of room.players) {
      const ws = seat.ws as unknown as ReturnType<typeof makeFakeWs>
      expect(ws.sent).toHaveLength(1)
      const event = JSON.parse(ws.sent[0]!)
      expect(event).toMatchObject({ type: 'stateUpdate', version: 12, roomId: 'r1', requestId: 'request' })
      const other = 1 - seat.playerIndex
      expect(event.payload.state.players[other].minorHand).not.toEqual(response.state.players[other]!.minorHand)
    }
  })
})

describe('Broadcaster.sendStateTo / broadcastEvent / sendTo', () => {
  it('delivers public presence events to spectators without waiting for a game snapshot', () => {
    const b = new Broadcaster()
    const room = makeRoom('presence')
    const spectator = new WebSocket(null, undefined, {})
    vi.spyOn(spectator, 'readyState', 'get').mockReturnValue(WebSocket.OPEN)
    const send = vi.spyOn(spectator, 'send').mockImplementation(() => undefined)
    addRoomSpectator(room, spectator)

    b.broadcastEvent(room, { type: 'playerDisconnected', playerIndex: 1 })
    b.broadcastEvent(room, { type: 'playerJoined', playerIndex: 1, name: 'Player 2', playerCount: 2, maxPlayers: 2 })

    expect(send.mock.calls.map(([message]) => JSON.parse(String(message)))).toEqual([
      { type: 'playerDisconnected', playerIndex: 1 },
      { type: 'playerJoined', playerIndex: 1, name: 'Player 2', playerCount: 2, maxPlayers: 2 },
    ])
    expect(room.version).toBe(0)
  })

  it('sendStateTo sends a single envelope with cause=reconnect', () => {
    const b = new Broadcaster()
    const room = makeRoom('r1')
    const seat = room.players[0]!
    const resp = room.session.withCtx(() => room.session.getState())
    b.sendStateTo(seat.ws, room, resp, 'req-x')
    const ws = seat.ws as unknown as ReturnType<typeof makeFakeWs>
    expect(ws.sent).toHaveLength(1)
    const env = JSON.parse(ws.sent[0]!)
    expect(env.cause).toBe('reconnect')
    expect(env.requestId).toBe('req-x')
  })

  it('broadcastEvent sends to all open sockets', () => {
    const b = new Broadcaster()
    const room = makeRoom('r1')
    b.broadcastEvent(room, { type: 'gameStarted' })
    for (const seat of room.players) {
      const ws = seat.ws as unknown as ReturnType<typeof makeFakeWs>
      expect(ws.sent.map((s) => JSON.parse(s).type)).toContain('gameStarted')
    }
  })

  it('sendTo skips closed sockets', () => {
    const b = new Broadcaster()
    const ws = makeFakeWs()
    ws.readyState = 3
    b.sendTo(ws as never, { type: 'gameStarted' })
    expect(ws.sent).toEqual([])
  })
})
