// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LobbyPage } from '../LobbyPage'
import { setPage } from '../../utils/platform-page-url'
import { loadCardsManifest } from '../../services/card-meta'
import { cardsManifestFixture } from '../../__tests__/cards-manifest-fixture'
import { startRoomCreation } from '../../services/room-creation'
import { t } from '../../../shared/i18n'
import { exposedRevisedDeckIds } from '../../../shared/contract/fgh-decks'

vi.mock('../../services/room-creation', async importOriginal => ({
  ...await importOriginal<typeof import('../../services/room-creation')>(),
  startRoomCreation: vi.fn(async () => ({ roomId: 'created-room' })), resumePendingRoomCreation: () => null,
}))

const prereleaseClient = vi.hoisted(() => ({ enabled: false }))
vi.mock('../../services/prerelease-runtime', async importOriginal => {
  const actual = await importOriginal<typeof import('../../services/prerelease-runtime')>()
  return { ...actual, isPrereleaseClient: () => prereleaseClient.enabled || actual.isPrereleaseClient() }
})
const accountQualification = vi.hoisted(() => ({ betaAccess: false }))
const refreshSession = vi.hoisted(() => vi.fn())
const myRoomsResponse = vi.hoisted(() => ({ rooms: [] as unknown[] }))
const apiFetch = vi.hoisted(() => vi.fn(async (path: string) => new Response(JSON.stringify({
  ok: true, games: [], rooms: path === '/api/lobby/my-rooms' ? myRoomsResponse.rooms : [],
  protocolVersion: 1,
  entry: path === '/api/prerelease/entry' ? { kind: 'available', channel: 'prerelease', startUrl: 'https://pre.agricola.test/open-agricola/auth/start', returnTo: `${window.location.origin}/` } : undefined,
  players: [{ id: 'Guest_ID-2', username: 'guest', displayName: 'Guest' }],
}))))

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u1', username: 'host', displayName: 'Host', betaAccess: accountQualification.betaAccess },
    logout: vi.fn(),
    apiFetch,
    refreshSession,
  }),
}))

