import { isPrereleaseClient } from '../services/prerelease-runtime'
import { TeamSetupFields, TeamConfigurationSummary } from './TeamSetupFields'
import type { TeamConfiguration } from '../../shared/contract/team'
import { t as translateMessage } from '../../shared/i18n'
import { useEffect, useId, useState, type MouseEvent } from 'react'
import { lobbyNeedsTurnTab, useTurnTabTitle } from './use-turn-tab-title'
import { useAuth } from '../contexts/AuthContext'
import { useLocale } from '../contexts/LocaleContext'
import { buildPlatformPageUrl, setPage } from '../utils/platform-page-url'
import { LocaleSwitcher } from '../components/common/LocaleSwitcher'
import { SiteCommunityLinks } from '../components/common/SiteCommunityLinks'
import { BrandMark } from '../components/common/BrandMark'
import { DonateWidgets } from '../components/common/DonateWidgets'
import { Section } from '../components/common/Section'
import { EmptyState } from '../components/common/EmptyState'
import { isDevModeAllowedFromQuery } from './game-container-helpers'
import { CLASSIC_EDITION_ENABLED, type CardEdition } from '../../shared/contract/card-edition'
import { IRRIGATION_ENABLED } from '../../shared/contract/irrigation'
import type { RoomSummary } from '../../shared/contract/protocol/ws'
import { RoomInvitePicker } from './RoomInvitePicker'
import type { MyActiveRoom } from '../../shared/contract/lobby'
import { MyActiveGames } from './MyActiveGames'
import type { InvitablePlayer } from '../../shared/contract/room-access'
import { SoloSetupDialog } from './solo/SoloSetupDialog'
import { useRoomCreation } from './solo/useRoomCreation'
import { soloRoomOptions } from '../services/room-creation'
import { PrereleaseEntry } from './PrereleaseEntry'
import { InboxButton } from './Inbox'
import { CardEditionSetup } from './CardEditionSetup'
import { classicDeckPoolNotice, toggleClassicDeck, useClassicDeckPool } from './classic-card-setup'
import { RevisedDeckSetup } from './RevisedDeckSetup'
import { revisedDeckChoice, revisedDeckPoolNotice, toggleRevisedDeck, useRevisedDeckPool } from './revised-deck-setup'


type ApiFetch = (path: string, init?: RequestInit) => Promise<Response>
type EndedGame = { id: string; outcome: 'completed' | 'terminated'; ended_at: number }

async function requestLobbyList<T>(apiFetch: ApiFetch, path: string, field: 'rooms' | 'games'): Promise<T | null> {
  try {
    const data = await (await apiFetch(path)).json()
    return data.ok ? data[field] as T : null
  } catch {
    return null
  }
}

const requestRooms = (apiFetch: ApiFetch) => requestLobbyList<RoomSummary[]>(apiFetch, '/api/rooms', 'rooms')
const requestMyRooms = (apiFetch: ApiFetch) => requestLobbyList<MyActiveRoom[]>(apiFetch, '/api/lobby/my-rooms', 'rooms')
const requestEndedGames = (apiFetch: ApiFetch) => requestLobbyList<EndedGame[]>(apiFetch, '/api/lobby/ended-games', 'games')

