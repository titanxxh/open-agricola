// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { GameSyncPayload } from '../../../shared/contract/protocol/game'
import { EngineStack } from '../../../shared/engine'
import { createInitialState } from '../../../shared/session/state-bootstrap'
import { serializeState } from '../../../shared/session/serialization'
import { AuthProvider } from '../../contexts/AuthProvider'
import { useAuth } from '../../contexts/AuthContext'
import { LocaleProvider } from '../../contexts/LocaleProvider'
import { GameContainerApi } from '../GameContainerApi'

const playingPayload = (round: number): GameSyncPayload => {
  const state = createInitialState(42)
  state.round = round
  return {
    state: serializeState(state, { engineStack: new EngineStack() }),
    interaction: {
      stateId: 'idle',
      allowedCommands: ['takeAction'],
      anytimeActions: [],
    },
    scores: null,
    historyLength: 0,
    hasActionStartSnapshot: false,
    ok: true,
  }
}

class WaitingRoomWebSocket {
  static readonly OPEN = 1
  static sent: Array<Record<string, unknown>> = []
  static joinStatus: 'waiting' | 'playing' = 'waiting'
  static joinedPlayerIndex = 0
  static respondToGetState = true
  static statePayload = playingPayload(1)
  static latest: WaitingRoomWebSocket | null = null
  readonly readyState = WaitingRoomWebSocket.OPEN
  onopen: ((event: Event) => void) | null = null
  onerror: ((event: Event) => void) | null = null
  onclose: ((event: Event) => void) | null = null
  onmessage: ((event: MessageEvent) => void) | null = null
  private readonly messageListeners = new Set<(event: MessageEvent) => void>()

  constructor(_url: string) {
    WaitingRoomWebSocket.latest = this
    queueMicrotask(() => this.onopen?.(new Event('open')))
  }

  static emit(message: Record<string, unknown>) {
    const socket = WaitingRoomWebSocket.latest
    if (!socket) throw new Error('WebSocket not connected')
    const event = new MessageEvent('message', {
      data: JSON.stringify(message),
    })
    socket.onmessage?.(event)
    socket.messageListeners.forEach(listener => listener(event))
  }

  addEventListener(type: string, listener: (event: MessageEvent) => void) {
    if (type === 'message') this.messageListeners.add(listener)
  }

  removeEventListener(type: string, listener: (event: MessageEvent) => void) {
    if (type === 'message') this.messageListeners.delete(listener)
  }

  send(raw: string) {
    const message = JSON.parse(raw) as Record<string, unknown>
    if (message.type === 'getCommandScope') {
      queueMicrotask(() => {
        const event = new MessageEvent('message', { data: JSON.stringify({ type: 'commandScope',
          scope: { scopeId: '01800000-0000-4000-8000-000000000001', expiresAt: Date.now() + 86400000 } }) })
        this.onmessage?.(event)
        this.messageListeners.forEach(listener => listener(event))
      })
      return
    }
    WaitingRoomWebSocket.sent.push(message)
    if (message.type === 'joinRoom') {
      queueMicrotask(() => {
        const playing = WaitingRoomWebSocket.joinStatus === 'playing'
        WaitingRoomWebSocket.emit({
          type: 'roomJoined',
          roomId: 'room-1',
          playerIndex: WaitingRoomWebSocket.joinedPlayerIndex,
          status: WaitingRoomWebSocket.joinStatus,
          players: playing
            ? [{ playerIndex: 0, name: 'Host', connected: true }, { playerIndex: 1, name: 'Guest', connected: true }]
            : [{ playerIndex: 0, name: 'Host', connected: true }],
          maxPlayers: playing ? 2 : 4,
          playerColors: playing ? ['red', 'blue'] : ['red', 'blue', 'black', 'yellow'],
        })
        if (playing) WaitingRoomWebSocket.emit({ type: 'stateUpdate', roomId: 'room-1', version: 1, sync: 'snapshot', cause: 'reconnect', payload: WaitingRoomWebSocket.statePayload, emittedAt: Date.now() })
      })
      return
    }
    if (message.type === 'getState') {
      if (!WaitingRoomWebSocket.respondToGetState) return
      queueMicrotask(() => {
        WaitingRoomWebSocket.emit({
          type: 'stateUpdate',
          roomId: 'room-1',
          version: 1,
          sync: 'snapshot',
          cause: 'reconnect',
          requestId: message.requestId,
          payload: WaitingRoomWebSocket.statePayload,
          emittedAt: Date.now(),
        })
      })
      return
    }
    if (message.type !== 'createRoom') return
    queueMicrotask(() => {
      const event = new MessageEvent('message', {
        data: JSON.stringify({ type: 'roomCreated', roomId: 'room-1', playerIndex: 0, maxPlayers: 2, playerColors: ['red', 'blue'] }),
      })
      this.onmessage?.(event)
      this.messageListeners.forEach(listener => listener(event))
    })
  }