vi.mock('../../contexts/LocaleContext', async () => {
  const { t: message } = await import('../../../shared/i18n')
  const labels: Record<string, string> = {
    'prerelease.entry': 'Enter prerelease',
    'platform.lobbyTitle': 'Lobby',
    'platform.backToLobbyPlain': 'Back to Lobby',
    'platform.tabSettings': 'Settings',
    'platform.logout': 'Logout',
    'platform.startGame': 'Start Game',
    'platform.createMultiplayer': 'Create Multiplayer Game',
    'platform.localHotseat': 'Local Hotseat',
    'solo.entry': 'Solo game',
    'platform.selectPlayerCount': 'Select number of players',
    'platform.players2': '2 Players',
    'platform.players3': '3 Players',
    'platform.players4': '4 Players',
    'platform.players5': '5 Players',
    'platform.players6': '6 Players',
    'platform.draftModeLabel': 'Card draft',
    'platform.draftModeNone': 'Random hand',
    'platform.draftModeSimultaneous': 'Simultaneous draft',
    'platform.draftPoolSizeLabel': 'Draft packet size',
    'platform.draftPoolSizeOption': '{n} cards',
    'platform.cardEditionLabel': 'Card edition',
    'platform.cardEditionRevised': 'Revised',
    'platform.cardEditionClassic': 'Classic',
    'platform.classicDecksLabel': 'Classic decks',
    'platform.classicDeckCount': '{deck} · {occupations} occupations, {minors} minor improvements',
    'platform.classicPoolInsufficient': 'Decks {decks} cannot fill {players} hands: need {neededOccupations} occupations and {neededMinors} minor improvements, have {eligibleOccupations} and {eligibleMinors} eligible cards',
    'platform.classicIncompatibleOptions': 'Classic games exclude Farmers of the Moor, the community deck, Parent Cards, and Through the Seasons.',
    'platform.classicNoDeckSelected': 'Select a classic deck with eligible cards.',
    'platform.reviewedWorkshopCards': 'Reviewed workshop cards',
    'platform.reviewedWorkshopCardsHint': 'Select reviewed cards for this room only.',
    'platform.reviewedWorkshopCardsLoading': 'Loading reviewed cards…',
    'platform.reviewedWorkshopCardsEmpty': 'No reviewed cards are currently available.',
    'platform.reviewedWorkshopCardsError': 'Could not load reviewed cards.',
    'platform.createGame': 'Create Game',
    'platform.startHotseat': 'Start Hotseat Game',
    'platform.hotseatHint': 'Play every seat on one device.',
    'platform.snakeOpening': 'Snake opening',
    'platform.enableParentCards': 'Enable Parent Cards expansion',
    'platform.enableThroughTheSeasons': 'Enable Through the Seasons expansion',
    'platform.enableFarmersOfTheMoor': 'Enable Farmers of the Moor expansion',
    'platform.moorBalanceRules': 'Moor balance rules',
    'platform.moorBalanceRulesHint': 'Apply the optional balance rules to the affected cards.',
    'platform.allowIncompleteFarmersOfTheMoorMinorDeal': 'Allow an incomplete Farmers of the Moor minor improvement pool',
    'platform.snakeOpeningHint': 'Every player starts with 3 food. In round 1, each player’s second person is placed in reverse turn order.',
    'platform.cancel': 'Cancel',
    'platform.joinGame': 'Join Game',
    'platform.joinRoomPlaceholder': 'Enter room ID',
    'platform.joinBtn': 'Join',
    'platform.workshop': 'Workshop',
    'platform.enterWorkshop': 'Card Workshop',
    'platform.activeRooms': 'Active Rooms',
    'platform.noActiveRoomsTitle': 'No game in progress yet',
    'platform.noActiveRoomsDesc': 'Create a room and invite friends.',
    'platform.myActiveGames': 'My Active Games',
    'platform.statusPlaying': 'Playing',
    'platform.yourTurn': 'Your turn',
    'platform.resume': 'Resume',
    'platform.me': 'Me',
    'platform.statusWaiting': 'Waiting',
    'platform.gameStartedAt': 'Started',
    'platform.roomCreatedAt': 'Created',
    'platform.playerColors.red': 'Red',
    'platform.playerColors.blue': 'Blue',
    'ui.waitingForPlayerAction': 'Waiting for {player} to act',
    'ui.draft.waitingForPlayers': 'Waiting for: {players}',
    'platform.roomAccessLabel': 'Who can enter',
    'platform.roomAccessPublic': 'Public',
    'platform.roomAccessInvited': 'Invited players only',
    'platform.invitedPlayerIdsLabel': 'Invited players',
    'platform.invitedPlayerCountError': 'Select {count} other players',
    'platform.mainNavigation': 'Main navigation',
    'ui.encyclopedia.title': 'Card Encyclopedia',
    'platform.networkError': 'Network error',
    'platform.retry': 'Retry',
    'platform.inviteCopyFailure': 'Could not copy the invite link',
    'platform.copyInviteLink': 'Copy invite link',
    'platform.dissolveRoom': 'Dissolve room',
  }
  return {
    useCurrentLocale: () => 'en',
    useLocale: () => ({
      locale: 'en',
      setLocale: vi.fn(),
      t: (key: string, params: Record<string, string | number> = {}) => Object.entries(params)
        .reduce((text, [name, value]) => text.replaceAll(`{${name}}`, String(value)), labels[key] ?? message('en', key)),
    }),
  }
})

vi.mock('../../utils/platform-page-url', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../utils/platform-page-url')>(),
  setPage: vi.fn(),
}))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  prereleaseClient.enabled = false
  myRoomsResponse.rooms = []
  accountQualification.betaAccess = false
})

describe('LobbyPage main navigation', () => {
  it('offers prerelease to a qualified account in a separate tab from the header icons', async () => {
    accountQualification.betaAccess = true
    render(<LobbyPage />)
    const entry = await screen.findByRole('link', { name: 'Enter prerelease' })
    expect(entry).toHaveAttribute('target', '_blank')
    expect(entry.closest('.site-community-links')?.closest('.lobby-header')).not.toBeNull()
  })

  const encyclopediaLink = () => within(screen.getByRole('navigation', { name: 'Main navigation' }))
    .getByRole('link', { name: 'Card Encyclopedia' })

  const clickFollowsLink = (link: HTMLElement, init?: MouseEventInit) => {
    let follows = false
    const observe = (event: Event) => {
      follows = !event.defaultPrevented
      event.preventDefault()
    }
    document.addEventListener('click', observe)
    try {
      fireEvent.click(link, init)
    } finally {
      document.removeEventListener('click', observe)
    }
    return follows
  }

  it('opens the card encyclopedia from the header without reloading the app', () => {
    window.history.replaceState(null, '', '/')
    render(<LobbyPage />)

    expect(encyclopediaLink()).toHaveAttribute('href', '/?page=encyclopedia')

    expect(clickFollowsLink(encyclopediaLink())).toBe(false)
    expect(setPage).toHaveBeenCalledExactlyOnceWith('encyclopedia')
  })

  it.each([
    ['Ctrl', { ctrlKey: true }],
    ['Cmd', { metaKey: true }],
    ['Shift', { shiftKey: true }],
    ['middle-button', { button: 1 }],
  ])('leaves a %s click to the browser so the encyclopedia can open in another tab', (_case, init) => {
    render(<LobbyPage />)

    expect(clickFollowsLink(encyclopediaLink(), init)).toBe(true)
    expect(setPage).not.toHaveBeenCalled()
  })
})