export function LobbyPage({
  classicEditionEnabled = CLASSIC_EDITION_ENABLED,
  irrigationEnabled = IRRIGATION_ENABLED,
}: { classicEditionEnabled?: boolean; irrigationEnabled?: boolean } = {}) {
  const { user, logout, apiFetch } = useAuth()
  const { locale, t } = useLocale()
  const [rooms, setRooms] = useState<RoomSummary[]>([])
  const [myRooms, setMyRooms] = useState<MyActiveRoom[]>([])
  useTurnTabTitle(lobbyNeedsTurnTab(myRooms))
  const [endedGames, setEndedGames] = useState<EndedGame[]>([])
  const [joinRoomId, setJoinRoomId] = useState('')
  const [error, setError] = useState('')
  const [roomsLoadFailed, setRoomsLoadFailed] = useState(false)
  const [myRoomsLoadFailed, setMyRoomsLoadFailed] = useState(false)
  const [roomsNotice, setRoomsNotice] = useState('')
  const [selectMode, setSelectMode] = useState<'multiplayer' | 'hotseat' | 'team' | 'multihand' | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [soloSetup, setSoloSetup] = useState(false)
  const roomCreation = useRoomCreation()
  const [teamConfiguration, setTeamConfiguration] = useState<TeamConfiguration>({ mode: 'team', seatsPerTeam: 2, seating: 'separated', scoring: 'category-min', teammateVisibility: 'shared' })
  const isTeamMode = selectMode === 'team' || selectMode === 'multihand'
  const beginTeamGame = (mode: 'team' | 'multihand') => {
    setSelectMode(mode); setSelectedMaxPlayers(4); setError('')
    const common = { seatsPerTeam: 2, seating: 'separated', scoring: 'category-min' } as const
    setTeamConfiguration(mode === 'team' ? { ...common, mode, teammateVisibility: 'shared' } : { ...common, mode })
  }
  const [selectedMaxPlayers, setSelectedMaxPlayers] = useState(2)
  const invitedCount = selectMode === 'multihand' ? selectedMaxPlayers / teamConfiguration.seatsPerTeam - 1 : selectedMaxPlayers - 1
  const [roomAccess, setRoomAccess] = useState<'public' | 'invited'>('public')
  const [invitedPlayers, setInvitedPlayers] = useState<InvitablePlayer[]>([])
  const [draftMode, setDraftMode] = useState<'none' | 'simultaneous'>('none')
  const [draftPoolSize, setDraftPoolSize] = useState<number>(8)
  const [enableCommunityDeck, setEnableCommunityDeck] = useState(false)
  const [enableParentCards, setEnableParentCards] = useState(false)
  const [enableThroughTheSeasons, setEnableThroughTheSeasons] = useState(false)
  const [enableFarmersOfTheMoor, setEnableFarmersOfTheMoor] = useState(false)
  const [enableMoorBalanceRules, setEnableMoorBalanceRules] = useState(false)
  const [allowIncompleteFarmersOfTheMoorMinorDeal, setAllowIncompleteFarmersOfTheMoorMinorDeal] = useState(false)
  const [enableIrrigation, setEnableIrrigation] = useState(false)
  const [enableSnakeOpening, setEnableSnakeOpening] = useState(true)
  const showCommunityDeckToggle = import.meta.env.VITE_ENABLE_COMMUNITY_DECK === 'true'
  const [cardEdition, setCardEdition] = useState<CardEdition>('revised')
  const [classicDeckIds, setClassicDeckIds] = useState<string[]>()
  const incompatibilityHintId = useId()
  const isClassic = classicEditionEnabled && cardEdition === 'classic'
  const classicPool = useClassicDeckPool(isClassic && selectMode !== null, {
    playerCount: selectedMaxPlayers, draftMode, draftPoolSize,
  }, classicDeckIds)
  const [revisedDeckIds, setRevisedDeckIds] = useState<string[]>()
  const revisedPool = useRevisedDeckPool(!isClassic && selectMode !== null, {
    playerCount: selectedMaxPlayers, draftMode, draftPoolSize, enableFarmersOfTheMoor, enableCommunityDeck,
  }, revisedDeckIds)
  const deckPoolBlocked = isClassic
    ? classicDeckPoolNotice(t, classicPool) !== null
    : revisedDeckPoolNotice(t, revisedPool) !== null

  const [lobbyReload, setLobbyReload] = useState(0)
  const reloadLobby = () => setLobbyReload(value => value + 1)

  useEffect(() => {
    let cancelled = false
    const pollRooms = async () => {
      const rooms = await requestRooms(apiFetch)
      if (cancelled) return
      if (rooms) setRooms(rooms)
      setRoomsLoadFailed(rooms === null)
    }
    const pollMyRooms = async () => {
      if (!user) return
      const mine = await requestMyRooms(apiFetch)
      if (cancelled) return
      if (!mine) {
        setMyRoomsLoadFailed(true)
        return
      }
      setMyRooms(mine)
      const ended = await requestEndedGames(apiFetch)
      if (cancelled) return
      if (ended) setEndedGames(ended)
      setMyRoomsLoadFailed(ended === null)
    }
    const poll = () => {
      void pollRooms()
      void pollMyRooms()
    }
    poll()
    const interval = setInterval(poll, 5000)
    return () => {
      cancelled = true
      clearInterval(interval)
    }
  }, [apiFetch, lobbyReload, user])

  const handleCreateGame = () => {
    if (deckPoolBlocked) return
    if (isTeamMode) {
      const deckIds = revisedDeckChoice(revisedPool.selectedDeckIds)
      const editionOptions = isClassic
        ? { cardEdition, classicDeckIds: classicPool.selectedDeckIds }
        : {
            ...(deckIds ? { deckIds } : {}),
            enableCommunityDeck, enableParentCards, enableThroughTheSeasons,
            enableFarmersOfTheMoor, enableMoorBalanceRules, allowIncompleteFarmersOfTheMoorMinorDeal,
            enableIrrigation,
          }
      if (roomAccess === 'invited' && invitedPlayers.length !== invitedCount) {
        setError(t('platform.invitedPlayerCountError', { count: String(invitedCount) })); return
      }
      roomCreation.create({ maxPlayers: selectedMaxPlayers, teamConfig: teamConfiguration,
        name: user?.displayName || user?.username,
        ...(roomAccess === 'invited' ? { access: { kind: 'invited', invitedUserIds: invitedPlayers.map(player => player.id) } } : {}),
        ...editionOptions, enableSnakeOpening,
        ...(draftMode === 'simultaneous' ? { draftMode, draftPoolSize } : {}) })
      return
    }
    const params: Record<string, string> = {
      transport: 'ws',
      maxPlayers: String(selectedMaxPlayers),
      ...(selectMode === 'hotseat' ? { hotseat: '1' } : {}),
    }
    if (selectMode !== 'hotseat' && roomAccess === 'invited') {
      const ids = invitedPlayers.map(player => player.id)
      const invitedCount = selectedMaxPlayers - 1
      if (ids.length !== invitedCount) {
        setError(t('platform.invitedPlayerCountError', { count: String(invitedCount) }))
        return
      }
      params.roomAccess = 'invited'
      params.invitedUserIds = ids.join(',')
    }
    setError('')
    const query = new URLSearchParams(window.location.search)
    if (selectMode === 'hotseat' && isDevModeAllowedFromQuery(window.location.search) && query.get('player')) {
      params.player = query.get('player')!
      params.devMode = '1'
    }
    if (draftMode !== 'none') {
      params.draftMode = draftMode
      params.draftPoolSize = String(draftPoolSize)
    }
    if (isClassic) {
      params.cardEdition = 'classic'
      params.classicDeckIds = classicPool.selectedDeckIds.join(',')
    } else {
      const deckIds = revisedDeckChoice(revisedPool.selectedDeckIds)
      if (deckIds) {
        params.deckIds = deckIds.join(',')
      }
      if (enableCommunityDeck) {
        params.enableCommunityDeck = 'true'
      }
      if (enableParentCards) {
        params.enableParentCards = 'true'
      }
      if (enableThroughTheSeasons) {
        params.enableThroughTheSeasons = 'true'
      }
      if (enableFarmersOfTheMoor) {
        params.enableFarmersOfTheMoor = 'true'
        if (enableMoorBalanceRules) params.enableMoorBalanceRules = 'true'
        if (allowIncompleteFarmersOfTheMoorMinorDeal) {
          params.allowIncompleteFarmersOfTheMoorMinorDeal = 'true'
        }
      }
      if (enableIrrigation) {
        params.enableIrrigation = 'true'
      }
    }
    if (enableSnakeOpening) {
      params.enableSnakeOpening = 'true'
    }
    setPage('game', params)
  }

  const handleJoinRoom = () => {
    const id = joinRoomId.trim()
    if (!id) { setError(t('platform.pleaseEnterRoomId')); return }
    setPage('game', { room: id })
  }

  const handleJoinExisting = (roomId: string) => setPage('game', { room: roomId })
  const handleResumeRoom = (roomId: string) => setPage('game', { room: roomId })
  const handleDissolveRoom = async (roomId: string) => {
    if (!user) return
    if (!window.confirm(t('platform.dissolveConfirm'))) return
    setRoomsNotice('')
    try {
      const data = await (await apiFetch(`/api/rooms/${roomId}/dissolve`, { method: 'POST' })).json()
      if (!data.ok) {
        setRoomsNotice(typeof data.error === 'string' ? data.error : t('platform.networkError'))
        return
      }
    } catch {
      setRoomsNotice(t('platform.networkError'))
      return
    }
    reloadLobby()
  }

  const openEncyclopedia = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    setPage('encyclopedia')
  }

  const handleCopyInviteLink = async () => {
    setRoomsNotice('')
    try {
      await navigator.clipboard.writeText(window.location.href)
    } catch {
      setRoomsNotice(t('platform.inviteCopyFailure'))
    }
  }
  const retryLobbyLoad = reloadLobby

  return (
    <div className="lobby-page">
      <header className="lobby-header">
        <BrandMark
          title="Open Agricola"
          titleAs="h1"
          className="site-home-brand"
          titleClassName="site-home-brand__title"
          homeLinkLabel={t('platform.backToLobbyPlain')}
        />
        <nav className="lobby-header__nav" aria-label={t('platform.mainNavigation')}>
          <a className="lobby-header__nav-link" href={buildPlatformPageUrl('encyclopedia')} onClick={openEncyclopedia}>
            {t('ui.encyclopedia.title')}
          </a>
        </nav>
        <SiteCommunityLinks><PrereleaseEntry /></SiteCommunityLinks>
        <div className="lobby-header__right">
          <LocaleSwitcher />
          <InboxButton />
          <button
            type="button"
            className="lobby-user-pill"
            onClick={() => setPage('settings')}
            title={t('platform.tabSettings')}
          >
            {user?.displayName || user?.username}
          </button>
          <button type="button" className="btn-link" onClick={() => { void logout() }}>{t('platform.logout')}</button>
        </div>
        <button
          type="button"
          className={`lobby-menu-toggle${menuOpen ? ' is-open' : ''}`}
          aria-expanded={menuOpen}
          aria-controls="lobby-mobile-drawer"
          aria-label={t('platform.tabSettings')}
          onClick={() => setMenuOpen(open => !open)}
        >
          <span aria-hidden />
          <span aria-hidden />
          <span aria-hidden />
        </button>
        {menuOpen && (
          <>
            <div
              className="lobby-drawer__scrim"
              role="presentation"
              onClick={() => setMenuOpen(false)}
            />
            <div className="lobby-drawer" id="lobby-mobile-drawer" role="menu">
              <InboxButton className="lobby-drawer__item" menuItem />
              <button
                type="button"
                className="lobby-drawer__item"
                role="menuitem"
                onClick={() => { setMenuOpen(false); setPage('settings') }}
              >
                <span aria-hidden>👤</span>
                {user?.displayName || user?.username}
              </button>
              <div className="lobby-drawer__locale" role="menuitem">
                <LocaleSwitcher />
              </div>
              <button
                type="button"
                className="lobby-drawer__item"
                role="menuitem"
                onClick={() => { setMenuOpen(false); setPage('settings') }}
              >
                <span aria-hidden>⚙️</span>
                {t('platform.tabSettings')}
              </button>
              <button
                type="button"
                className="lobby-drawer__item lobby-drawer__item--danger"
                role="menuitem"
                onClick={() => { setMenuOpen(false); void logout() }}
              >
                <span aria-hidden>↪︎</span>
                {t('platform.logout')}
              </button>
            </div>
          </>
        )}
      </header>

      {soloSetup || roomCreation.adjustment ? <SoloSetupDialog
        locale={locale} creating={roomCreation.creating}
        initialConfiguration={roomCreation.adjustment?.configuration} issues={roomCreation.adjustment?.issues}
        error={roomCreation.state.phase === 'failed' && !roomCreation.adjustment ? t('solo.creationFailed') : undefined}
        onClose={() => { setSoloSetup(false); roomCreation.clearError() }}
        onSubmit={configuration => { setSoloSetup(true); roomCreation.create(soloRoomOptions(configuration, user?.displayName || user?.username)) }}
      /> : null}
      <div className="lobby-grid">
        <Section variant="parchment" icon="🎮" title={t('platform.startGame')} className="lobby-hero">
          {!selectMode ? (
            <>
              <button
                type="button"
                className="btn-primary lobby-cta-primary"
                onClick={() => setSelectMode('multiplayer')}
              >
                {t('platform.createMultiplayer')}
              </button>
              {isPrereleaseClient() && <>
                <button type="button" className="btn-secondary" onClick={() => beginTeamGame('team')}>{t('team.entry')}</button>
                <button type="button" className="btn-secondary" onClick={() => beginTeamGame('multihand')}>{t('team.multihandEntry')}</button>
              </>}
              <button type="button" className="btn-secondary" onClick={() => setSelectMode('hotseat')}>
                {t('platform.localHotseat')}
              </button>
              <button type="button" className="btn-secondary" onClick={() => setSoloSetup(true)}>
                {t('solo.entry')}
              </button>
            </>
          ) : (
            <div className="player-select-panel">
              {selectMode === 'hotseat' && (
                <div className="community-deck-toggle-hint">{t('platform.hotseatHint')}</div>
              )}
              <div className="player-select-label">{t('platform.selectPlayerCount')}</div>
              <div className="player-select-options">
                {(isTeamMode ? [4, 6] : [2, 3, 4, 5, 6]).map(n => (
                  <button
                    key={n}
                    type="button"
                    className={`player-select-btn${selectedMaxPlayers === n ? ' active' : ''}`}
                    onClick={() => {
                      setSelectedMaxPlayers(n)
                      if (isTeamMode && n === 4) setTeamConfiguration(value => ({ ...value, seatsPerTeam: 2 }))
                    }}
                  >
                    {t(`platform.players${n}`)}
                  </button>
                ))}
              </div>
              {isTeamMode && <TeamSetupFields maxPlayers={selectedMaxPlayers} value={teamConfiguration} onChange={setTeamConfiguration} canUseCooperation={isPrereleaseClient()} />}
              {classicEditionEnabled && (
                <CardEditionSetup
                  edition={cardEdition}
                  onEditionChange={setCardEdition}
                  pool={classicPool}
                  onDeckToggle={deck => {
                    if (classicPool.status === 'ready') {
                      setClassicDeckIds(current => toggleClassicDeck(current ?? classicPool.defaultDeckIds, deck))
                    }
                  }}
                  incompatibleDescriptionId={incompatibilityHintId}
                />
              )}
              {!isClassic && (
                <RevisedDeckSetup
                  t={t}
                  pool={revisedPool}
                  onDeckToggle={deck => setRevisedDeckIds(current => toggleRevisedDeck(current ?? revisedPool.selectedDeckIds, deck))}
                />
              )}
              {selectMode !== 'hotseat' && (
                <fieldset className="room-access-options">
                  <legend className="player-select-label">{t('platform.roomAccessLabel')}</legend>
                  <div className="player-select-options">
                    <label>
                      <input type="radio" name="room-access" value="public" checked={roomAccess === 'public'} onChange={() => { setRoomAccess('public'); setError('') }} />
                      {t('platform.roomAccessPublic')}
                    </label>
                    <label>
                      <input type="radio" name="room-access" value="invited" checked={roomAccess === 'invited'} onChange={() => { setRoomAccess('invited'); setError('') }} />
                      {t('platform.roomAccessInvited')}
                    </label>
                  </div>
                  {roomAccess === 'invited' && (
                    <div className="room-invitations">
                      <label htmlFor="invited-players">{t('platform.invitedPlayerIdsLabel')}</label>
                      <RoomInvitePicker value={invitedPlayers} onChange={value => { setInvitedPlayers(value); setError('') }} />
                      <p id="invited-players-hint" className="community-deck-toggle-hint">
                        {t('platform.invitedPlayerIdsHint', { count: String(invitedCount) })}
                      </p>
                    </div>
                  )}
                </fieldset>
              )}
              <div className="player-select-label">{t('platform.draftModeLabel')}</div>
              <div className="player-select-options">
                <button
                  type="button"
                  className={`player-select-btn${draftMode === 'none' ? ' active' : ''}`}
                  onClick={() => setDraftMode('none')}
                >
                  {t('platform.draftModeNone')}
                </button>
                <button
                  type="button"
                  className={`player-select-btn${draftMode === 'simultaneous' ? ' active' : ''}`}
                  onClick={() => setDraftMode('simultaneous')}
                >
                  {t('platform.draftModeSimultaneous')}
                </button>
              </div>
              {draftMode === 'simultaneous' && (
                <>
                  <div className="player-select-label">{t('platform.draftPoolSizeLabel')}</div>
                  <div className="player-select-options">
                    {([7, 8, 9, 10] as const).map(n => (
                      <button
                        key={n}
                        type="button"
                        className={`player-select-btn${draftPoolSize === n ? ' active' : ''}`}
                        onClick={() => setDraftPoolSize(n)}
                      >
                        {t('platform.draftPoolSizeOption', { n: String(n) })}
                      </button>
                    ))}
                  </div>
                </>
              )}
              {showCommunityDeckToggle && (
                <>
                  <label className="community-deck-toggle">
                    <input
                      type="checkbox"
                      checked={!isClassic && enableCommunityDeck}
                      disabled={isClassic}
                      aria-describedby={isClassic ? incompatibilityHintId : undefined}
                      onChange={(e) => setEnableCommunityDeck(e.target.checked)}
                    />
                    <span>
                      {translateMessage(locale, "ui.copy.client_app_LobbyPage_tsx.enable_community_cards_community_deck_3250b6")}<br />
                      <span className="community-deck-toggle-hint">
                        {translateMessage(locale, "ui.copy.client_app_LobbyPage_tsx.these_cards_are_submitted_through_workshop_and_a2b6bf")}</span>
                    </span>
                  </label>
                </>
              )}
              <label className="community-deck-toggle">
                <input
                  type="checkbox"
                  checked={enableSnakeOpening}
                  onChange={(e) => setEnableSnakeOpening(e.target.checked)}
                />
                <span>
                  {t('platform.snakeOpening')}
                  <br />
                  <span className="community-deck-toggle-hint">{t('platform.snakeOpeningHint')}</span>
                </span>
              </label>
              <label className="community-deck-toggle">
                <input
                  type="checkbox"
                  checked={!isClassic && enableParentCards}
                  disabled={isClassic}
                  aria-describedby={isClassic ? incompatibilityHintId : undefined}
                  onChange={(e) => setEnableParentCards(e.target.checked)}
                />
                <span>{t('platform.enableParentCards')}</span>
              </label>
              <label className="community-deck-toggle">
                <input
                  type="checkbox"
                  checked={!isClassic && enableThroughTheSeasons}
                  disabled={isClassic}
                  aria-describedby={isClassic ? incompatibilityHintId : undefined}
                  onChange={(e) => setEnableThroughTheSeasons(e.target.checked)}
                />
                <span>{t('platform.enableThroughTheSeasons')}</span>
              </label>
              <label className="community-deck-toggle">
                <input
                  type="checkbox"
                  checked={!isClassic && enableFarmersOfTheMoor}
                  disabled={isClassic}
                  aria-describedby={isClassic ? incompatibilityHintId : undefined}
                  onChange={(e) => {
                    setEnableFarmersOfTheMoor(e.target.checked)
                    if (!e.target.checked) {
                      setAllowIncompleteFarmersOfTheMoorMinorDeal(false)
                      setEnableMoorBalanceRules(false)
                    }
                  }}
                />
                <span>{t('platform.enableFarmersOfTheMoor')}</span>
              </label>
              {!isClassic && enableFarmersOfTheMoor && (
                <label className="community-deck-toggle">
                  <input type="checkbox" checked={enableMoorBalanceRules}
                    aria-label={t('platform.moorBalanceRules')}
                    onChange={event => setEnableMoorBalanceRules(event.target.checked)} />
                  <span className="community-deck-toggle-label">
                    <span>{t('platform.moorBalanceRules')}</span>
                    <span className="community-deck-toggle-hint">{t('platform.moorBalanceRulesHint')}</span>
                  </span>
                </label>
              )}
              {!isClassic && enableFarmersOfTheMoor && (
                <label className="community-deck-toggle">
                  <input
                    type="checkbox"
                    checked={allowIncompleteFarmersOfTheMoorMinorDeal}
                    onChange={(e) => setAllowIncompleteFarmersOfTheMoorMinorDeal(e.target.checked)}
                  />
                  <span>{t('platform.allowIncompleteFarmersOfTheMoorMinorDeal')}</span>
                </label>
              )}
              {irrigationEnabled && (
                <label className="community-deck-toggle">
                  <input
                    type="checkbox"
                    checked={!isClassic && enableIrrigation}
                    disabled={isClassic}
                    aria-describedby={isClassic ? incompatibilityHintId : undefined}
                    onChange={(e) => setEnableIrrigation(e.target.checked)}
                  />
                  <span>{t('platform.enableIrrigation')}</span>
                </label>
              )}
              <div className="player-select-actions">
                <button type="button" className="btn-primary" onClick={handleCreateGame} disabled={deckPoolBlocked || roomCreation.creating}>
                  {t(selectMode === 'hotseat' ? 'platform.startHotseat' : 'platform.createGame')}
                </button>
                <button type="button" className="btn-link" onClick={() => setSelectMode(null)}>
                  {t('platform.cancel')}
                </button>
              </div>
            </div>
          )}
        </Section>

        <Section variant="parchment" icon="🚪" title={t('platform.joinGame')}>
          <div className="join-form">
            <input
              type="text"
              value={joinRoomId}
              onChange={e => { setJoinRoomId(e.target.value); setError('') }}
              placeholder={t('platform.joinRoomPlaceholder')}
              onKeyDown={e => e.key === 'Enter' && handleJoinRoom()}
            />
            <button type="button" className="btn-primary" onClick={handleJoinRoom}>{t('platform.joinBtn')}</button>
          </div>
          {error && <div className="form-error" role="alert">{error}</div>}
        </Section>

        <Section variant="parchment" icon="🛠️" title={t('platform.workshop')}>
          <button type="button" className="btn-secondary" onClick={() => setPage('workshop')}>
            {t('platform.enterWorkshop')}
          </button>
        </Section>
      </div>

      {myRooms.length > 0 && (
        <MyActiveGames rooms={myRooms} onResume={handleResumeRoom} />
      )}

      <Section icon="🏠" title={t('platform.activeRooms')} variant="default" className="lobby-rooms">
        {(roomsLoadFailed || (user && myRoomsLoadFailed)) && (
          <div className="form-error" role="alert">
            {t('platform.networkError')}
            {' '}
            <button type="button" className="btn-link" onClick={retryLobbyLoad}>{t('platform.retry')}</button>
          </div>
        )}
        {roomsNotice && <div className="form-error" role="alert">{roomsNotice}</div>}
        {rooms.length === 0 ? (
          <EmptyState
            art="tractor"
            title={t('platform.noActiveRoomsTitle')}
            description={t('platform.noActiveRoomsDesc')}
            action={
              <button type="button" className="btn-secondary" onClick={() => { void handleCopyInviteLink() }}>
                {t('platform.copyInviteLink')}
              </button>
            }
          />
        ) : (
          <ul className="room-list">
            {rooms.map(room => (
              <li key={room.id} className="room-item">
                <span className="room-id">
                  {t('platform.roomLabel', { id: room.id })}
                  {room.access === 'invited' && <small className="room-access-badge">{t('platform.roomAccessInvited')}</small>}
                  {room.cardEdition === 'classic' && <small className="room-access-badge">{t('platform.cardEditionClassic')}</small>}
                </span>
                <span className="room-players">{t(room.teamConfig ? 'team.seatsFilled' : 'platform.playerCount', { current: String(room.playerCount), max: String(room.maxPlayers) })}</span>
                {room.teamConfig && <TeamConfigurationSummary maxPlayers={room.maxPlayers} value={room.teamConfig} />}
                <span className="room-status" data-status={room.status}>
                  {room.status === 'playing' ? t('platform.statusPlaying') : t('platform.statusWaiting')}
                </span>
                {room.status !== 'playing' && room.playerCount < room.maxPlayers && room.createdBy !== user?.id && (
                  <button type="button" className="btn-small" onClick={() => handleJoinExisting(room.id)}>
                    {t('platform.joinBtn')}
                  </button>
                )}
                {room.canSpectate && (
                  <button type="button" className="btn-small" onClick={() => handleJoinExisting(room.id)}>
                    {t('platform.spectateBtn')}
                  </button>
                )}
                {room.createdBy === user?.id && room.status === 'waiting' && (
                  <button type="button" className="btn-small btn-danger-small" onClick={() => handleDissolveRoom(room.id)}>
                    {t('platform.dissolveRoom')}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>

      {endedGames.length ? (
        <Section title={t('platform.gameEnd.history')} variant="default" className="lobby-rooms">
          <ul className="room-list">
            {endedGames.map(game => (
              <li className="room-item" key={game.id}>
                <span className="room-id">{t('platform.roomLabel', { id: game.id })}</span>
                <span>{t(game.outcome === 'terminated' ? 'platform.gameEnd.terminated' : 'platform.gameContext.completedTitle')}</span>
                <a className="btn-small" href={`?room=${encodeURIComponent(game.id)}`}>{t('platform.gameEnd.viewReplay')}</a>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
      <DonateWidgets />
    </div>
  )
}