  close() {
    this.onclose?.(new Event('close'))
  }
}

class JoinErrorWebSocket {
  static readonly OPEN = 1
  static errorMessage: Record<string, unknown> = {}
  readonly readyState = JoinErrorWebSocket.OPEN
  onopen: ((event: Event) => void) | null = null
  onerror: ((event: Event) => void) | null = null
  onclose: ((event: Event) => void) | null = null
  onmessage: ((event: MessageEvent) => void) | null = null
  private readonly messageListeners = new Set<(event: MessageEvent) => void>()

  constructor(_url: string) {
    queueMicrotask(() => this.onopen?.(new Event('open')))
  }

  addEventListener(type: string, listener: (event: MessageEvent) => void) {
    if (type === 'message') this.messageListeners.add(listener)
  }

  removeEventListener(type: string, listener: (event: MessageEvent) => void) {
    if (type === 'message') this.messageListeners.delete(listener)
  }

  send(raw: string) {
    const message = JSON.parse(raw) as Record<string, unknown>
    if (message.type === 'getCommandScope') {
      queueMicrotask(() => {
        const event = new MessageEvent('message', { data: JSON.stringify({ type: 'commandScope',
          scope: { scopeId: '01800000-0000-4000-8000-000000000001', expiresAt: Date.now() + 86400000 } }) })
        this.onmessage?.(event)
        this.messageListeners.forEach(listener => listener(event))
      })
      return
    }
    if (message.type !== 'joinRoom') return
    queueMicrotask(() => {
      const event = new MessageEvent('message', {
        data: JSON.stringify(JoinErrorWebSocket.errorMessage),
      })
      this.onmessage?.(event)
      this.messageListeners.forEach(listener => listener(event))
    })
  }

  close() {
    this.onclose?.(new Event('close'))
  }
}

class FailingWebSocket {
  static readonly OPEN = 1
  readonly readyState = 0
  onopen: ((event: Event) => void) | null = null
  onerror: ((event: Event) => void) | null = null
  onclose: ((event: Event) => void) | null = null
  onmessage: ((event: MessageEvent) => void) | null = null

  constructor(_url: string) {
    queueMicrotask(() => this.onerror?.(new Event('error')))
  }

  addEventListener() {}
  removeEventListener() {}
  send() {}
  close() {}
}

function AuthenticatedGame() {
  const { loading } = useAuth()
  return loading ? null : <GameContainerApi />
}

afterEach(() => {
  cleanup()
  window.localStorage.clear()
  window.sessionStorage.clear()
  window.history.replaceState(null, '', '/')
  WaitingRoomWebSocket.sent = []
  WaitingRoomWebSocket.joinStatus = 'waiting'
  WaitingRoomWebSocket.joinedPlayerIndex = 0
  WaitingRoomWebSocket.respondToGetState = true
  WaitingRoomWebSocket.statePayload = playingPayload(1)
  WaitingRoomWebSocket.latest = null
  JoinErrorWebSocket.errorMessage = {}
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined })
  vi.unstubAllGlobals()
})