describe('LobbyPage my active games', () => {
  it('marks every owned seat separately from an alternate current actor', async () => {
    document.title = 'Open Agricola'
    myRoomsResponse.rooms = [{ id: 'owned-seats', status: 'playing', max_players: 4, updated_at: 2, created_at: 1, started_at: 1,
      player_index: 0, owned_player_indexes: [0, 2], my_turn: 1, current_player_index: 2, hotseat: false,
      waiting_player_indexes: [2], progress: { phase: 'playing', round: 1 }, expansions: [],
      players: [{ playerIndex: 0, name: 'Alice', color: 'red' }, { playerIndex: 1, name: 'Bob', color: 'blue' },
        { playerIndex: 2, name: 'Cara', color: 'yellow' }, { playerIndex: 3, name: 'Dan', color: 'black' }],
    }]
    render(<LobbyPage />)
    await screen.findByText('Cara')
    expect(document.querySelectorAll('.my-game__player[data-owned="true"]')).toHaveLength(2)
    expect(document.querySelector('.my-game__player[data-current="true"]')).toHaveTextContent('Cara')
    expect(document.querySelectorAll('.my-game__player small')).toHaveLength(2)
    expect(document.querySelector('.my-game__turn')).toHaveAttribute('data-my-turn', 'true')
    await waitFor(() => expect(document.title).toMatch(/^◢ /))
  })
  it('identifies games by their players, colors, start time and current player instead of UUID', async () => {
    const startedAt = Date.UTC(2026, 9, 27, 8, 30)
    myRoomsResponse.rooms = [{
      id: '96725f41-b719-4474-a3df-90e5d239108b', status: 'playing', max_players: 2,
      updated_at: startedAt + 60_000, created_at: startedAt - 60_000, started_at: startedAt,
      player_index: 0, my_turn: 0, current_player_index: 1, hotseat: false,
      waiting_player_indexes: [1], progress: { phase: 'playing', round: 1 }, expansions: [],
      players: [
        { playerIndex: 0, name: 'Alice', color: 'red' },
        { playerIndex: 1, name: 'Bob', color: 'blue' },
      ],
    }]

    render(<LobbyPage />)

    expect(await screen.findByText('Alice')).toBeInTheDocument()
    expect(screen.getByText('Bob')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Red' })).toHaveAttribute('data-player-color', 'red')
    expect(screen.getByRole('img', { name: 'Blue' })).toHaveAttribute('data-player-color', 'blue')
    expect(screen.getByText('Waiting for Bob to act')).toBeInTheDocument()
    expect(document.querySelector('time')).toHaveAttribute('datetime', '2026-10-27T08:30:00.000Z')
    expect(screen.queryByText(/96725f41/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }))
    expect(setPage).toHaveBeenCalledWith('game', { room: '96725f41-b719-4474-a3df-90e5d239108b' })
  })

  it('names the players still choosing parents the same way a draft names unsubmitted seats', async () => {
    myRoomsResponse.rooms = [{
      id: 'parents', status: 'playing', max_players: 2,
      updated_at: 2, created_at: 1, started_at: 1,
      player_index: 0, my_turn: 0, current_player_index: null, hotseat: false,
      waiting_player_indexes: [1], progress: { phase: 'parent-selection' }, expansions: [],
      players: [
        { playerIndex: 0, name: 'Alice', color: 'red' },
        { playerIndex: 1, name: 'Bob', color: 'blue' },
      ],
    }]

    render(<LobbyPage />)

    expect(await screen.findByText('Waiting for: Bob')).toBeInTheDocument()
    expect(document.querySelector('.my-game__player[data-current="true"]')).toHaveTextContent('Bob')
    expect(screen.queryByText('Playing')).toBeNull()
  })

  it('creates solo through its fixed one-player settings without navigating before commitment', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: true, rooms: [] }))))
    vi.mocked(startRoomCreation).mockReturnValueOnce(new Promise(() => undefined))
    render(<LobbyPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Solo game' }))
    expect(screen.getByText('1 player')).toBeVisible()
    fireEvent.click(screen.getByRole('radio', { name: /Choose 7 from 10/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Start solo game' }))
    expect(startRoomCreation).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ maxPlayers: 1, soloHandMode: 'choose-7', name: 'Host' }))
    expect(setPage).not.toHaveBeenCalled()
  })
  it('shows a your-turn badge on rooms waiting for the player', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: true, rooms: [] }))))
    myRoomsResponse.rooms = [
      { id: 'room-a', status: 'playing', max_players: 2, updated_at: 2, player_index: 1, my_turn: 1, hotseat: false,
        created_at: 1, started_at: 1, current_player_index: 1, players: [], waiting_player_indexes: [1], progress: null, expansions: [] },
      { id: 'room-b', status: 'playing', max_players: 2, updated_at: 1, player_index: 0, my_turn: 0, hotseat: false,
        created_at: 1, started_at: 1, current_player_index: null, players: [], waiting_player_indexes: [], progress: null, expansions: [] },
    ]

    render(<LobbyPage />)

    await screen.findByText('Your turn')
    const items = screen.getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(within(items[0]!).getByText('Your turn')).toBeInTheDocument()
    expect(within(items[1]!).queryByText('Your turn')).toBeNull()
    expect(within(items[1]!).getByText('Playing')).toBeInTheDocument()
    fireEvent.click(within(items[0]!).getByRole('button', { name: 'Resume' }))
    expect(setPage).toHaveBeenCalledWith('game', { room: 'room-a' })
  })

  it('shows creation time while a room is waiting to start', async () => {
    myRoomsResponse.rooms = [{
      id: 'waiting-room', status: 'waiting', max_players: 2, updated_at: 1,
      player_index: 0, my_turn: 0, hotseat: false, created_at: Date.UTC(2026, 9, 27), started_at: null,
      current_player_index: null, players: [{ playerIndex: 0, name: 'Alice', color: 'red' }],
      waiting_player_indexes: [], progress: null, expansions: [],
    }]
    render(<LobbyPage />)
    expect(await screen.findByText('Alice')).toBeInTheDocument()
    expect(screen.getByText('Created', { exact: false })).toBeInTheDocument()
    expect(screen.getByText('Waiting', { exact: true })).toBeInTheDocument()
    expect(screen.queryByText('Started', { exact: false })).toBeNull()
    expect(screen.queryByText('Your turn')).toBeNull()
  })
})

describe('LobbyPage Irrigation', () => {
  const moorOption = { name: 'Enable Farmers of the Moor expansion' }
  const irrigationOption = { name: 'Enable Irrigation expansion' }

  it('hides Irrigation while the switch is off', () => {
    render(<LobbyPage irrigationEnabled={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Create Multiplayer Game' }))
    expect(screen.getByRole('checkbox', moorOption)).toBeEnabled()
    expect(screen.queryByRole('checkbox', irrigationOption)).toBeNull()
  })

  it('lets Irrigation and Farmers of the Moor be chosen together, but not with the Classic Edition', () => {
    render(<LobbyPage irrigationEnabled classicEditionEnabled />)
    fireEvent.click(screen.getByRole('button', { name: 'Create Multiplayer Game' }))
    fireEvent.click(screen.getByRole('checkbox', moorOption))
    fireEvent.click(screen.getByRole('checkbox', irrigationOption))
    expect(screen.getByRole('checkbox', moorOption)).toBeChecked()
    expect(screen.getByRole('checkbox', irrigationOption)).toBeChecked()
    fireEvent.click(screen.getByRole('radio', { name: 'Classic' }))
    expect(screen.getByRole('checkbox', irrigationOption)).toBeDisabled()
    expect(screen.getByRole('checkbox', irrigationOption)).not.toBeChecked()
  })
})

describe('LobbyPage Card Edition', () => {
  it('hides Card Edition with the switch off', () => {
    render(<LobbyPage classicEditionEnabled={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Create Multiplayer Game' }))
    expect(screen.queryByRole('group', { name: 'Card edition' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Create Game' })).toBeEnabled()
  })

  it('keeps the solo setup revised with the switch on', () => {
    render(<LobbyPage classicEditionEnabled />)
    fireEvent.click(screen.getByRole('button', { name: 'Solo game' }))
    expect(screen.getByRole('button', { name: 'Start solo game' })).toBeVisible()
    expect(screen.queryByRole('group', { name: 'Card edition' })).toBeNull()
  })

  it('uses the eligible manifest pool for the chosen seats and draft, and creates a hotseat room with those decks', async () => {
    const typedCards = (deck: string, type: 'occupation' | 'minor', count: number, players?: string) =>
      Array.from({ length: count }, (_, index) => {
        const id = `${deck}${String(index + (type === 'occupation' ? 1 : 101)).padStart(3, '0')}_Fixture`
        return [id, { meta: { id, deck, type, players } }]
      })
    await loadCardsManifest(cardsManifestFixture(Object.fromEntries([
      ...typedCards('CE', 'occupation', 14),
      ...typedCards('CE', 'minor', 14),
      ...typedCards('CI', 'occupation', 1, '4+'),
      ...typedCards('CI', 'minor', 1, '4+'),
      ...typedCards('A', 'occupation', 42),
      ...typedCards('A', 'minor', 42),
    ])))
    render(<LobbyPage classicEditionEnabled />)
    fireEvent.click(screen.getByRole('button', { name: 'Local Hotseat' }))
    const moor = screen.getByRole('checkbox', { name: 'Enable Farmers of the Moor expansion' })
    fireEvent.click(moor)
    fireEvent.click(screen.getByRole('radio', { name: 'Classic' }))
    const create = screen.getByRole('button', { name: 'Start Hotseat Game' })
    const ce = await screen.findByRole('checkbox', { name: 'CE · 14 occupations, 14 minor improvements' })
    expect(ce).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'CI · 0 occupations, 0 minor improvements' })).toBeDisabled()
    expect(screen.getByRole('group', { name: 'Classic decks' })).not.toHaveTextContent('A ·')
    expect(moor).toBeDisabled()
    expect(moor).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: /Snake opening/ })).toBeEnabled()
    expect(create).toBeEnabled()

    fireEvent.click(screen.getByRole('button', { name: '4 Players' }))
    expect(screen.getByRole('checkbox', { name: 'CI · 1 occupations, 1 minor improvements' })).toBeEnabled()
    expect(screen.getByText('Decks CE, CI cannot fill 4 hands: need 28 occupations and 28 minor improvements, have 15 and 15 eligible cards')).toBeVisible()
    expect(create).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: '2 Players' }))
    fireEvent.click(screen.getByRole('button', { name: 'Simultaneous draft' }))
    expect(screen.getByText('Decks CE cannot fill 2 hands: need 16 occupations and 16 minor improvements, have 14 and 14 eligible cards')).toBeVisible()
    expect(create).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: 'Random hand' }))
    fireEvent.click(ce)
    expect(screen.getByText('Select a classic deck with eligible cards.')).toBeVisible()
    expect(create).toBeDisabled()
    fireEvent.click(ce)
    fireEvent.click(create)
    expect(setPage).toHaveBeenCalledExactlyOnceWith('game', {
      transport: 'ws', maxPlayers: '2', hotseat: '1', cardEdition: 'classic', classicDeckIds: 'CE', enableSnakeOpening: 'true',
    })
  })
})