describe('waiting room presentation', () => {
  it('keeps a full room on color selection until the final arrival confirms', async () => {
    window.localStorage.setItem('open-agricola-locale-v2', 'en')
    window.history.replaceState(null, '', '/?room=room-1')
    WaitingRoomWebSocket.joinedPlayerIndex = 1
    vi.stubGlobal('WebSocket', WaitingRoomWebSocket)
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      ok: true, wsPath: '/nodes/presentation-test/ws', user: { id: 'u2', username: 'guest', displayName: 'Guest' },
    }))))
    render(<LocaleProvider><AuthProvider><AuthenticatedGame /></AuthProvider></LocaleProvider>)
    await screen.findByRole('button', { name: 'Copy', exact: true })
    await act(async () => {
      WaitingRoomWebSocket.emit({ type: 'roomWaiting', roomId: 'room-1', maxPlayers: 2,
        players: [{ playerIndex: 0, name: 'Host', connected: true }, { playerIndex: 1, name: 'Guest', connected: true }],
        playerColors: ['red', 'green'], colorConfirmationPlayerIndex: 1 })
    })
    expect(document.querySelector('.game-layout')).toBeNull()
    expect(screen.getByRole('button', { name: 'Green', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'Confirm color and start', exact: true }))
    expect(WaitingRoomWebSocket.sent).toContainEqual(expect.objectContaining({ type: 'confirmPlayerColor' }))
    expect(document.querySelector('.game-layout')).toBeNull()
  })

  it('creates the room from a customCards URL without any consent round-trip', async () => {
    const confirm = vi.fn(() => false)
    window.localStorage.setItem('open-agricola-locale-v2', 'en')
    window.history.replaceState(
      null,
      '',
      '/?page=game&transport=ws&maxPlayers=2&customCards=card-1',
    )
    vi.stubGlobal('confirm', confirm)
    vi.stubGlobal('WebSocket', WaitingRoomWebSocket)
    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response(JSON.stringify({
        ok: true,
        wsPath: '/nodes/presentation-test/ws',
        user: { id: 'u1', username: 'host', displayName: 'Host' },
      })),
    ))

    render(
      <LocaleProvider>
        <AuthProvider>
          <AuthenticatedGame />
        </AuthProvider>
      </LocaleProvider>,
    )

    expect(await screen.findByRole('button', { name: 'Copy' })).toBeVisible()
    expect(confirm).not.toHaveBeenCalled()
    const createCommands = WaitingRoomWebSocket.sent.filter(({ type }) => type === 'createRoom')
    expect(createCommands).toHaveLength(1)
    expect(createCommands[0]).not.toHaveProperty('confirmReplayCardSnapshotPublic')
  })

  it('restores the authoritative waiting room after a refresh', async () => {
    window.localStorage.setItem('open-agricola-locale-v2', 'en')
    window.history.replaceState(null, '', '/?page=game&transport=ws&room=room-1')
    vi.stubGlobal('WebSocket', WaitingRoomWebSocket)
    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response(JSON.stringify({
        ok: true,
        wsPath: '/nodes/presentation-test/ws',
        user: { id: 'u1', username: 'host', displayName: 'Host' },
      })),
    ))

    render(
      <LocaleProvider>
        <AuthProvider>
          <AuthenticatedGame />
        </AuthProvider>
      </LocaleProvider>,
    )

    expect(await screen.findByText('1 / 4 players joined')).toBeVisible()
    expect(screen.getByText('Host')).toBeVisible()
    expect(WaitingRoomWebSocket.sent).not.toContainEqual(expect.objectContaining({
      type: 'getState',
    }))
  })

  it('returns an already-ready client to the waiting room after a reset', async () => {
    WaitingRoomWebSocket.joinStatus = 'playing'
    window.localStorage.setItem('open-agricola-locale-v2', 'en')
    window.history.replaceState(null, '', '/?page=game&transport=ws&room=room-1')
    vi.stubGlobal('ResizeObserver', class {
      observe() {}
      disconnect() {}
    })
    vi.stubGlobal('WebSocket', WaitingRoomWebSocket)
    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response(JSON.stringify({
        ok: true,
        wsPath: '/nodes/presentation-test/ws',
        user: { id: 'u1', username: 'host', displayName: 'Host' },
      })),
    ))

    render(
      <LocaleProvider>
        <AuthProvider>
          <AuthenticatedGame />
        </AuthProvider>
      </LocaleProvider>,
    )

    await waitFor(() => {
      expect(document.querySelector('.game-layout')).not.toBeNull()
    })

    act(() => {
      WaitingRoomWebSocket.emit({
        type: 'roomWaiting',
        roomId: 'room-2',
        players: [{ playerIndex: 0, name: 'Host', connected: true }],
        maxPlayers: 2,
        playerColors: ['red', 'blue'],
      })
    })

    expect(await screen.findByText('1 / 2 players joined')).toBeVisible()
    expect(screen.getByText('Host')).toBeVisible()
    expect(document.querySelector('.game-layout')).toBeNull()

    WaitingRoomWebSocket.respondToGetState = false
    act(() => {
      WaitingRoomWebSocket.emit({
        type: 'stateUpdate',
        roomId: 'room-2',
        version: 2,
        sync: 'snapshot',
        cause: 'reconnect',
        payload: playingPayload(2),
        emittedAt: Date.now(),
      })
      WaitingRoomWebSocket.emit({ type: 'gameStarted' })
    })

    await waitFor(() => {
      expect(document.querySelector('.header-round')).toHaveTextContent('R2/14')
    })
  })

  it('shows the interaction player in the header until ordinary work resumes', async () => {
    const payload = playingPayload(1)
    payload.state.currentPlayerIndex = 0
    Object.assign(payload.state.players[0]!, { name: 'xxh', nameIsDefault: false, color: 'yellow' })
    Object.assign(payload.state.players[1]!, { name: 'zero21', nameIsDefault: false, color: 'blue' })
    payload.interaction = {
      stateId: 'wait', playerIndex: 1, promptKey: 'ui.confirmPlayerSwitch',
      request: { kind: 'confirm-player-switch', fromPlayerIndex: 1, toPlayerIndex: 0 },
      allowedCommands: ['resolveChoice'], anytimeActions: [],
    }
    WaitingRoomWebSocket.joinStatus = 'playing'
    WaitingRoomWebSocket.statePayload = payload
    window.localStorage.setItem('open-agricola-locale-v2', 'en')
    window.history.replaceState(null, '', '/?room=room-1')
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
    vi.stubGlobal('WebSocket', WaitingRoomWebSocket)
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      ok: true, wsPath: '/nodes/presentation-test/ws',
      user: { id: 'u1', username: 'xxh', displayName: 'xxh' },
    }))))
    render(<LocaleProvider><AuthProvider><AuthenticatedGame /></AuthProvider></LocaleProvider>)

    expect(await screen.findByText('Waiting for zero21 to act')).toHaveClass('waiting-turn')
    expect(document.querySelector('.waiting-turn')).toHaveStyle({ backgroundColor: 'rgb(0, 0, 255)' })
    expect(screen.queryByRole('button', { name: 'Confirm switch' })).toBeNull()

    act(() => {
      WaitingRoomWebSocket.emit({
        type: 'stateUpdate', roomId: 'room-1', version: 2, sync: 'snapshot', cause: 'command',
        payload: { ...payload, interaction: { stateId: 'idle', allowedCommands: ['takeAction'], anytimeActions: [] } },
        emittedAt: Date.now(),
      })
    })
    await waitFor(() => expect(document.querySelector('.your-turn')).toBeVisible())
    expect(document.querySelector('.waiting-turn')).toBeNull()
  })

  it('lets the outgoing websocket seat confirm a switch during another player\'s turn', async () => {
    const user = userEvent.setup()
    const payload = playingPayload(7)
    payload.state.currentPlayerIndex = 0
    payload.interaction = {
      stateId: 'wait',
      playerIndex: 1,
      promptKey: 'ui.confirmPlayerSwitch',
      request: { kind: 'confirm-player-switch', fromPlayerIndex: 1, toPlayerIndex: 0 },
      allowedCommands: ['resolveChoice'],
      anytimeActions: [],
    }
    WaitingRoomWebSocket.joinStatus = 'playing'
    WaitingRoomWebSocket.statePayload = payload
    WaitingRoomWebSocket.joinedPlayerIndex = 1
    window.localStorage.setItem('open-agricola-locale-v2', 'en')
    window.history.replaceState(null, '', '/?room=room-1')
    vi.stubGlobal('ResizeObserver', class {
      observe() {}
      disconnect() {}
    })
    vi.stubGlobal('WebSocket', WaitingRoomWebSocket)
    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response(JSON.stringify({
        ok: true,
        wsPath: '/nodes/presentation-test/ws',
        user: { id: 'u1', username: 'host', displayName: 'Host' },
      })),
    ))

    render(
      <LocaleProvider>
        <AuthProvider>
          <AuthenticatedGame />
        </AuthProvider>
      </LocaleProvider>,
    )

    const confirm = await screen.findByRole('button', { name: 'Confirm switch' })
    expect(confirm).toBeEnabled()
    await user.click(confirm)
    expect(WaitingRoomWebSocket.sent).toContainEqual(expect.objectContaining({
      type: 'choice',
      value: 'confirm',
    }))
  })

  it('announces successful invitation-link copying', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn(async () => {})
    window.localStorage.setItem('open-agricola-locale-v2', 'en')
    window.history.replaceState(null, '', '/?page=game&transport=ws&maxPlayers=2')
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    vi.stubGlobal('WebSocket', WaitingRoomWebSocket)
    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response(JSON.stringify({
        ok: true,
        wsPath: '/nodes/presentation-test/ws',
        user: { id: 'u1', username: 'host', displayName: 'Host' },
      })),
    ))

    render(
      <LocaleProvider>
        <AuthProvider>
          <AuthenticatedGame />
        </AuthProvider>
      </LocaleProvider>,
    )

    await user.click(await screen.findByRole('button', { name: 'Copy' }))

    expect(writeText).toHaveBeenCalledWith('http://localhost:3000/?room=room-1')
    expect(await screen.findByRole('status')).toHaveTextContent('Invite link copied.')
  })

  it('announces invitation-link copy failures', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn(async () => { throw new Error('clipboard denied') })
    window.localStorage.setItem('open-agricola-locale-v2', 'en')
    window.history.replaceState(null, '', '/?page=game&transport=ws&maxPlayers=2')
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    vi.stubGlobal('WebSocket', WaitingRoomWebSocket)
    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response(JSON.stringify({
        ok: true,
        wsPath: '/nodes/presentation-test/ws',
        user: { id: 'u1', username: 'host', displayName: 'Host' },
      })),
    ))

    render(
      <LocaleProvider>
        <AuthProvider>
          <AuthenticatedGame />
        </AuthProvider>
      </LocaleProvider>,
    )

    await user.click(await screen.findByRole('button', { name: 'Copy' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not copy the invite link. Copy it manually and try again.',
    )
  })

  it('offers a lobby exit instead of retry when the game context changed', async () => {
    const user = userEvent.setup()
    JoinErrorWebSocket.errorMessage = {
      type: 'error',
      error: 'game context changed',
      code: 'context_changed',
      lifecycle: 'archived',
    }
    window.localStorage.setItem('open-agricola-locale-v2', 'en')
    window.history.replaceState(null, '', '/?page=game&transport=ws&room=room-stale')
    vi.stubGlobal('WebSocket', JoinErrorWebSocket)
    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response(JSON.stringify({
        ok: true,
        wsPath: '/nodes/presentation-test/ws',
        user: { id: 'u1', username: 'host', displayName: 'Host' },
      })),
    ))

    render(
      <LocaleProvider>
        <AuthProvider>
          <AuthenticatedGame />
        </AuthProvider>
      </LocaleProvider>,
    )

    expect(await screen.findByRole('alert')).toHaveTextContent('game context changed')
    const lobbyButton = screen.getByRole('button', { name: 'Back to Lobby' })
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull()

    await user.click(lobbyButton)

    expect(window.location.search).toBe('')
  })

  it('keeps the retry action for errors without a context code', async () => {
    JoinErrorWebSocket.errorMessage = { type: 'error', error: 'room not found' }
    window.localStorage.setItem('open-agricola-locale-v2', 'en')
    window.history.replaceState(null, '', '/?page=game&transport=ws&room=room-x')
    vi.stubGlobal('WebSocket', JoinErrorWebSocket)
    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response(JSON.stringify({
        ok: true,
        wsPath: '/nodes/presentation-test/ws',
        user: { id: 'u1', username: 'host', displayName: 'Host' },
      })),
    ))

    render(
      <LocaleProvider>
        <AuthProvider>
          <AuthenticatedGame />
        </AuthProvider>
      </LocaleProvider>,
    )

    expect(await screen.findByRole('alert')).toHaveTextContent('room not found')
    expect(screen.getByRole('button', { name: 'Retry' })).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Back to Lobby' })).toBeNull()
  })

  it.each([
    ['en', 'Could not connect to the game server. Check your network and try again.'],
    ['zh', '无法连接游戏服务器，请检查网络后重试。'],
  ] as const)('announces WebSocket network failures in %s', async (locale, message) => {
    window.localStorage.setItem('open-agricola-locale-v2', locale)
    window.history.replaceState(null, '', '/?page=game&transport=ws&maxPlayers=2')
    vi.stubGlobal('WebSocket', FailingWebSocket)
    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response(JSON.stringify({
        ok: true,
        wsPath: '/nodes/presentation-test/ws',
        user: { id: 'u1', username: 'host', displayName: 'Host' },
      })),
    ))

    render(
      <LocaleProvider>
        <AuthProvider>
          <AuthenticatedGame />
        </AuthProvider>
      </LocaleProvider>,
    )

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
  })
})