describe('LobbyPage player count selection', () => {
  it('clears the optional balance choice when Moor is unchecked and forwards the final selection', () => {
    render(<LobbyPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Create Multiplayer Game' }))
    expect(screen.queryByRole('checkbox', { name: 'Moor balance rules' })).toBeNull()
    const moor = screen.getByRole('checkbox', { name: 'Enable Farmers of the Moor expansion' })
    fireEvent.click(moor)
    expect(screen.getByRole('checkbox', { name: 'Moor balance rules' })).not.toBeChecked()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Moor balance rules' }))
    fireEvent.click(moor)
    expect(screen.queryByRole('checkbox', { name: 'Moor balance rules' })).toBeNull()
    fireEvent.click(moor)
    expect(screen.getByRole('checkbox', { name: 'Moor balance rules' })).not.toBeChecked()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Moor balance rules' }))
    fireEvent.click(screen.getByRole('button', { name: 'Create Game' }))
    expect(setPage).toHaveBeenCalledWith('game', expect.objectContaining({
      enableFarmersOfTheMoor: 'true', enableMoorBalanceRules: 'true',
    }))
  })
  it('uses authenticated room listing and creates a private room from a selected player name', async () => {
    render(<LobbyPage />)
    expect(apiFetch).toHaveBeenCalledWith('/api/rooms')
    fireEvent.click(screen.getByRole('button', { name: 'Create Multiplayer Game' }))
    expect(screen.getByRole('radio', { name: 'Public' })).toBeChecked()
    fireEvent.click(screen.getByRole('radio', { name: 'Invited players only' }))
    fireEvent.change(screen.getByRole('combobox', { name: 'Invited players' }), { target: { value: 'Gu' } })
    fireEvent.click(await screen.findByRole('option', { name: /Guest/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Create Game', exact: true }))
    expect(setPage).toHaveBeenCalledWith('game', expect.objectContaining({
      maxPlayers: '2', roomAccess: 'invited', invitedUserIds: 'Guest_ID-2',
    }))
  })

  it('requires enough distinct invitees for the selected player count', () => {
    render(<LobbyPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Create Multiplayer Game' }))
    fireEvent.click(screen.getByRole('button', { name: '3 Players' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Invited players only' }))
    fireEvent.change(screen.getByRole('combobox', { name: 'Invited players' }), { target: { value: 'Guest' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create Game', exact: true }))
    expect(screen.getByRole('alert')).toHaveTextContent('Select 2 other players')
    expect(setPage).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('radio', { name: 'Public' }))
    fireEvent.click(screen.getByRole('button', { name: 'Create Game', exact: true }))
    expect(setPage).toHaveBeenCalledWith('game', { transport: 'ws', maxPlayers: '3', enableSnakeOpening: 'true' })
  })

  it('preserves the development identity when starting a hotseat game', () => {
    window.history.replaceState(null, '', '/?player=p1&devMode=1')
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: true, rooms: [] }))))
    render(<LobbyPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Local Hotseat' }))
    fireEvent.click(screen.getByRole('button', { name: 'Start Hotseat Game' }))
    expect(setPage).toHaveBeenCalledWith('game', expect.objectContaining({
      hotseat: '1', player: 'p1', devMode: '1',
    }))
    window.history.replaceState(null, '', '/')
  })

  it('uses the Open Agricola wordmark as the home link', () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: true, rooms: [] }))))

    render(<LobbyPage />)

    const link = screen.getByRole('link', { name: 'Open Agricola: Back to Lobby' })
    expect(link).toHaveTextContent('Open Agricola')
    expect(link).toHaveAttribute('href', import.meta.env.BASE_URL)
  })

  it('offers 2-6 player rooms and sends the selected count to game setup', () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: true, rooms: [] }))))

    render(<LobbyPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Create Multiplayer Game' }))

    for (const label of ['2 Players', '3 Players', '4 Players', '5 Players', '6 Players']) {
      expect(screen.getByRole('button', { name: label })).toBeInTheDocument()
    }

    fireEvent.click(screen.getByRole('button', { name: '6 Players' }))
    fireEvent.click(screen.getByRole('button', { name: 'Create Game' }))

    expect(setPage).toHaveBeenCalledWith('game', {
      transport: 'ws',
      maxPlayers: '6',
      enableSnakeOpening: 'true',
    })
  })

  it('offers the same player counts and expansions for a local hotseat game', () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: true, rooms: [] }))))

    render(<LobbyPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Local Hotseat' }))

    expect(screen.getByText('Play every seat on one device.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '4 Players' }))
    fireEvent.click(screen.getByLabelText('Enable Farmers of the Moor expansion'))
    fireEvent.click(screen.getByRole('button', { name: 'Start Hotseat Game' }))

    expect(setPage).toHaveBeenCalledWith('game', {
      transport: 'ws',
      hotseat: '1',
      maxPlayers: '4',
      enableFarmersOfTheMoor: 'true',
      enableSnakeOpening: 'true',
    })
  })

  it('keeps the multiplayer entry on the room transport', () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: true, rooms: [] }))))

    render(<LobbyPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Create Multiplayer Game' }))
    fireEvent.click(screen.getByRole('button', { name: 'Create Game' }))

    expect(setPage).toHaveBeenCalledWith('game', {
      transport: 'ws',
      maxPlayers: '2',
      enableSnakeOpening: 'true',
    })
  })

  it('enables Snake opening by default and drops it from game setup when unchecked', () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: true, rooms: [] }))))

    render(<LobbyPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Create Multiplayer Game' }))

    const snakeOpening = screen.getByRole('checkbox', { name: /Snake opening/ })
    expect(snakeOpening).toBeChecked()
    expect(screen.getByText('Every player starts with 3 food. In round 1, each player’s second person is placed in reverse turn order.'))
      .toBeInTheDocument()

    fireEvent.click(snakeOpening)
    expect(snakeOpening).not.toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: 'Create Game' }))

    expect(setPage).toHaveBeenCalledWith('game', {
      transport: 'ws',
      maxPlayers: '2',
    })
  })

  it('sends the Through the Seasons option to game setup when enabled', () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: true, rooms: [] }))))

    render(<LobbyPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Create Multiplayer Game' }))
    fireEvent.click(screen.getByLabelText('Enable Through the Seasons expansion'))
    fireEvent.click(screen.getByRole('button', { name: 'Create Game' }))

    expect(setPage).toHaveBeenCalledWith('game', {
      transport: 'ws',
      maxPlayers: '2',
      enableThroughTheSeasons: 'true',
      enableSnakeOpening: 'true',
    })
  })

  it('sends Farmers of the Moor with incomplete minor deal and compatible variants', () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: true, rooms: [] }))))

    render(<LobbyPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Create Multiplayer Game' }))
    fireEvent.click(screen.getByLabelText('Enable Parent Cards expansion'))
    fireEvent.click(screen.getByLabelText('Enable Through the Seasons expansion'))
    fireEvent.click(screen.getByLabelText('Enable Farmers of the Moor expansion'))
    fireEvent.click(screen.getByLabelText('Allow an incomplete Farmers of the Moor minor improvement pool'))
    fireEvent.click(screen.getByRole('button', { name: 'Create Game' }))

    expect(setPage).toHaveBeenCalledWith('game', {
      transport: 'ws',
      maxPlayers: '2',
      enableParentCards: 'true',
      enableThroughTheSeasons: 'true',
      enableFarmersOfTheMoor: 'true',
      allowIncompleteFarmersOfTheMoorMinorDeal: 'true',
      enableSnakeOpening: 'true',
    })
  })

  it('offers the merged community deck but no Workshop card selection (ADR 0052)', async () => {
    vi.stubEnv('VITE_ENABLE_COMMUNITY_DECK', 'true')
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: true, rooms: [] }))))

    render(<LobbyPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Create Multiplayer Game' }))
    fireEvent.click(screen.getByRole('checkbox', { name: /Enable community cards/ }))
    expect(screen.queryByText('Reviewed workshop cards')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Create Game' }))

    expect(fetch).not.toHaveBeenCalledWith(expect.stringContaining('/api/workshop/cards'), expect.anything())
    expect(setPage).toHaveBeenLastCalledWith('game', {
      transport: 'ws',
      maxPlayers: '2',
      enableCommunityDeck: 'true',
      enableSnakeOpening: 'true',
    })
  })
})

describe('LobbyPage failure reporting', () => {
  const json = (body: unknown) => new Response(JSON.stringify(body))
  const defaultFetch = apiFetch.getMockImplementation()!

  it('reports a failed room list and clears the alert after a successful retry', async () => {
    let failing = true
    apiFetch.mockImplementation(async (path: string) => path === '/api/rooms' && failing
      ? Promise.reject(new TypeError('Failed to fetch'))
      : defaultFetch(path))
    try {
      render(<LobbyPage />)
      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent('Network error')
      failing = false
      fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }))
      await waitFor(() => expect(screen.queryByText('Network error')).toBeNull())
    } finally { apiFetch.mockImplementation(defaultFetch) }
  })

  it('reports a rejected dissolve instead of refreshing silently', async () => {
    vi.stubGlobal('confirm', () => true)
    apiFetch.mockImplementation(async (path: string) => path === '/api/rooms'
      ? json({ ok: true, rooms: [{ id: 'room-1', playerCount: 1, maxPlayers: 2, createdBy: 'u1', status: 'waiting' }] })
      : path.endsWith('/dissolve') ? json({ ok: false, error: 'Room already started' }) : defaultFetch(path))
    try {
      render(<LobbyPage />)
      fireEvent.click(await screen.findByRole('button', { name: 'Dissolve room' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('Room already started')
      expect(apiFetch).toHaveBeenCalledWith('/api/rooms/room-1/dissolve', { method: 'POST' })
    } finally { apiFetch.mockImplementation(defaultFetch) }
  })

  it('reports a clipboard failure for the invite link', async () => {
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: () => Promise.reject(new Error('denied')) } })
    render(<LobbyPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Copy invite link' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not copy the invite link')
  })

  it.each(['team.entry', 'team.multihandEntry'])('sends the classic decks from %s without the revised-only options', async entry => {
    await loadCardsManifest(cardsManifestFixture(Object.fromEntries((['occupation', 'minor'] as const).flatMap(type =>
      Array.from({ length: 28 }, (_, index) => {
        const id = `CE${String(index + (type === 'occupation' ? 1 : 101)).padStart(3, '0')}_Fixture`
        return [id, { meta: { id, deck: 'CE', type } }]
      })))))
    prereleaseClient.enabled = true
    render(<LobbyPage classicEditionEnabled />)
    fireEvent.click(screen.getByRole('button', { name: t('en', entry) }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Enable Farmers of the Moor expansion' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Classic' }))
    await screen.findByRole('checkbox', { name: /^CE ·/ })
    vi.mocked(startRoomCreation).mockClear()
    fireEvent.click(screen.getByRole('button', { name: 'Create Game' }))
    await waitFor(() => expect(startRoomCreation).toHaveBeenCalledOnce())
    const options = vi.mocked(startRoomCreation).mock.calls[0]![0]
    expect(options).toMatchObject({ teamConfig: expect.anything(), cardEdition: 'classic', classicDeckIds: ['CE'], enableSnakeOpening: true })
    for (const key of ['deckIds', 'enableFarmersOfTheMoor', 'enableParentCards']) expect(options).not.toHaveProperty(key)
  })
})

describe('LobbyPage revised decks', () => {
  const revisedManifest = () => cardsManifestFixture(Object.fromEntries(['A', 'B', 'C', 'D', 'E'].flatMap(deck =>
    (['occupation', 'minor'] as const).flatMap(type => Array.from({ length: 7 }, (_, index) => {
      const id = `${deck}${String(index + (type === 'occupation' ? 1 : 101)).padStart(3, '0')}_Fixture`
      return [id, { meta: { id, deck, type } }]
    }))).concat([['A900_Unimplemented', { meta: { id: 'A900_Unimplemented', deck: 'A', type: 'occupation', implemented: false } }]])))

  it('deals every revised deck by default and sends the checked decks, keeping the last one checked', async () => {
    await loadCardsManifest(revisedManifest())
    render(<LobbyPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Create Multiplayer Game' }))
    const group = await screen.findByRole('group', { name: 'Default Decks' })
    const boxes = within(group).getAllByRole('checkbox')
    expect(boxes.map(box => box.closest('label')?.textContent)).toEqual(exposedRevisedDeckIds()
      .map(deck => deck <= 'E' ? `${deck} · 7 occupations, 7 minor improvements` : `${deck} · 0 occupations, 0 minor improvements`))
    expect(boxes.every(box => (box as HTMLInputElement).checked && !(box as HTMLInputElement).disabled)).toBe(true)

    for (const box of boxes.slice(2)) fireEvent.click(box)
    const create = screen.getByRole('button', { name: 'Create Game' })
    expect(create).toBeEnabled()
    fireEvent.click(boxes[1]!)
    expect(boxes[0]).toBeChecked()
    expect(boxes[0]).toBeDisabled()
    expect(screen.getByRole('status')).toHaveTextContent('Decks A cannot fill 2 hands: need 14 occupations and 14 minor improvements, have 7 and 7 eligible cards')
    expect(create).toBeDisabled()

    fireEvent.click(boxes[1]!)
    expect(screen.queryByRole('status')).toBeNull()
    fireEvent.click(create)
    expect(setPage).toHaveBeenLastCalledWith('game', expect.objectContaining({ deckIds: 'A,B' }))
  })

  it('counts the draft packet against the checked decks and omits deck ids when all are checked', async () => {
    await loadCardsManifest(revisedManifest())
    render(<LobbyPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Local Hotseat' }))
    await screen.findByRole('group', { name: 'Default Decks' })
    fireEvent.click(screen.getByRole('button', { name: '4 Players' }))
    fireEvent.click(screen.getByRole('button', { name: 'Simultaneous draft' }))
    fireEvent.click(screen.getByRole('button', { name: '10 cards' }))
    expect(screen.getByRole('status')).toHaveTextContent(`Decks ${exposedRevisedDeckIds().join(', ')} cannot fill 4 hands: need 40 occupations and 40 minor improvements, have 35 and 35 eligible cards`)
    const start = screen.getByRole('button', { name: 'Start Hotseat Game' })
    expect(start).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: '8 cards' }))
    expect(start).toBeEnabled()
    fireEvent.click(start)
    expect(setPage).toHaveBeenLastCalledWith('game', expect.not.objectContaining({ deckIds: expect.anything() }))
  })
  it.each(['team.entry', 'team.multihandEntry'])('sends Irrigation with Farmers of the Moor when creating a game from %s', async entry => {
    await loadCardsManifest(revisedManifest())
    prereleaseClient.enabled = true
    render(<LobbyPage />)
    fireEvent.click(screen.getByRole('button', { name: t('en', entry) }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Enable Farmers of the Moor expansion' }))
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Enable Irrigation expansion' }))
    fireEvent.click(screen.getByRole('button', { name: 'Create Game' }))
    await waitFor(() => expect(startRoomCreation).toHaveBeenLastCalledWith(expect.objectContaining({
      teamConfig: expect.anything(), enableFarmersOfTheMoor: true, enableIrrigation: true,
    })))
  })

  it('sends the checked decks when creating a Team game', async () => {
    await loadCardsManifest(revisedManifest())
    prereleaseClient.enabled = true
    render(<LobbyPage />)
    fireEvent.click(screen.getByRole('button', { name: t('en', 'team.entry') }))
    const group = await screen.findByRole('group', { name: 'Default Decks' })
    fireEvent.click(within(group).getByRole('checkbox', { name: /^E ·/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Create Game' }))
    await waitFor(() => expect(startRoomCreation).toHaveBeenLastCalledWith(expect.objectContaining({
      teamConfig: expect.objectContaining({ mode: 'team' }), deckIds: exposedRevisedDeckIds().filter(deck => deck !== 'E'),
    })))
  })
})
