import { BoardAppearance } from '../components/board/landscape/BoardAppearance'
import { PublicSandboxAccess, pausePublicSandbox, PUBLIC_SANDBOX_PAUSED_EVENT } from '../local-sandbox/public-access'
import { isPrereleaseClient } from '../services/prerelease-runtime'
import type { MarketplaceTransfer } from '../../shared/contract/marketplace'
import { TeamWaitingRoom } from './TeamWaitingRoom'
import { nextMultihandPlayerId, pendingMultihandInputs, type MultihandInput } from './multihand-seat'
import { MultihandSeatControls } from './MultihandSeatControls'
import { PublicOpeningProgress } from './PublicOpeningProgress'
import { GameEndControls } from './GameEndControls'
import type { RoomColorErrorCode, RoomTeamErrorCode } from '../../shared/contract/protocol/ws'
import { WaitingRoomPlayers } from './WaitingRoomPlayers'
import { buildRoomSearch, roomIdFromQuery } from '../utils/game-room-url'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { useLocale } from '../contexts/LocaleContext'
import { ActionReferencePlayerCount } from '../contexts/ActionReferenceContext'
import { setPage } from '../utils/platform-page-url'
import type { ActionSpace, FarmTilePosition, InteractionCommand, PlayerState, Resource } from '../../shared/contract/types'
import { t, type Locale } from '../../shared/i18n'
import { continuationRestoredMessageKeys } from '../../shared/events/log-mapper'
import { playerPreferences } from '../../shared/domain/player-preferences'
import { getPlayerDisplayName } from '../utils/player-name'
import {
  positionKey,
} from '../../shared/domain/farm'
import { useGameSync } from '../hooks/useGameSync'
import { rehydrateStateForClient } from '../services/rehydrate'
import { useOutcomeRehearsal } from './use-outcome-rehearsal'
import { gameNeedsTurnTab, useTurnTabTitle } from './use-turn-tab-title'
import { interactionFocusRequestKey, useInteractionFocus } from './interaction-focus'
import { getImprovementSelection } from './improvement-selection'
import { useFenceSelectionConfirmation } from './fence-selection-confirmation'
import { useFenceSelectionQuote } from './fence-selection-quote'
import { buildFenceCommitPayload } from './farm-commit-ui'
import { useCardPlayChoice } from '../hooks/useCardPlayChoice'
import { useRoomHistory } from '../hooks/useRoomHistory'
import { HttpGameTransport, WsGameTransport, type GameTransport } from '../services/gameTransport'
import { assertSupportedSetupQuery, isHotseatSetupQuery, parseDraftParamsFromQuery, parseRoomAccessFromQuery } from './game-setup-query'
import { LocalGameTransport } from '../local-sandbox/local-transport'
import { HotseatHandoff } from './HotseatHandoff'
import { nextHotseatDraftSeatId, nextHotseatParentSeatId } from './hotseat-seat'
import { createSandboxStatusReporter, readLocalSandboxConfig } from '../local-sandbox/workshop-launch'
import { createDebouncedSaver, loadResumable, openLocalGameStore } from '../local-sandbox/persistence'
import type { GameSyncPayload } from '../../shared/contract/protocol/game'
import type { MoorSpecialActionCardState, MoorSpecialActionId } from '../../shared/moor/types'
import { isMoorTerrainAction } from '../../shared/projections/moor-special-actions'
import { playerCanBuildPalisades } from '../utils/player-palisades'
import { DevPanel } from '../components/dev/DevPanel'
import { ActionBoard } from '../components/board/ActionBoard'
import { actionBoardRailWidth } from '../components/board/action-board-rail'
import { SeasonsBoard } from '../components/board/SeasonsBoard'
import { PlayerFarmPanel } from '../components/board/PlayerFarmPanel'
import { DesktopPlayerOverview } from '../components/board/DesktopPlayerOverview'
import { isBeforeHarvestFeeding } from '../components/board/harvest-need'
import { DesktopPublicFarms } from './DesktopPublicFarms'
import { SectionNav } from './SectionNav'
import { findSectionTarget, ownHandSectionAvailable, scrollSectionIntoView, sectionNavItems } from './section-nav'
import { SpecialActionsPanel } from '../components/board/SpecialActionsPanel'
import { MajorImprovements, type MajorSupplyExpansion } from '../components/board/MajorImprovements'
import { ScoringPad } from '../components/board/ScoringPad'
import { StageBar } from '../components/board/StageBar'
import { CurrentSeason } from '../components/board/SeasonOverview'
import { PlayerTabs } from '../components/board/PlayerTabs'
import { ActionLog } from '../components/board/ActionLog'
import { GameHeader } from '../components/header/GameHeader'
import { InboxButton } from './Inbox'
import { InteractionBar } from '../components/interaction/InteractionBar'
import { BrandMark } from '../components/common/BrandMark'
import { SiteCommunityLinks } from '../components/common/SiteCommunityLinks'
import { GameLoadScreen } from '../components/common/GameLoadScreen'
import { getGameLoadProgress, resolveGameLoadPhase } from './game-load-progress'
import { buildActionBoardProjection, buildFarmBoardProjection } from './farm-board-projection'
import { buildFarmTargetChoiceBindings, getFarmTargetChoices } from './farm-target-choice'
import { PublicEventResourceAnimations } from '../components/effects/PublicEventResourceAnimations'
import { PublicEventCardPassAnimation } from '../components/effects/PublicEventCardPassAnimation'
import { DraftOverlay } from './draft/DraftOverlay'
import { InGameEncyclopedia } from './encyclopedia/InGameEncyclopedia'
import { encyclopediaAttentionWindow } from './encyclopedia/encyclopedia-attention'
import { SoloHandOverlay } from './solo/SoloHandOverlay'
import { SameConfigurationRematch } from './solo/SameConfigurationRematch'
import { ParentSelectionOverlay } from './parents/ParentSelectionOverlay'
import { OrdinaryCardDrawOverlay } from './parents/OrdinaryCardDrawOverlay'
import { useAnimalReorgDraftPresentation } from './animal-reorg-draft-presentation'
import { ExchangeOverlayPresentation, HarvestShortfallDialog } from './exchange-overlay-presentation'
import { useExchangeDraftPresentation } from './exchange-draft-presentation'
import { useReserveCookingDraftPresentation } from './reserve-cooking-draft-presentation'
import { exchangeSourceLabel } from './exchange-source-label'
import { NO_SOW_REMAINING, useFarmSelectionDraftPresentation } from './farm-selection-draft-presentation'
import { getCardMeta } from '../services/card-meta'
import { checkServerAvailability, isServerUnavailableCode, onServerRecovered, useServerAvailability } from '../services/server-availability'
import {
  buildPendingMoorSpecialActionChoiceMaps,
  buildPlaceFarmerChoiceMap,
  buildSelectableOccupationIds,
  allowIncompleteFarmersOfTheMoorMinorDealFromQuery,
  canTakeVisibleMoorSpecialAction,
  enableFarmersOfTheMoorFromQuery,
  enableIrrigationFromQuery,
  enableMoorBalanceRulesFromQuery,
  enableSnakeOpeningFromQuery,
  enableThroughTheSeasonsFromQuery,
  devResourceKeysForState,
  findEnabledCardChoiceValue,
  getPendingMoorSpecialActionChoice,
  getPendingMoorSpecialActionTileChoice,
  getPendingMoorSpecialActionTileKeys,
  hasPendingMoorSpecialActionChoice,
  pendingMoorSpecialActionKey,
  isDevModeAllowedFromQuery,
  maxPlayersFromQuery,
  requestedWsPlayerIdFromQuery,
  playerIdFromWsStatus,
  shouldShowDevPanel,
  splitBoardActionSpaces,
  type FarmCommitType,
  type WsStatus,
} from './game-container-helpers'
import type { WsErrorCode } from './ws-status'
import { classicPoolMessage } from './classic-card-setup'
import {
  collectPrivateEventNotifications,
  type PrivateEventNotification,
} from './private-event-notifications'
import {
  buildEventNotificationStackItems,
} from './public-event-notifications'
import { usePublicEventCuePresentation } from './public-event-cue-presentation'
import {
  buildReplayActionLogPresentation,
  type ReplayTimelineEntry,
  type ReplayTimelineFilter,
} from './replay-action-log-presentation'
import {
  buildInteractionPresentationPlan,
  buildInteractionSubmitCommand,
  interactionChoiceOptions,
  isDomainWaitInteraction,
  type InteractionSubmitCommand,
  type InteractionSubmitDraft,
} from './interaction-presentation'
import {
  buildInteractionBarActions,
  buildInteractionBarModel,
} from './interaction-bar-presentation'
import { GAME_CONTEXT_CHANGED_EVENT } from './GameContextRouter'
import { BugReportBar } from './BugReportBar'

type RoundSlot = { round: number; action?: ActionSpace }
type SelectedSpecialAction = { cardId: string; actionId: MoorSpecialActionId } | null
type OccupationHandDraft = {
  key: string
  cards: readonly string[]
  submittedCards?: readonly string[]
  submitting?: boolean
  submitFailed?: boolean
}

const emptyProjection: Record<string, never> = {}
const emptyOccupationCards: readonly string[] = []
const httpTransportSingleton = new HttpGameTransport()

const setRoomInUrl = (roomId: string) => {
  if (typeof window === 'undefined') return
  const newUrl = `${window.location.pathname}${buildRoomSearch(roomId, window.location.search)}${window.location.hash || ''}`
  window.history.replaceState(null, '', newUrl)
}

const toRequestedPlayerIndex = (playerParam: string | null) => {
  if (!playerParam) return undefined
  const match = /^p(\d+)$/.exec(playerParam)
  if (!match) return undefined
  const playerIndex = Number(match[1]) - 1
  return Number.isInteger(playerIndex) && playerIndex >= 0
    ? playerIndex
    : undefined
}

const useTransportSetup = (
  playerParam: string | null,
  displayName: string | undefined,
  isWsMode: boolean,
  locale: Locale,
  isLocalMode: boolean,
  ownerKey: string,
) => {
  const [wsStatus, setWsStatus] = useState<WsStatus>({ phase: 'idle' })
  const [lastReadyStatus, setLastReadyStatus] = useState<Extract<WsStatus, { phase: 'ready' }> | null>(null)
  const [wsTransport, setWsTransport] = useState<WsGameTransport | null>(null)
  const [wsReady, setWsReady] = useState(false)
  const [localTransport, setLocalTransport] = useState<LocalGameTransport | null>(null)
  const [localReady, setLocalReady] = useState(false)

  const initRef = useRef(false)
  const [recoveryNotice, setRecoveryNotice] = useState(false)
  const [roomTeamError, setRoomTeamError] = useState<RoomTeamErrorCode | null>(null)
  const [roomColorError, setRoomColorError] = useState<RoomColorErrorCode | null>(null)
  const [connectedPlayerIndexes, setConnectedPlayerIndexes] = useState<number[] | null>(null)
  const playerIndexRef = useRef(0)

  useEffect(() => {
    if (!isLocalMode || initRef.current) return
    initRef.current = true

    const config = readLocalSandboxConfig(ownerKey)
    if (!config) {
      window.alert(t(locale, 'platform.localSandboxMissingConfig'))
      return
    }
    const store = openLocalGameStore(ownerKey)
    const saver = createDebouncedSaver(store)
    const sandboxStatus = createSandboxStatusReporter(config.instanceId ?? '', message => {
      if (window.parent !== window) window.parent.postMessage(message, window.location.origin)
    })
    const transport = new LocalGameTransport(config, {
      viewer: { visiblePlayerIds: [], mode: 'debug' },
      onPersist: saver.push,
      onRecovered: ({ error }) => {
        sandboxStatus.recovered(error)
        window.alert(t(locale, 'platform.localSandboxTimeout'))
      },
    })
    window.addEventListener('pagehide', () => { void saver.flush() })
    transport.onSnapshot(payload => sandboxStatus.snapshot(payload.cardWarnings))

    const forceFresh = new URLSearchParams(window.location.search).get('freshSandbox') === '1'

    const init = async () => {
      try {
        if (forceFresh) {
          const params = new URLSearchParams(window.location.search)
          params.delete('freshSandbox')
          const q = params.toString()
          window.history.replaceState(null, '', `${window.location.pathname}${q ? '?' + q : ''}${window.location.hash}`)
        }
        const persisted = forceFresh ? null : await loadResumable(store)
        if (persisted && window.confirm(t(locale, 'platform.localSandboxResume'))) {
          try {
            sandboxStatus.setInstance(persisted.config.instanceId ?? '')
            await transport.startFromPersisted(persisted)
          } catch {
            sandboxStatus.setInstance(config.instanceId ?? '')
            await transport.start()
          }
        } else {
          await transport.start()
        }
        await saver.flush()
        setLocalTransport(transport)
        setLocalReady(true)
      } catch (err) {
        transport.destroy()
        if (isPrereleaseClient()) pausePublicSandbox()
        console.error('[local-sandbox] failed to start:', err)
        const error = err instanceof Error ? err.message : String(err)
        sandboxStatus.failed(error)
        window.alert(error)
      }
    }
    void init()
  }, [isLocalMode, locale, ownerKey])

  useEffect(() => {
    if (isLocalMode || !isWsMode || initRef.current) return
    initRef.current = true
    const params = new URLSearchParams(window.location.search)
    const contextRoomId = params.get('context')
    const roomId = roomIdFromQuery(window.location.search)
    const developmentSlot = !contextRoomId && isDevModeAllowedFromQuery(window.location.search) && /^dev[2-6]$/.test(roomId ?? '')
    const ws = new WsGameTransport(undefined, roomId ?? undefined, toRequestedPlayerIndex(playerParam), { developmentSlot })
    const hadPendingCommands = ws.recoveringCommands
    let hotseat = false
    let receivedRoom = false
    let snapshotRoomId: string | undefined
    let waiting: Extract<WsStatus, { phase: 'waiting' | 'team-waiting' }> | undefined
    let disposed = false
    const ready = () => {
      if (disposed) return
      if (waiting) { setWsReady(false); setWsStatus(waiting); return }
      setWsReady(true)
      const readyStatus = { phase: 'ready' as const, roomId: ws.roomId, viewer: ws.viewer, ...(ws.spectatingEndReason ? { spectatingEndReason: ws.spectatingEndReason } : {}), ...(hotseat ? { hotseat: true } : {}) }
      setLastReadyStatus(readyStatus)
      setWsStatus(readyStatus)
    }
    setWsTransport(ws)
    const offStatus = ws.onConnectionStatus(status => {
      if (disposed) return
      if (status.phase === 'connecting' || status.phase === 'reconnecting' || status.phase === 'recovering') {
        snapshotRoomId = undefined
        setWsReady(false)
        setWsStatus({ phase: status.phase === 'connecting' ? 'connecting' : 'reconnecting' })
      } else if (status.phase === 'stopped' && ws.viewer.kind === 'spectator' && ws.spectatingEndReason) {
        ready()
      } else if (status.phase === 'stopped') {
        setWsReady(false)
        setWsStatus({ phase: 'error', message: status.message, code: status.code as WsErrorCode | undefined })
      } else if (status.phase === 'ready') ready()
    })
    const offRecovery = ws.onRecoveryNotice(() => setRecoveryNotice(true))
    const offEvent = ws.onEvent(msg => {
      if (disposed) return
      if (msg.type === 'stateUpdate' && msg.connectedPlayerIndexes) setConnectedPlayerIndexes(msg.connectedPlayerIndexes)
      else if (msg.type === 'roomJoined') setConnectedPlayerIndexes(msg.players.filter(player => player.connected).map(player => player.playerIndex))
      else if (msg.type === 'roomCreated') setConnectedPlayerIndexes([msg.playerIndex])
      else if (msg.type === 'playerJoined') setConnectedPlayerIndexes(previous => [...new Set([...(previous ?? []), msg.playerIndex])])
      else if (msg.type === 'playerDisconnected') setConnectedPlayerIndexes(previous => previous?.filter(index => index !== msg.playerIndex) ?? null)
      if (msg.type === 'roomSpectated') {
        receivedRoom = true
        hotseat = false
        waiting = undefined
        setRoomInUrl(msg.roomId)
        setWsStatus({ phase: 'joining', roomId: msg.roomId })
      } else if (msg.type === 'spectatingEnded') {
        ready()
      } else if (msg.type === 'teamRoomWaiting') {
        receivedRoom = true; hotseat = false
        setRoomInUrl(msg.roomId); setRoomTeamError(null)
        waiting = { ...msg, phase: 'team-waiting' }
        setWsReady(false); setWsStatus(waiting)
      } else if (msg.type === 'roomCreated' || msg.type === 'roomJoined') {
        receivedRoom = true
        setRoomInUrl(msg.roomId)
        playerIndexRef.current = msg.playerIndex
        hotseat = msg.hotseat === true
        if (msg.maxPlayers !== 1 && (msg.type === 'roomCreated' || msg.status === 'waiting')) {
          waiting = { phase: 'waiting', roomId: msg.roomId, players: msg.type === 'roomCreated' ? [{ playerIndex: msg.playerIndex, name: displayName ?? '', connected: true }] : msg.players, maxPlayers: msg.maxPlayers, playerColors: msg.playerColors,
            colorConfirmationPlayerIndex: msg.type === 'roomJoined' ? msg.colorConfirmationPlayerIndex : undefined }
          setWsReady(false)
          setWsStatus(waiting)
        } else {
          waiting = undefined
          setWsStatus({ phase: 'joining', roomId: msg.roomId })
        }
      } else if (msg.type === 'roomWaiting') {
        setRoomColorError(null)
        setRoomInUrl(msg.roomId)
        waiting = { phase: 'waiting', roomId: msg.roomId, players: msg.players, maxPlayers: msg.maxPlayers, playerColors: msg.playerColors, colorConfirmationPlayerIndex: msg.colorConfirmationPlayerIndex }
        setWsReady(false)
        setWsStatus(waiting)
      } else if (msg.type === 'playerJoined' && waiting?.phase === 'waiting') {
        waiting = { ...waiting, players: [...waiting.players.filter(player => player.playerIndex !== msg.playerIndex), { playerIndex: msg.playerIndex, name: msg.name, connected: true }].sort((a, b) => a.playerIndex - b.playerIndex), maxPlayers: msg.maxPlayers }
        setWsStatus(waiting)
      } else if (msg.type === 'playerDisconnected' && waiting?.phase === 'waiting') {
        waiting = { ...waiting, players: waiting.players.map(player => player.playerIndex === msg.playerIndex ? { ...player, connected: false } : player) }
        setWsStatus(waiting)
      } else if (msg.type === 'gameStarted') {
        waiting = undefined
        if (snapshotRoomId === ws.roomId && ws.connected) ready()
        else setWsStatus({ phase: 'joining', roomId: ws.roomId })
      } else if (msg.type === 'stateUpdate' && msg.sync === 'snapshot') {
        waiting = undefined
        snapshotRoomId = msg.roomId
        setRoomInUrl(msg.roomId)
        if (ws.connected) ready()
      } else if (msg.type === 'error' && (msg.code === 'team_change_failed' || msg.code === 'team_start_failed')) {
        setRoomTeamError(msg.code)
      } else if (msg.type === 'error' && (msg.code === 'color_unavailable' || msg.code === 'color_locked' || msg.code === 'invalid_color' || msg.code === 'color_save_failed' || msg.code === 'color_confirmation_unavailable' || msg.code === 'color_confirmation_failed')) {
        setRoomColorError(msg.code)
      } else if (msg.type === 'error' && !ws.connected) {
        if (roomId && (msg.code === 'context_changed' || msg.code === 'not_participant')) window.dispatchEvent(new Event(GAME_CONTEXT_CHANGED_EVENT))
        if (msg.code !== 'command_pending') setWsStatus({ phase: 'error', message: msg.error, code: msg.code, shortfall: msg.shortfall })
      } else if (msg.type === 'error' && !receivedRoom) {
        setWsStatus({ phase: 'error', message: msg.error, code: msg.code, shortfall: msg.shortfall })
      }
    })
    const init = async () => {
      try {
        if (!roomId) assertSupportedSetupQuery(window.location.search)
        await ws.connect()
        if (disposed || hadPendingCommands) return
        if (roomId) {
          setWsStatus({ phase: 'joining', roomId })
          ws.sendRoomCommand('joinRoom', { roomId: developmentSlot ? ws.roomId : roomId, intent: contextRoomId ? 'resume' : 'join', name: displayName ?? '', requestedPlayerIndex: toRequestedPlayerIndex(playerParam) })
        } else if (!playerParam || playerParam === 'p1') {
          setWsStatus({ phase: 'creating' })
          ws.sendRoomCommand('createRoom', {
            maxPlayers: maxPlayersFromQuery(window.location.search),
            access: parseRoomAccessFromQuery(window.location.search),
            soloHandMode: maxPlayersFromQuery(window.location.search) === 1
              ? params.get('soloHandMode') === 'choose-7' ? 'choose-7' : 'random'
              : undefined,
            name: displayName ?? '',
            hotseat: isHotseatSetupQuery(window.location.search) || undefined,
            enableCommunityDeck: params.get('enableCommunityDeck') === 'true' || undefined,
            enableParentCards: params.get('enableParentCards') === 'true' || undefined,
            draftParents: params.get('draftParents') === 'false' ? false : undefined,
            enableThroughTheSeasons: enableThroughTheSeasonsFromQuery(window.location.search) || undefined,
            enableFarmersOfTheMoor: enableFarmersOfTheMoorFromQuery(window.location.search) || undefined,
            enableIrrigation: enableIrrigationFromQuery(window.location.search) || undefined,
            enableMoorBalanceRules: enableMoorBalanceRulesFromQuery(window.location.search) || undefined,
            allowIncompleteFarmersOfTheMoorMinorDeal: allowIncompleteFarmersOfTheMoorMinorDealFromQuery(window.location.search) || undefined,
            enableSnakeOpening: enableSnakeOpeningFromQuery(window.location.search) || undefined,
            ...(params.get('cardEdition') === 'classic' ? {
              cardEdition: 'classic',
              classicDeckIds: params.get('classicDeckIds')?.split(',').filter(Boolean),
            } : params.get('deckIds') ? {
              deckIds: params.get('deckIds')!.split(',').filter(Boolean),
            } : {}),
            ...parseDraftParamsFromQuery(window.location.search),
          })
        } else setWsStatus({ phase: 'error', message: 'No room in URL. Use the link shared by Player 1.' })
      } catch (error) {
        const errorCode = error && typeof error === 'object' && 'code' in error ? error.code : undefined
        const code = errorCode === 'not_participant' || errorCode === 'login_required' ? errorCode : undefined
        if (!disposed) setWsStatus({ phase: 'error', message: error instanceof Error ? error.message : 'WebSocket connection failed', code })
      }
    }
    void init()
    return () => { disposed = true; offStatus(); offEvent(); offRecovery(); ws.destroy(); initRef.current = false }
  }, [displayName, isLocalMode, isWsMode, playerParam])

  const transport: GameTransport = isLocalMode
    ? (localTransport ?? httpTransportSingleton)
    : isWsMode && wsTransport ? wsTransport : httpTransportSingleton
  const isReady = isLocalMode ? localReady : (!isWsMode || wsReady)
  return {
    connectedPlayerIndexes, transport, wsStatus, lastReadyStatus, isWs: isWsMode, isReady, wsTransport, recoveryNotice, clearRecoveryNotice: () => setRecoveryNotice(false), roomColorError, roomTeamError, changePlayerColor: (color: PlayerState['color']) => {
    setRoomColorError(null)
    try { wsTransport?.sendRoomCommand('setPlayerColor', { color }) } catch { setRoomColorError('color_save_failed') }
  } }
}

const COMPACT_INTERACTION_MEDIA = '(max-width: 900px), (max-height: 500px)'

const getIsMobileViewport = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(max-width: 900px)').matches

const getIsCompactInteractionViewport = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia(COMPACT_INTERACTION_MEDIA).matches

const FINAL_ROOM_MESSAGES = new Set(['gameTerminated', 'roomDissolved', 'roomTerminatedCardTakedown', 'spectatingEnded', 'Transport destroyed'])

export const GameContainerApi = ({ workshopSandbox = false }: { workshopSandbox?: boolean }) => {
  const currentUrlParams = new URLSearchParams(window.location.search)
  const roomId = roomIdFromQuery(window.location.search)
  const isLocalMode = currentUrlParams.get('localSandbox') === '1'
  const isWsMode = !isLocalMode && (roomId !== null || currentUrlParams.get('transport') === 'ws')
  const isEmbedded = currentUrlParams.get('embedded') === '1'
  const [hotseatSeatConfirmed, setHotseatSeatConfirmed] = useState<string | null>(null)
  const [gameEndMenuAlert, setGameEndMenuAlert] = useState(false)

  const requestedPlayerId = useMemo(() => requestedWsPlayerIdFromQuery(window.location.search), [])
  const lockedViewPlayerId = requestedPlayerId
  const { locale } = useLocale()
  const { user } = useAuth()
  const [publicSandboxPaused, setPublicSandboxPaused] = useState(false)
  useEffect(() => {
    if (!isPrereleaseClient() || isWsMode) return
    const pause = () => setPublicSandboxPaused(true)
    window.addEventListener(PUBLIC_SANDBOX_PAUSED_EVENT, pause)
    const config = readLocalSandboxConfig(user?.id ?? 'anon')
    const access = !isLocalMode && config?.publicInputs ? new PublicSandboxAccess(config.publicInputs) : undefined
    if (access) void access.start().catch(pausePublicSandbox)
    return () => { access?.stop(); window.removeEventListener(PUBLIC_SANDBOX_PAUSED_EVENT, pause) }
  }, [isWsMode, isLocalMode, user?.id])
  const { connectedPlayerIndexes, transport, wsStatus, lastReadyStatus, isWs, isReady, wsTransport, recoveryNotice, clearRecoveryNotice, roomColorError, roomTeamError, changePlayerColor } = useTransportSetup(
    requestedPlayerId,
    user?.displayNameIsDefault ? undefined : user?.displayName,
    isWsMode,
    locale,
    isLocalMode,
    user?.id ?? 'anon',
  )
  const live = useGameSync()
  const { error, historyWindow, privateEvents, waitingSeatIndexes, applySnapshot } = live
  const roomHistory = useRoomHistory(transport, live.state, historyWindow)
  const privateEventNotificationBatchSeqRef = useRef(0)
  const privateEventNotificationTimersRef = useRef<number[]>([])
  const [privateEventNotifications, setPrivateEventNotifications] = useState<PrivateEventNotification[]>([])
  const [persistencePaused, setPersistencePaused] = useState(false)
  const [replayFilter, setReplayFilter] = useState<ReplayTimelineFilter>('all')
  const [selectedReplayKey, setSelectedReplayKey] = useState<string | null>(null)
  const [isReplayPlaying, setIsReplayPlaying] = useState(false)
  const [viewPlayerId, setViewPlayerId] = useState<string | null>(lockedViewPlayerId)
  const [showScoringPad, setShowScoringPad] = useState(false)
  const [dismissedGameOverScoringKey, setDismissedGameOverScoringKey] = useState<string | null>(null)
  const [devMode, setDevMode] = useState(() => isDevModeAllowedFromQuery(window.location.search))
  const [selectedSpecialAction, setSelectedSpecialAction] = useState<SelectedSpecialAction>(null)
  const [inviteCopyStatus, setInviteCopyStatus] = useState<'success' | 'error' | null>(null)
  const [devPlayerIdOverride, setDevPlayerIdOverride] = useState<string | null>(null)
  const [devResource, setDevResource] = useState<keyof Resource>('wood')
  const [devAmount, setDevAmount] = useState(1)
  const [devRound, setDevRound] = useState(1)
  const [isDesktopTable, setIsDesktopTable] = useState(() => typeof window !== 'undefined' && window.matchMedia?.('(min-width: 1101px)').matches || false)
  const [handOutlet, setHandOutlet] = useState<HTMLDivElement | null>(null)
  const [majorSupplyExpansion, setMajorSupplyExpansion] = useState<MajorSupplyExpansion>(null)
  useEffect(() => {
    const query = window.matchMedia?.('(min-width: 1101px)')
    if (!query) return
    const update = () => setIsDesktopTable(query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  const [isMobile, setIsMobile] = useState(getIsMobileViewport)
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(max-width: 900px)')
    const handler = (e: MediaQueryListEvent) => setIsMobile(e.matches)
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }, [])
  const [compactInteraction, setCompactInteraction] = useState(getIsCompactInteractionViewport)
  const [bugReportMenuSlot, setBugReportMenuSlot] = useState<HTMLSpanElement | null>(null)
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia(COMPACT_INTERACTION_MEDIA)
    const handler = (e: MediaQueryListEvent) => setCompactInteraction(e.matches)
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }, [])
  const [devCardId, setDevCardId] = useState('')
  const [resetSeedInput, setResetSeedInput] = useState('')
  const headerRef = useRef<HTMLDivElement | null>(null)
  const [headerHeight, setHeaderHeight] = useState(0)
  const [encyclopediaOpenedIn, setEncyclopediaOpenedIn] = useState<{ window: string | null } | null>(null)
  const encyclopediaOpen = encyclopediaOpenedIn !== null
  const encyclopediaEntryRef = useRef<HTMLButtonElement | null>(null)

  const clearReplayCue = useCallback(() => {
    setSelectedReplayKey(null)
  }, [])

  useEffect(() => () => {
    privateEventNotificationTimersRef.current.forEach((timer) => window.clearTimeout(timer))
    privateEventNotificationTimersRef.current = []
  }, [])

  useEffect(() => {
    if (privateEvents.length === 0) return
    privateEventNotificationBatchSeqRef.current += 1
    const notifications = collectPrivateEventNotifications(
      privateEvents,
      locale,
      `batch-${privateEventNotificationBatchSeqRef.current}`,
    )
    if (notifications.length === 0) return
    setPrivateEventNotifications((current) => [...notifications, ...current].slice(0, 4))
    notifications.forEach((notification) => {
      const timer = window.setTimeout(() => {
        setPrivateEventNotifications((current) =>
          current.filter((entry) => entry.id !== notification.id),
        )
        privateEventNotificationTimersRef.current = privateEventNotificationTimersRef.current.filter((entry) => entry !== timer)
      }, 4500)
      privateEventNotificationTimersRef.current.push(timer)
    })
  }, [privateEvents, locale])

  const wsConnectionLost = isWs && (wsStatus.phase === 'reconnecting' || (wsStatus.phase === 'error'
    && (!wsStatus.code || isServerUnavailableCode(wsStatus.code)) && !FINAL_ROOM_MESSAGES.has(wsStatus.message)
    && !wsStatus.message.startsWith('No room in URL')))
  const viewerStatus = wsStatus.phase === 'ready' ? wsStatus : wsConnectionLost ? lastReadyStatus : null
  const wsAssignedPlayerId = isWs && viewerStatus ? playerIdFromWsStatus(viewerStatus) : null
  const isSpectator = viewerStatus?.viewer.kind === 'spectator'
  const spectatingEndReason = viewerStatus?.spectatingEndReason
  const isHotseat = viewerStatus?.hotseat === true
  const participantViewer = viewerStatus?.viewer.kind === 'participant' ? viewerStatus.viewer : null
  const controlledPlayerIndexes = participantViewer?.controlledPlayerIndexes ?? (participantViewer ? [participantViewer.playerIndex] : [])
  const isMultihand = !isHotseat && live.state?.team?.configuration.mode === 'multihand'
  const multihandRoomId = wsStatus.phase === 'ready' ? wsStatus.roomId : null
  const [preferredMultihandInput, setPreferredMultihandInput] = useState<(MultihandInput & { roomId: string }) | null>(null)
  const pendingMultihand = isMultihand && live.state ? pendingMultihandInputs(live.state, controlledPlayerIndexes) : []
  const multihandPlayerId = isMultihand && live.state ? nextMultihandPlayerId(live.state, live.interaction, controlledPlayerIndexes,
    preferredMultihandInput?.roomId === multihandRoomId ? preferredMultihandInput : null) : null
  const localPlayerId = isMultihand ? multihandPlayerId ?? wsAssignedPlayerId : lockedViewPlayerId ?? wsAssignedPlayerId
  const multihandAudienceKey = multihandPlayerId && wsStatus.phase === 'ready' ? `${wsStatus.roomId}:${multihandPlayerId}` : null
  const [lastMultihandAudienceKey, setLastMultihandAudienceKey] = useState<string | null>(null)
  if (lastMultihandAudienceKey !== multihandAudienceKey) {
    setLastMultihandAudienceKey(multihandAudienceKey)
    if (multihandPlayerId) setViewPlayerId(multihandPlayerId)
  }
  const hotseatRoomId = isHotseat && viewerStatus ? viewerStatus.roomId : null
  const liveSeatIndex = live.interaction.stateId === 'wait' ? live.interaction.playerIndex : live.state?.currentPlayerIndex
  const liveSeatId = liveSeatIndex !== undefined ? live.state?.players[liveSeatIndex]?.id : undefined
  const hotseatAudienceId = isHotseat && live.state
    ? live.state.phase === 'draft' && live.state.draft
      ? nextHotseatDraftSeatId(live.state.draft)
      : live.state.phase === 'parent-selection'
        ? nextHotseatParentSeatId(live.state)
        : liveSeatId ?? null
    : null
  const hotseatAudienceKey = hotseatRoomId && hotseatAudienceId
    ? `${hotseatRoomId}:${hotseatAudienceId}` : null
  const viewingOwnSeat = (viewPlayerId ?? (isHotseat ? liveSeatId : localPlayerId)) === liveSeatId
  const rehearsalAudience = !isWs || (wsStatus.phase === 'ready' && !isSpectator && viewingOwnSeat &&
    (isHotseat ? hotseatSeatConfirmed === hotseatAudienceKey && hotseatAudienceId === liveSeatId
      : liveSeatIndex !== undefined && controlledPlayerIndexes.includes(liveSeatIndex)))
  const rehearsal = useOutcomeRehearsal(transport, rehearsalAudience ? liveSeatIndex ?? null : null)
  const passedCandidate = rehearsal.branch?.status === 'passed' ? rehearsal.branch : null
  const privateView = rehearsal.branch?.response
  const state = privateView ? rehydrateStateForClient(privateView.state) : live.state
  const { interaction, scores, historyLength, hasActionStartSnapshot } = privateView ?? live
  const teamScores = privateView ? privateView.teamScores ?? [] : live.teamScores
  const pastureCapacities = privateView ? privateView.pastureCapacities ?? emptyProjection : live.pastureCapacities
  const actionAvailability = privateView ? privateView.actionAvailability ?? emptyProjection : live.actionAvailability
  const cardAvailability = privateView ? privateView.cardAvailability ?? emptyProjection : live.cardAvailability
  const input = rehearsal.commands
  const currentPlayer = state?.players[state.currentPlayerIndex] ?? null
  const defaultDevPlayerId = viewPlayerId ?? currentPlayer?.id ?? ''
  const devPlayerId = devPlayerIdOverride ?? defaultDevPlayerId
  const setDevPlayerId = useCallback((value: string) => {
    setDevPlayerIdOverride(value)
  }, [])
  const respondingSeat = passedCandidate ? liveSeatIndex : interaction.stateId === 'wait' ? interaction.playerIndex : undefined
  const activePlayer = isMultihand && multihandPlayerId && (state?.phase === 'draft' || state?.phase === 'parent-selection')
    ? state.players.find(player => player.id === multihandPlayerId) ?? currentPlayer
    : respondingSeat === undefined ? currentPlayer : state?.players[respondingSeat] ?? currentPlayer
  const selfPlayer = isSpectator ? null : isWs && localPlayerId && !isHotseat && !privateView
    ? state?.players.find((p) => p.id === localPlayerId) ?? currentPlayer
    : activePlayer
  const viewedPlayer = state?.players.find((p) => p.id === viewPlayerId) ?? selfPlayer ?? currentPlayer
  const targetFarmOwnerId = interaction.stateId === 'wait' && interaction.request.kind === 'farm-select'
    ? interaction.request.farmOwnerPlayerId : undefined
  const targetFarmOwner = state?.players.find(player => player.id === targetFarmOwnerId)
  const displayPlayer = targetFarmOwner ?? (isWs
    ? ((viewPlayerId ? viewedPlayer : selfPlayer ?? currentPlayer) ?? state?.players[0] ?? null)
    : (selfPlayer ?? currentPlayer ?? state?.players[0] ?? null))
  const isPublicFarmView = isHotseat && !targetFarmOwner && displayPlayer?.id !== activePlayer?.id
  const lastHotseatAudienceRef = useRef<string | null>(null)
  useLayoutEffect(() => {
    if (!hotseatAudienceKey || lastHotseatAudienceRef.current === hotseatAudienceKey) return
    lastHotseatAudienceRef.current = hotseatAudienceKey
    setHotseatSeatConfirmed(null)
    setEncyclopediaOpenedIn(null)
  }, [hotseatAudienceKey])
  const confirmHotseatSeat = (playerId: string) => {
    if (!hotseatRoomId) return
    setHotseatSeatConfirmed(`${hotseatRoomId}:${playerId}`)
    setViewPlayerId(playerId)
  }
  const isMyTurn = !!(activePlayer && selfPlayer && activePlayer.id === selfPlayer.id)
  const isInteractive = !passedCandidate && !rehearsal.pending && !isSpectator && (isHotseat
    ? !persistencePaused && !!activePlayer && hotseatSeatConfirmed === hotseatAudienceKey && !isPublicFarmView
    : isWs
      ? !persistencePaused && (!isWs || wsStatus.phase === 'ready') && !!(activePlayer && selfPlayer && displayPlayer &&
           activePlayer.id === selfPlayer.id && (displayPlayer.id === selfPlayer.id || displayPlayer.id === targetFarmOwner?.id))
      : !!(activePlayer && displayPlayer))
  const hasGameView = !!(state && currentPlayer && displayPlayer)
  const serverAvailability = useServerAvailability()
  useEffect(() => { if (wsConnectionLost) void checkServerAvailability() }, [wsConnectionLost])
  const connectionStopped = wsConnectionLost && wsStatus.phase === 'error'
  useEffect(() => connectionStopped ? onServerRecovered(() => window.location.reload()) : undefined, [connectionStopped])
  const serverMaintenance = wsConnectionLost && serverAvailability === 'unavailable'
  const openingView = state?.phase === 'solo-hand-selection' || state?.phase === 'draft' || state?.phase === 'parent-selection'
  const hotseatHandoffPending = isHotseat && hotseatSeatConfirmed !== hotseatAudienceKey
  const maintenanceOverBoard = serverMaintenance && hasGameView && !openingView && !hotseatHandoffPending
  const canResetGame = !rehearsal.inProgress && !rehearsal.pending && !isSpectator && hasGameView && !persistencePaused && (!isWs || wsStatus.phase === 'ready') &&
    (!isHotseat || isInteractive) &&
    (!isWs || isHotseat || selfPlayer?.id === displayPlayer?.id)
  const bugReportRoomId = !isSpectator && isWs && wsStatus.phase === 'ready'
    ? wsStatus.roomId
    : null
  const bugReportBar = bugReportRoomId
    ? (
      <BugReportBar
        roomId={bugReportRoomId}
        variant={compactInteraction ? 'menu-item' : 'floating'}
        menuContainer={compactInteraction ? bugReportMenuSlot : undefined}
      />
    )
    : null
  const ordinaryPlay = !!state && state.phase === 'playing' && !state.gameOver
  const respondingSeatIndex = state && activePlayer ? state.players.findIndex(player => player.id === activePlayer.id) : -1
  const turnReminderSeats = ordinaryPlay && respondingSeatIndex >= 0
    ? [respondingSeatIndex]
    : (waitingSeatIndexes ?? [])
  const mySeatIndex = controlledPlayerIndexes.find(index => turnReminderSeats.includes(index))
    ?? (ordinaryPlay ? null : participantViewer?.playerIndex ?? null)
  useTurnTabTitle(gameNeedsTurnTab(isHotseat, mySeatIndex, turnReminderSeats))

  useLayoutEffect(() => {
    if (!hasGameView) return
    const node = headerRef.current
    if (!node) return

    const updateHeaderHeight = () => {
      const nextHeight = Math.ceil(node.getBoundingClientRect().height)
      setHeaderHeight((current) => (current === nextHeight ? current : nextHeight))
    }

    updateHeaderHeight()

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateHeaderHeight)
      return () => window.removeEventListener('resize', updateHeaderHeight)
    }

    const observer = new ResizeObserver(() => {
      updateHeaderHeight()
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [hasGameView])

  const placeFarmerChoiceBySpaceId = useMemo(
    () =>
      isDomainWaitInteraction(interaction)
        ? buildPlaceFarmerChoiceMap(interaction.promptKey, interactionChoiceOptions(interaction))
        : new Map(),
    [interaction],
  )
  const interactionPresentationPlan = useMemo(
    () => buildInteractionPresentationPlan(interaction),
    [interaction],
  )
  const occupationSelection = interactionPresentationPlan.kind === 'occupation-hand-selection'
    ? interactionPresentationPlan.selection : null
  const automaticOccupationCards = occupationSelection && occupationSelection.minSelections > 0 &&
    occupationSelection.minSelections === occupationSelection.selectableCards.length &&
    occupationSelection.maxSelections >= occupationSelection.selectableCards.length
    ? occupationSelection.selectableCards : undefined
  const improvementSelection = getImprovementSelection(interaction, activePlayer?.minorHand ?? [], state?.availableMajorImprovements ?? [])
  const canPresentInteractionFocus = !(rehearsal.inProgress && !privateView) && hasGameView && !persistencePaused && (!isWs || wsStatus.phase === 'ready') &&
    (!isHotseat || hotseatSeatConfirmed === hotseatAudienceKey) && !encyclopediaOpen
  const interactionFocus = useInteractionFocus({
    interaction,
    targetOverride: automaticOccupationCards ? 'controls' : improvementSelection?.target,
    playerId: activePlayer?.id ?? '',
    canFocus: canPresentInteractionFocus && (!isWs || isHotseat || activePlayer?.id === selfPlayer?.id),
    canReturnToActions: canPresentInteractionFocus,
    onViewPlayer: setViewPlayerId,
    localRequest: passedCandidate ? { key: passedCandidate.id, target: 'controls' } : selectedSpecialAction && isMoorTerrainAction(selectedSpecialAction.actionId)
      ? { key: `terrain:${selectedSpecialAction.cardId}:${selectedSpecialAction.actionId}`, target: 'farm' }
      : undefined,
  })
  const highlightedHandCardId =
    isInteractive && interaction.stateId === 'wait' && typeof interaction.promptParams?.cardId === 'string'
      ? interaction.promptParams.cardId
      : undefined
  const pendingMoorSpecialActionChoices = useMemo(
    () =>
      interactionPresentationPlan.kind === 'moor-special-action'
        ? interactionPresentationPlan.choices
        : buildPendingMoorSpecialActionChoiceMaps(),
    [interactionPresentationPlan],
  )
  const farmSelectionDraft = useFarmSelectionDraftPresentation({
    interactionPresentationPlan,
    locale,
    displayPlayer: targetFarmOwner ?? (isHotseat ? activePlayer : displayPlayer),
    players: state?.players,
  })
  const farmInteraction = farmSelectionDraft.farmInteraction
  const selectionInteraction = farmSelectionDraft.selectionInteraction
  const occupationHandInteraction = farmSelectionDraft.occupationHandInteraction
  const setFarmDraftCommitError = farmSelectionDraft.setCommitError
  const setFarmDraftSubmitError = farmSelectionDraft.setSubmitError
  const resetFarmSelectionDraft = farmSelectionDraft.reset
  const fenceRequestKey = farmInteraction?.farmType === 'fence' ? interactionFocusRequestKey(interaction) : null
  const onFenceRejected = useCallback((error: string) => setFarmDraftCommitError('fence', error), [setFarmDraftCommitError])
  const { submit: submitFence, submitting: fenceSubmitting, syncRequest: syncFenceRequest } =
    useFenceSelectionConfirmation(fenceRequestKey, transport, onFenceRejected)
  const fenceQuoteRequest = useMemo(() => {
    if (privateView || !isInteractive || interaction.stateId !== 'wait' || !interaction.requestKey ||
      interaction.request.kind !== 'farm-select' || interaction.request.farm.farmType !== 'fence') return null
    const draft = farmSelectionDraft.submitDraft
    return { playerIndex: interaction.playerIndex, requestKey: interaction.requestKey,
      payload: buildFenceCommitPayload([...(draft.fenceEdges ?? [])], [...(draft.palisadeEdges ?? [])],
        interaction.request.farm.fenceSource, draft.fenceSources ?? {}) }
  }, [farmSelectionDraft.submitDraft, interaction, isInteractive, privateView])
  const fenceQuote = useFenceSelectionQuote({ snapshot: state, request: fenceQuoteRequest, transport })
  const pendingAnimalReorg = useMemo(
    () =>
      interactionPresentationPlan.kind === 'animal-reorg'
        ? {
            playerIndex: interactionPresentationPlan.playerIndex,
            spaceId: interactionPresentationPlan.spaceId,
          }
        : null,
    [interactionPresentationPlan],
  )
  const animalReorgDraft = useAnimalReorgDraftPresentation({
    state,
    pendingAnimalReorg,
  })
  const {
    animalReorg,
    isActive: isReorgActive,
    hasReorgOverflow,
    submitDraft: animalReorgSubmitDraft,
    syncFromInteraction: syncAnimalReorgFromInteraction,
    reset: resetAnimalReorgDraft,
    retainForCooking,
    cancelCooking,
    controls: {
      adjustAnimal: adjustReorgAnimal,
      confirm: confirmAnimalReorgDraft,
      cancelDiscardPrompt: cancelAnimalDiscardPrompt,
    },
  } = animalReorgDraft
  const isInteractionSubmitDraftRejected = useCallback((draft: InteractionSubmitDraft) =>
    buildInteractionSubmitCommand(interaction, draft).kind === 'rejected', [interaction])

  const takeAction = useCallback((space: ActionSpace) => {
    if (!state || !isInteractive) return
    if (interaction.stateId === 'wait') {
      const option = placeFarmerChoiceBySpaceId.get(space.id)
      if (!option || option.disabled) return
      void input.resolveChoice(interaction.playerIndex, option.value).catch((e) => console.error(e))
      return
    }
    if (privateView || interaction.stateId !== 'idle') return
    void transport.takeAction(state.currentPlayerIndex, space.id).catch((e) => console.error('takeAction error', e))
  }, [state, transport, input, privateView, isInteractive, interaction, placeFarmerChoiceBySpaceId])

  const allowedCommands = interaction.allowedCommands as readonly InteractionCommand[]
  const canUndoStep = allowedCommands.includes('undoStep')
  const canUndoAction = allowedCommands.includes('undoAction')
  const gameOverScoringKey = state?.gameOver
    ? `${bugReportRoomId ?? state.gameSeed ?? ''}:${state.round}:${state.nextEventSeq}`
    : null
  const shouldShowScoringPad =
    showScoringPad || (gameOverScoringKey !== null && dismissedGameOverScoringKey !== gameOverScoringKey)
  const showScoring = useCallback(() => {
    setDismissedGameOverScoringKey(null)
    setShowScoringPad(true)
  }, [])
  const closeScoring = useCallback(() => {
    if (gameOverScoringKey !== null) setDismissedGameOverScoringKey(gameOverScoringKey)
    setShowScoringPad(false)
  }, [gameOverScoringKey])

  const undoStep = useCallback(() => {
    if (!isInteractive || !canUndoStep) return
    void input.undoStep().catch((e) => console.error('undo error', e))
  }, [input, isInteractive, canUndoStep])

  const undoAction = useCallback(() => {
    if (!isInteractive || !canUndoAction) return
    void input.undoAction().catch((e) => console.error('undoAction error', e))
  }, [input, isInteractive, canUndoAction])

  const takeAnytimeAction = useCallback((actionId: string) => {
    if (!state || !isInteractive) return
    const targetIdx =
      interaction.stateId === 'wait'
        ? interaction.playerIndex
        : state.currentPlayerIndex
    void input.takeAnytimeAction(targetIdx, actionId).catch((e) => {
      console.error('takeAnytimeAction error', e)
    })
  }, [state, input, isInteractive, interaction])

  const canTakeSpecialAction = useCallback((card: MoorSpecialActionCardState, actionId: MoorSpecialActionId) => {
    if (!state || !currentPlayer || !isInteractive) return false
    if (interaction.stateId === 'wait' && pendingMoorSpecialActionChoices.isActive) {
      return hasPendingMoorSpecialActionChoice(pendingMoorSpecialActionChoices, card.id, actionId)
    }
    if (privateView || interaction.stateId !== 'idle') return false
    return canTakeVisibleMoorSpecialAction(state, currentPlayer, card, actionId)
  }, [currentPlayer, interaction.stateId, isInteractive, pendingMoorSpecialActionChoices, state, privateView])

  const takeImmediateSpecialAction = useCallback((cardId: string, actionId: MoorSpecialActionId) => {
    if (!state || !isInteractive) return
    if (interaction.stateId === 'wait' && pendingMoorSpecialActionChoices.isActive) {
      const option = getPendingMoorSpecialActionChoice(pendingMoorSpecialActionChoices, cardId, actionId)
      if (!option) return
      void input.resolveChoice(interaction.playerIndex, option.value).catch((e) => {
        console.error('resolveChoice error', e)
      })
      return
    }
    if (privateView || interaction.stateId !== 'idle') return
    void transport.takeSpecialAction(state.currentPlayerIndex, cardId, actionId).catch((e) => {
      console.error('takeSpecialAction error', e)
    })
  }, [interaction, isInteractive, pendingMoorSpecialActionChoices, state, transport, input, privateView])

  const selectTerrainSpecialAction = useCallback((cardId: string, actionId: MoorSpecialActionId) => {
    setSelectedSpecialAction((current) =>
      current?.cardId === cardId && current.actionId === actionId
        ? null
        : { cardId, actionId },
    )
  }, [])

  const takeSpecialAction = useCallback((cardId: string, actionId: MoorSpecialActionId) => {
    if (isMoorTerrainAction(actionId)) {
      selectTerrainSpecialAction(cardId, actionId)
      return
    }
    takeImmediateSpecialAction(cardId, actionId)
  }, [selectTerrainSpecialAction, takeImmediateSpecialAction])

  const setFarmCommitError = useCallback((farmType: FarmCommitType, error?: string) => {
    setFarmDraftCommitError(farmType, error)
  }, [setFarmDraftCommitError])

  const setLocalFarmSubmitError = useCallback((
    farmType: FarmCommitType,
    error: string | { code: string; edges: string[]; newEdges: string[] },
  ) => {
    setFarmDraftSubmitError(farmType, error)
  }, [setFarmDraftSubmitError])

  const runInteractionSubmitCommand = useCallback((
    submitCommand: InteractionSubmitCommand,
    farmType?: FarmCommitType,
  ) => {
    if (!isInteractive || submitCommand.kind === 'none') return false
    if (submitCommand.kind === 'rejected') return true
    if (submitCommand.kind === 'undoStep') {
      void input.undoStep().catch((e) => console.error('undoStep error', e))
      return true
    }
    if (submitCommand.kind === 'localFarmError') {
      setLocalFarmSubmitError(submitCommand.farmType, submitCommand.error)
      return true
    }
    if (submitCommand.kind === 'commitSelection') {
      if (farmType === 'fence' && !privateView) {
        submitFence(submitCommand.playerIndex, submitCommand.payload)
        return true
      }
      void input.commitSelection(submitCommand.playerIndex, submitCommand.payload)
        .then((resp) => {
          if (!resp.ok && resp.interaction && farmType) setFarmCommitError(farmType, resp.error)
        })
        .catch((e) => {
          console.error(e)
          if (farmType) setFarmCommitError(farmType)
        })
      return true
    }
    if (submitCommand.kind === 'resolveChoice') {
      void input
        .resolveChoice(submitCommand.playerIndex, submitCommand.value, submitCommand.payload)
        .catch((e) => console.error(e))
      return true
    }
    if (submitCommand.kind === 'confirmFeed') {
      void input
        .confirmFeed(submitCommand.playerIndex, submitCommand.selections)
        .catch((e) => console.error(e))
      return true
    }
    if (privateView) return true
    if (submitCommand.kind === 'confirmNextPlayer') {
      void transport.confirmNextPlayer().catch((e) => console.error(e))
      return true
    }
    void transport.confirmPlayerSwitch().catch((e) => console.error(e))
    return true
  }, [isInteractive, setFarmCommitError, setLocalFarmSubmitError, submitFence, transport, input, privateView])

  const resolveChoice = useCallback((value: string) => {
    if (!isInteractive) return
    if (!currentPlayer) return
    const submitCommand = buildInteractionSubmitCommand(interaction, {
      value,
      ...farmSelectionDraft.submitDraft,
      ...animalReorgSubmitDraft,
    })
    const farmType =
      interactionPresentationPlan.kind === 'farm-fence-selection' ||
      interactionPresentationPlan.kind === 'farm-canal-selection' ||
      interactionPresentationPlan.kind === 'farm-room-selection' ||
      interactionPresentationPlan.kind === 'farm-stable-selection' ||
      interactionPresentationPlan.kind === 'farm-plow-selection' ||
      interactionPresentationPlan.kind === 'farm-sow-selection'
        ? interactionPresentationPlan.farm.farmType
        : undefined
    if (runInteractionSubmitCommand(submitCommand, farmType)) {
      return
    }
    if (
      interactionPresentationPlan.kind !== 'choice-bar' &&
      interactionPresentationPlan.kind !== 'exchange-center' &&
      interactionPresentationPlan.kind !== 'moor-special-action'
    ) {
      return
    }
    void input
      .resolveChoice(interactionPresentationPlan.pendingChoice.playerIndex, value)
      .catch((e) => console.error(e))
  }, [interaction, interactionPresentationPlan, currentPlayer, animalReorgSubmitDraft, farmSelectionDraft.submitDraft, input, isInteractive, runInteractionSubmitCommand])

  const cardPlayRequestKey = rehearsal.branch
    ? `${rehearsal.branch.id}:${interactionFocusRequestKey(interaction)}` : interactionFocusRequestKey(interaction)
  const [occupationDrafts, setOccupationDrafts] = useState<Partial<Record<'live' | 'rehearsal', OccupationHandDraft>>>({})
  const occupationDraftScope = privateView ? 'rehearsal' : 'live'
  const storedOccupationDraft = occupationDrafts[occupationDraftScope]
  const occupationDraft = storedOccupationDraft?.key === cardPlayRequestKey ? storedOccupationDraft : undefined
  const occupationCards = automaticOccupationCards ?? occupationDraft?.cards ?? emptyOccupationCards
  const submittedOccupationCards = occupationDraft?.submittedCards
  const matchesRehearsalSelection = !occupationHandInteraction || (!!submittedOccupationCards &&
    occupationCards.length === submittedOccupationCards.length &&
    occupationCards.every(card => submittedOccupationCards.includes(card)))
  const toggleOccupationCard = (cardId: string) => {
    if (!isInteractive || !occupationHandInteraction?.selectableCards.includes(cardId)) return
    setOccupationDrafts(previous => {
      const stored = previous[occupationDraftScope]
      const draft = stored?.key === cardPlayRequestKey ? stored : { key: cardPlayRequestKey, cards: [] }
      if (draft.submitting) return previous
      const cards = draft.cards.includes(cardId)
        ? draft.cards.filter(id => id !== cardId)
        : draft.cards.length < occupationHandInteraction.maxSelections ? [...draft.cards, cardId] : draft.cards
      return { ...previous, [occupationDraftScope]: { ...draft, cards } }
    })
  }
  const occupationSelectionRejected = !!occupationHandInteraction && isInteractionSubmitDraftRejected({
    value: 'confirm', occupationCardIds: occupationCards,
  })
  const occupationConfirmDisabled = !isInteractive || !occupationHandInteraction || !!occupationDraft?.submitting ||
    occupationCards.length < occupationHandInteraction.minSelections ||
    occupationSelectionRejected
  const confirmOccupationHand = useCallback(() => {
    if (occupationConfirmDisabled) return
    const command = buildInteractionSubmitCommand(interaction, { value: 'confirm', occupationCardIds: occupationCards })
    if (command.kind !== 'commitSelection') return
    const submitted: OccupationHandDraft = {
      key: cardPlayRequestKey, cards: occupationCards, submittedCards: occupationCards, submitting: true,
    }
    setOccupationDrafts(previous => ({ ...previous, [occupationDraftScope]: submitted }))
    const settle = (ok: boolean) => setOccupationDrafts(previous => previous[occupationDraftScope] === submitted
      ? { ...previous, [occupationDraftScope]: { ...submitted, submitting: false, submitFailed: !ok } }
      : previous)
    void input.commitSelection(command.playerIndex, command.payload).then(response => settle(response.ok), error => {
      console.error(error)
      settle(false)
    })
  }, [cardPlayRequestKey, input, interaction, occupationCards, occupationConfirmDisabled, occupationDraftScope])
  const automaticOccupationAttempt = useRef<string | null>(null)
  useEffect(() => {
    if (!automaticOccupationCards || occupationSelectionRejected) {
      automaticOccupationAttempt.current = null
      return
    }
    if (persistencePaused || occupationConfirmDisabled || automaticOccupationAttempt.current === cardPlayRequestKey) return
    automaticOccupationAttempt.current = cardPlayRequestKey
    confirmOccupationHand()
  }, [automaticOccupationCards, cardPlayRequestKey, confirmOccupationHand, occupationConfirmDisabled, occupationSelectionRejected, persistencePaused])
  const playCardChoice = useCardPlayChoice(cardPlayRequestKey, async value => {
    if (!isInteractive || !isDomainWaitInteraction(interaction) || !interaction.allowedCommands.includes('resolveChoice')) return false
    const choiceValue = findEnabledCardChoiceValue(interactionChoiceOptions(interaction), value)
    if (!choiceValue) {
      if (improvementSelection?.target === 'controls') interactionFocus.returnToTarget()
      return false
    }
    const response = await input.resolveChoice(interaction.playerIndex, choiceValue)
    return response.ok
  })

  const confirmNextPlayer = useCallback(() => {
    if (!isInteractive || privateView) return
    const submitCommand = buildInteractionSubmitCommand(interaction, { value: 'confirm' })
    if (runInteractionSubmitCommand(submitCommand)) return
    void transport.confirmNextPlayer().catch((e) => console.error(e))
  }, [interaction, runInteractionSubmitCommand, transport, isInteractive, privateView])
  const confirmPlayerSwitch = useCallback(() => {
    if (!isInteractive || privateView) return
    const submitCommand = buildInteractionSubmitCommand(interaction, { value: 'confirm' })
    if (runInteractionSubmitCommand(submitCommand)) return
    void transport.confirmPlayerSwitch().catch((e) => console.error(e))
  }, [interaction, runInteractionSubmitCommand, transport, isInteractive, privateView])
  const resetGame = useCallback(() => {
    if (!canResetGame) return
    const parsed = resetSeedInput ? Number(resetSeedInput) : undefined
    const seed = Number.isFinite(parsed) ? parsed : undefined
    if (workshopSandbox && transport === httpTransportSingleton) {
      void httpTransportSingleton.resetSandbox(seed).catch(error => {
        window.alert(error instanceof Error ? error.message : String(error))
      })
      return
    }
    void transport.newGame(seed).catch((e) => console.error(e))
  }, [transport, canResetGame, resetSeedInput, workshopSandbox])

  const pendingEngineBlocked =
    interactionPresentationPlan.kind === 'engine-blocked'
      ? {
          promptKey: interactionPresentationPlan.promptKey,
          promptParams: interactionPresentationPlan.promptParams,
        }
      : null
  const planPendingChoice =
    'pendingChoice' in interactionPresentationPlan
      ? interactionPresentationPlan.pendingChoice
      : null
  const pendingChoice = planPendingChoice
  const farmChoiceOptions = useMemo(() => isInteractive && interactionPresentationPlan.kind === 'choice-bar' && !planPendingChoice?.multiSelect
    ? planPendingChoice?.options ?? [] : [], [isInteractive, interactionPresentationPlan.kind, planPendingChoice])
  const farmChoiceBindings = buildFarmTargetChoiceBindings(farmChoiceOptions, displayPlayer?.id)
  const farmChoiceTargets = useMemo(() => farmChoiceOptions.flatMap((option) => {
    const target = option.target
    return target && !option.disabled && target.playerId === displayPlayer?.id ? [target] : []
  }), [farmChoiceOptions, displayPlayer?.id])
  const farmChoiceKey = JSON.stringify(farmChoiceOptions)
  const [selectedFarmChoice, setSelectedFarmChoice] = useState<{ key: string; tile: FarmTilePosition } | null>(null)
  const farmChoiceAlternatives = selectedFarmChoice?.key === farmChoiceKey
    ? getFarmTargetChoices(farmChoiceBindings, selectedFarmChoice.tile) : []
  const farmChoiceBar = planPendingChoice && farmChoiceTargets.length > 0 ? {
    ...planPendingChoice,
    promptKey: farmChoiceAlternatives.length > 1 ? 'ui.choiceChooseTargetAlternative' : 'ui.choiceClickFarmTarget',
    options: planPendingChoice.options.filter((option) => !option.target || farmChoiceAlternatives.some((alternative) => alternative.value === option.value)),
  } : planPendingChoice
  const currentSelectionRejected = isInteractionSubmitDraftRejected({
    value: 'confirm',
    ...farmSelectionDraft.submitDraft,
  })
  const currentConfirmRejected = isInteractionSubmitDraftRejected({ value: 'confirm' })
  const animalReorgConfirmDisabled = isInteractionSubmitDraftRejected({
    value: 'confirm',
    ...animalReorgSubmitDraft,
  })
  const interactionBarPendingChoice =
    interactionPresentationPlan.kind === 'exchange-center' ||
    interactionPresentationPlan.kind === 'moor-special-action' || automaticOccupationCards
      ? null
      : currentSelectionRejected && farmChoiceBar
        ? {
            ...farmChoiceBar,
            options: farmChoiceBar.options.map((option) =>
              option.value === 'confirm' ? { ...option, disabled: true } : option),
          }
        : farmChoiceBar
  const suppressPendingChoiceOptions = interactionPresentationPlan.kind === 'moor-special-action' || !!occupationHandInteraction
  const pendingNextPlayerIndex =
    interactionPresentationPlan.kind === 'confirm-next-player'
      ? interactionPresentationPlan.nextPlayerIndex
      : null
  const pendingPlayerSwitch =
    interactionPresentationPlan.kind === 'confirm-player-switch'
      ? interactionPresentationPlan
      : null
  const harvestPending = useMemo(
    () =>
      interactionPresentationPlan.kind === 'harvest-feed' && state
        ? {
            playerIndex: interactionPresentationPlan.playerIndex,
            playerName: getPlayerDisplayName(locale, state.players[interactionPresentationPlan.playerIndex]?.name, interactionPresentationPlan.playerIndex, state.players[interactionPresentationPlan.playerIndex]?.nameIsDefault),
            remaining: interactionPresentationPlan.remaining,
            foodUsed: interactionPresentationPlan.foodUsed,
          }
        : null,
    [interactionPresentationPlan, locale, state],
  )
  const heatingPending = useMemo(
    () =>
      interactionPresentationPlan.kind === 'heating' && state
        ? {
            playerName: getPlayerDisplayName(locale, state.players[interactionPresentationPlan.playerIndex]?.name, interactionPresentationPlan.playerIndex, state.players[interactionPresentationPlan.playerIndex]?.nameIsDefault),
            required: interactionPresentationPlan.required,
          }
        : null,
    [interactionPresentationPlan, locale, state],
  )
  const canTakeActionForBoard = useCallback((space: ActionSpace, _player: PlayerState) => {
    if (!state || !currentPlayer || !isInteractive) return false
    if (interaction.stateId === 'wait') {
      const option = placeFarmerChoiceBySpaceId.get(space.id)
      return !!option && !option.disabled
    }
    if (interaction.stateId !== 'idle') return false
    return actionAvailability[space.id] === true
  }, [state, currentPlayer, interaction.stateId, isInteractive, actionAvailability, placeFarmerChoiceBySpaceId])

  const isObservedSceneActive = ordinaryPlay && !isMyTurn && !privateView && state.roundPhase === 'work'
    ? (space: ActionSpace) => {
        if (space.blockedBy?.length || space.roundAvailable > state.round) return false
        if (space.exclusiveUse && space.exclusiveUse.playerId !== currentPlayer?.id) return false
        return space.maxOccupancy === null || space.takenBy.length < (space.maxOccupancy ?? 1)
      }
    : undefined

  const actionSpaces = state?.actionSpaces
  const roundActionOrder = state?.roundActionOrder
  const actionMap = useMemo(() => {
    if (!actionSpaces) return new Map<string, ActionSpace>()
    return new Map(actionSpaces.map((s) => [s.id, s]))
  }, [actionSpaces])
  const actionNames = useMemo(() => {
    if (!actionSpaces) return {}
    return Object.fromEntries(actionSpaces.map((space) => [space.id, space.nameKey]))
  }, [actionSpaces])
  const playerNames = useMemo(() => {
    if (!state) return {}
    return Object.fromEntries(state.players.map((player, index) => [player.id, getPlayerDisplayName(locale, player.name, index, player.nameIsDefault)]))
  }, [locale, state])
  const {
    timelineBuckets: actionLogTimelineBuckets,
    replaySummary,
    replayStepEntries,
    replayFeedback,
  } = useMemo(
    () => buildReplayActionLogPresentation({
      events: roomHistory.events,
      publicEventArchive: roomHistory.publicEventArchive,
      stateLog: roomHistory.log,
      currentRound: state?.round ?? 1,
      locale,
      playerNames,
      actionNames,
      replayFilter,
      selectedReplayKey,
    }),
    [
      actionNames,
      locale,
      playerNames,
      replayFilter,
      selectedReplayKey,
      roomHistory.events,
      roomHistory.log,
      roomHistory.publicEventArchive,
      state?.round,
    ],
  )
  const handleSelectReplayEntry = useCallback((entry: ReplayTimelineEntry) => {
    setSelectedReplayKey(entry.key)
  }, [])
  const handleReplayLatest = useCallback(() => {
    setIsReplayPlaying(false)
    clearReplayCue()
  }, [clearReplayCue])
  const handleReplayStep = useCallback((direction: 'prev' | 'next') => {
    if (replayStepEntries.length === 0) return
    const currentIndex = replayStepEntries.findIndex((entry) => entry.key === selectedReplayKey)
    const nextIndex = direction === 'next'
      ? (currentIndex < 0 ? 0 : Math.min(currentIndex + 1, replayStepEntries.length - 1))
      : (currentIndex < 0 ? replayStepEntries.length - 1 : Math.max(currentIndex - 1, 0))
    const nextEntry = replayStepEntries[nextIndex]
    if (nextEntry) handleSelectReplayEntry(nextEntry)
  }, [handleSelectReplayEntry, replayStepEntries, selectedReplayKey])
  const handleReplayPlayPause = useCallback(() => {
    setIsReplayPlaying((current) => !current)
  }, [])

  const {
    applySnapshotPublicEventCancellations,
    displayPublicEventNotifications,
    displayPublicEventResourceAnimations,
    displayPublicEventCardPassAnimations,
    highlightedActionIds,
    highlightedFarmTileKeys,
    highlightedFenceEdgeIds,
  } = usePublicEventCuePresentation({
    state: live.state,
    scopeKey: wsTransport?.roomId ?? (isLocalMode ? `local:${user?.id ?? 'anon'}` : 'debug'),
    locale,
    replayFeedback,
    displayPlayerId: displayPlayer?.id ?? '',
    playerNames,
  })

  useEffect(() => {
    if (!isReplayPlaying) return
    const timer = window.setTimeout(() => {
      if (replayStepEntries.length === 0) {
        setIsReplayPlaying(false)
        return
      }
      const currentIndex = replayStepEntries.findIndex((entry) => entry.key === selectedReplayKey)
      const nextIndex = currentIndex < 0 ? 0 : currentIndex + 1
      if (nextIndex >= replayStepEntries.length) {
        setIsReplayPlaying(false)
        return
      }
      const nextEntry = replayStepEntries[nextIndex]
      if (nextEntry) handleSelectReplayEntry(nextEntry)
    }, 1200)
    return () => window.clearTimeout(timer)
  }, [handleSelectReplayEntry, isReplayPlaying, replayStepEntries, selectedReplayKey])
  const roundSlots: RoundSlot[] = useMemo(() => {
    if (!roundActionOrder) return []
    return roundActionOrder.map((id, index) => {
      const action = id ? actionMap.get(id) : undefined
      return {
        round: index + 1,
        action: action ?? undefined,
      }
    })
  }, [roundActionOrder, actionMap])
  const { baseActions, seasonActions } = useMemo(
    () => splitBoardActionSpaces(actionSpaces, roundActionOrder),
    [actionSpaces, roundActionOrder],
  )
  const takeSeasonAction = useCallback((spaceId: string) => {
    const space = seasonActions.find((candidate) => candidate.id === spaceId)
    if (space) takeAction(space)
  }, [seasonActions, takeAction])

  const isSelectingFences = pendingChoice?.promptKey === 'ui.interactionFenceSelect'
  const isSelectingCanals = pendingChoice?.promptKey === 'ui.interactionCanalSelect'
  const isSelectingStables = pendingChoice?.promptKey === 'ui.interactionStableSelect'
  const isSelectingRooms = pendingChoice?.promptKey === 'ui.interactionRoomSelect'
  const isSelectingPlow = pendingChoice?.promptKey === 'ui.interactionPlowSelect'
  const isSelectingSow = pendingChoice?.promptKey === 'ui.interactionSowSelect'
  const isSelectingMinor = pendingChoice?.promptKey === 'ui.interactionChooseMinorImprovement' || pendingChoice?.promptKey === 'ui.interactionChooseImprovement'
  const isSelectingOccupation = pendingChoice?.promptKey === 'ui.interactionChooseOccupation'
  const isSelectingImprovementAny = pendingChoice?.promptKey === 'ui.interactionChooseImprovement'
  const pendingChoiceOptions = pendingChoice?.options
  const selectableMinorIds =
    improvementSelection?.minorIds ?? new Set<string>()
  const selectableOccupationIds =
    pendingChoiceOptions && isSelectingOccupation
      ? buildSelectableOccupationIds(pendingChoiceOptions)
      : new Set<string>()
  const selectableMajorIds =
    improvementSelection?.majorIds ?? new Set<string>()

  const cardLabel = useCallback((id: string) => exchangeSourceLabel(locale, id), [locale])

  const exchangeDraft = useExchangeDraftPresentation({
    state,
    pendingChoice,
    interactionPresentationPlan,
    locale,
    cardLabel,
    getCardMeta,
  })
  const resetExchangeDraft = exchangeDraft.reset
  const isBakeExchange = exchangeDraft.bake.isActive
  const isAnytimeExchange = exchangeDraft.anytime.isActive
  const harvestFeedSelections = exchangeDraft.harvest.selections
  const heating = exchangeDraft.harvest.heating
  const harvestFeedConfirmDisabled = isInteractionSubmitDraftRejected({
    value: 'confirm',
    feedSelections: harvestFeedSelections,
  })
  const heatingPayment = heating ? { ...heating.payment, selections: harvestFeedSelections } : undefined
  const heatingConfirmDisabled = isInteractionSubmitDraftRejected({ value: 'confirm', heatingPayment })
  const bakeExchangeChoice = exchangeDraft.bake.choice
  const anytimeExchangeChoice = exchangeDraft.anytime.choice
  const confirmBakeExchange = useCallback(() => {
    if (!pendingChoice || !isBakeExchange || !bakeExchangeChoice) return
    resolveChoice(bakeExchangeChoice)
  }, [bakeExchangeChoice, isBakeExchange, pendingChoice, resolveChoice])
  const confirmAnytimeExchange = useCallback(() => {
    if (!pendingChoice || !isAnytimeExchange || !anytimeExchangeChoice) return
    resolveChoice(anytimeExchangeChoice)
  }, [anytimeExchangeChoice, isAnytimeExchange, pendingChoice, resolveChoice])
  const cancelAnytimeExchange = useCallback(() => {
    if (!pendingChoice || !isAnytimeExchange) return
    resolveChoice('cancel')
  }, [isAnytimeExchange, pendingChoice, resolveChoice])

  const draftRequestKey = useRef<string | null>(null)
  const animalReorgRoom = useRef<string | null>(null)
  const [showHarvestShortfall, setShowHarvestShortfall] = useState(false)
  const livePayload = useRef<GameSyncPayload | null>(null)
  const displayedAttempt = useRef<string | undefined>(undefined)
  const syncInteractionDrafts = useCallback((payload: GameSyncPayload, newContext: boolean) => {
    const nextRequestKey = interactionFocusRequestKey(payload.interaction)
    syncFenceRequest(nextRequestKey, newContext)
    if (newContext) resetAnimalReorgDraft()
    syncAnimalReorgFromInteraction(payload.interaction, payload.state)
    setShowHarvestShortfall(false)
    if (newContext || payload.ok) {
      if (newContext || draftRequestKey.current !== nextRequestKey) {
        setSelectedSpecialAction(null)
        resetFarmSelectionDraft()
      }
      draftRequestKey.current = nextRequestKey
      resetExchangeDraft()
    }
  }, [resetAnimalReorgDraft, resetExchangeDraft, resetFarmSelectionDraft, syncAnimalReorgFromInteraction, syncFenceRequest])
  const handleSnapshot = useCallback((payload: GameSyncPayload, roomId?: string) => {
    const roomChanged = !!roomId && !!animalReorgRoom.current && animalReorgRoom.current !== roomId
    if (roomId) {
      animalReorgRoom.current = roomId
      setRoomInUrl(roomId)
    }
    if (roomChanged || (livePayload.current &&
      interactionFocusRequestKey(livePayload.current.interaction) !== interactionFocusRequestKey(payload.interaction))) {
      setOccupationDrafts(previous => previous.live ? { ...previous, live: undefined } : previous)
    }
    livePayload.current = payload
    applySnapshot(payload)
    applySnapshotPublicEventCancellations(payload)
    if (roomChanged || !displayedAttempt.current) syncInteractionDrafts(payload, roomChanged)
  }, [applySnapshot, applySnapshotPublicEventCancellations, syncInteractionDrafts])
  const attemptId = rehearsal.branch?.id
  useLayoutEffect(() => {
    const changed = attemptId !== displayedAttempt.current
    displayedAttempt.current = attemptId
    if (privateView) syncInteractionDrafts(privateView, changed)
    else if (changed && livePayload.current) syncInteractionDrafts(livePayload.current, true)
  }, [attemptId, privateView, syncInteractionDrafts])

  const snapshotTransport = isWs ? wsTransport : transport
  useEffect(() => {
    if (!snapshotTransport) return
    return snapshotTransport.onSnapshot(handleSnapshot)
  }, [handleSnapshot, snapshotTransport])
  useEffect(() => {
    if (!isReady) return
    transport.getState().catch((e) => { console.error("fetchState failed:", e) })
  }, [transport, isReady])
  useEffect(() => {
    if (!wsTransport) return
    return wsTransport.onPersistenceStatus(setPersistencePaused)
  }, [wsTransport])
  const harvestShortfallMessage = heating && heating.missing > 0
    ? t(locale, 'ui.harvestHeatingShortfallWarning', {
      missing: heating.missing,
      sick: heating.sickWorkers,
    })
    : harvestPending && exchangeDraft.harvest.begging > 0
      ? t(locale, 'ui.harvestFeedShortfallWarning', {
        missing: exchangeDraft.harvest.begging,
        begging: exchangeDraft.harvest.begging,
      })
      : null
  const harvestConfirmDisabled = heating ? heatingConfirmDisabled : harvestFeedConfirmDisabled
  const submitHarvestSettlement = () => {
    if (!isInteractive || harvestConfirmDisabled) return
    if (heating) {
      runInteractionSubmitCommand(buildInteractionSubmitCommand(interaction, { value: 'confirm', heatingPayment }))
      return
    }
    if (interactionPresentationPlan.kind !== 'harvest-feed') return
    const submitCommand = buildInteractionSubmitCommand(interaction, {
      value: 'confirm',
      feedSelections: harvestFeedSelections,
    })
    if (runInteractionSubmitCommand(submitCommand)) return
    void input
      .confirmFeed(interactionPresentationPlan.playerIndex, harvestFeedSelections)
      .catch((e) => console.error(e))
  }
  const confirmHarvestSettlement = () => {
    if (!isInteractive || harvestConfirmDisabled) return
    if (harvestShortfallMessage) {
      setShowHarvestShortfall(true)
      return
    }
    submitHarvestSettlement()
  }

  const fieldPositions = useMemo(() => new Set((displayPlayer?.fields ?? []).map((f) => positionKey({ row: f.row, col: f.col }))), [displayPlayer?.fields])
  const specialTerrainSelectableSet = useMemo(() => {
    if (!selectedSpecialAction || !state || !currentPlayer || !displayPlayer) return new Set<string>()
    if (!isMoorTerrainAction(selectedSpecialAction.actionId)) return new Set<string>()
    if (pendingMoorSpecialActionChoices.isActive) {
      if (!isInteractive || interaction.stateId !== 'wait') return new Set<string>()
      if (displayPlayer.id !== activePlayer?.id) return new Set<string>()
      return getPendingMoorSpecialActionTileKeys(
        pendingMoorSpecialActionChoices,
        selectedSpecialAction.cardId,
        selectedSpecialAction.actionId,
      )
    }
    if (!isInteractive || interaction.stateId !== 'idle') return new Set<string>()
    if (displayPlayer.id !== currentPlayer.id) return new Set<string>()
    const targetKind = selectedSpecialAction.actionId === 'cut-peat' ? 'moor' : 'forest'
    return new Set(
      (displayPlayer.farmTerrain ?? [])
        .filter((tile) => tile.kind === targetKind)
        .map((tile) => positionKey(tile)),
    )
  }, [activePlayer?.id, currentPlayer, displayPlayer, interaction.stateId, isInteractive, pendingMoorSpecialActionChoices, selectedSpecialAction, state])
  const farmBoardProjection = useMemo(
    () => buildFarmBoardProjection({
      displayPlayer,
      interaction,
      farmInteraction: isPublicFarmView ? null : farmInteraction,
      selectionInteraction: isPublicFarmView ? null : selectionInteraction,
      players: state?.players,
      state,
      pastureCapacities,
      animalReorg: isPublicFarmView ? null : animalReorg,
      pendingAnimalReorg: isPublicFarmView ? null : pendingAnimalReorg,
      ...(isPublicFarmView ? {} : farmSelectionDraft.projectionDraft),
      extraPositionSelectableSet: specialTerrainSelectableSet,
      farmChoiceTargets,
    }),
    [
      displayPlayer,
      isPublicFarmView,
      interaction,
      farmInteraction,
      selectionInteraction,
      state,
      pastureCapacities,
      animalReorg,
      pendingAnimalReorg,
      farmSelectionDraft.projectionDraft,
      specialTerrainSelectableSet,
      farmChoiceTargets,
    ],
  )
  const actionBoardProjection = useMemo(
    () => buildActionBoardProjection({
      locale,
      players: state?.players ?? [],
      baseActions,
      roundSlots,
      currentRound: state?.round ?? 1,
    }),
    [baseActions, locale, roundSlots, state?.players, state?.round],
  )
  const { reorgRemaining } = farmBoardProjection
  const reserveCooking = useReserveCookingDraftPresentation({
    interaction,
    zones: animalReorgSubmitDraft.animalReorgZones,
    remaining: reorgRemaining,
    resources: interaction.stateId === 'wait' ? state?.players[interaction.playerIndex]?.resources : undefined,
    isInteractive: isInteractive && !isPublicFarmView && isReorgActive && !hasReorgOverflow,
    locale,
    cardLabel,
  })
  const confirmReserveCooking = async () => {
    if (!reserveCooking.overlay?.canConfirm || interaction.stateId !== 'wait' || !interaction.requestKey) return
    const { requestKey } = interaction
    const command = buildInteractionSubmitCommand(interaction, {
      value: 'cook-reserve',
      ...animalReorgSubmitDraft,
      reserveCookingExchanges: reserveCooking.selections,
    })
    if (command.kind !== 'resolveChoice') return
    retainForCooking(requestKey)
    reserveCooking.close()
    try {
      const response = await input.resolveChoice(command.playerIndex, command.value, command.payload)
      if (!response.ok || (response.interaction?.stateId === 'wait' && response.interaction.requestKey === requestKey)) {
        cancelCooking(requestKey)
        if (response.ok) cancelAnimalDiscardPrompt()
      }
    } catch (error) {
      cancelCooking(requestKey)
      console.error('reserve cooking error', error)
    }
  }

  const confirmAnimalReorg = useCallback(() => {
    confirmAnimalReorgDraft(reorgRemaining, resolveChoice)
  }, [confirmAnimalReorgDraft, reorgRemaining, resolveChoice])
  const wrappedTogglePositionSelection = (tile: FarmTilePosition) => {
    if (!isInteractive) return
    if (farmChoiceTargets.length > 0) {
      const options = getFarmTargetChoices(farmChoiceBindings, tile)
      if (options.length === 1) resolveChoice(options[0]!.value)
      else if (options.length > 1) setSelectedFarmChoice({ key: farmChoiceKey, tile })
      return
    }
    if (selectedSpecialAction && state && isInteractive && interaction.stateId === 'wait' && pendingMoorSpecialActionChoices.isActive) {
      const option = getPendingMoorSpecialActionTileChoice(
        pendingMoorSpecialActionChoices,
        selectedSpecialAction.cardId,
        selectedSpecialAction.actionId,
        tile,
      )
      if (!option) return
      void input.resolveChoice(interaction.playerIndex, option.value).catch((e) => {
        console.error('resolveChoice error', e)
      })
      return
    }
    if (!privateView && selectedSpecialAction && state && isInteractive && interaction.stateId === 'idle') {
      void transport.takeSpecialAction(
        state.currentPlayerIndex,
        selectedSpecialAction.cardId,
        selectedSpecialAction.actionId,
        { tile },
      ).catch((e) => {
        console.error('takeSpecialAction error', e)
      })
      return
    }
    farmSelectionDraft.controls.togglePositionSelection(tile)
  }
  const setViewPlayerIdSafe = useCallback((value: string) => {
    setViewPlayerId(value)
  }, [])

  const futureCardResources = useMemo(() => {
    if (!state) return {}
    const rec: Record<string, { playerId: string; name: string; color: PlayerState['color']; resources: Partial<Resource> }[]> = {}
    state.futureMeeples.forEach((fm) => {
      if (fm.round > state.round) {
        const key = fm.actionId ?? fm.cardId
        if (!rec[key]) rec[key] = []
        const player = state.players.find((p) => p.id === fm.playerId)
        rec[key].push({ playerId: fm.playerId, name: player ? getPlayerDisplayName(locale, player.name, state.players.indexOf(player), player.nameIsDefault) : '', color: player?.color ?? 'red', resources: fm.resources })
      }
    })
    return rec
  }, [locale, state])

  const resourceKeys = devResourceKeysForState(state)

  const applyDevResource = useCallback(async () => {
    if (!devPlayerId || !state) return
    const playerIndex = state.players.findIndex((p) => p.id === devPlayerId)
    if (playerIndex < 0) return
    const player = state.players[playerIndex]
    if (!player) return
    const delta = Number(devAmount ?? 0)
    const nextValue = Math.max(0, (player.resources[devResource] ?? 0) + delta)
    try {
      await transport.devSetResources(playerIndex, { [devResource]: nextValue })
    } catch (e) {
      console.error('applyDevResource error', e)
    }
  }, [devPlayerId, devResource, devAmount, state, transport])

  const applyDevRound = useCallback(() => {
    if (!state || !Number.isFinite(devRound)) return
    void transport.devSetRound(Math.max(1, Math.min(14, Math.floor(devRound)))).catch((e) => console.error('applyDevRound error', e))
  }, [state, devRound, transport])

  const stripCardId = (id: string) => id.trim()

  const playDevCard = useCallback(async () => {
    if (!state || !devPlayerId) return
    const cardId = stripCardId(devCardId)
    if (!cardId) return
    const playerIndex = state.players.findIndex((p) => p.id === devPlayerId)
    if (playerIndex < 0) return
    try {
      const data = await transport.devPlayCard(playerIndex, cardId)
      if (!data.ok) {
        console.error('playDevCard failed:', data.error)
      }
    } catch (e) {
      console.error('playDevCard error', e)
    }
  }, [state, devPlayerId, devCardId, transport])

  const drawDevCard = useCallback(async () => {
    if (!state || !devPlayerId) return
    const cardId = stripCardId(devCardId)
    if (!cardId) return
    const playerIndex = state.players.findIndex((p) => p.id === devPlayerId)
    if (playerIndex < 0) return
    try {
      const data = await transport.devDrawCard(playerIndex, cardId)
      if (!data.ok) {
        console.error('drawDevCard failed:', data.error)
      }
    } catch (e) {
      console.error('drawDevCard error', e)
    }
  }, [state, devPlayerId, devCardId, transport])

  const createDevPasture = useCallback(async () => {
    if (!state || !isInteractive || !devPlayerId) return
    const playerIndex = state.currentPlayerIndex
    const current = state.players[playerIndex]
    if (!current || current.id !== devPlayerId) return
    const clone = JSON.parse(JSON.stringify(
      (await transport.getState({ unredacted: true })).state,
    )) as import('../../shared/contract/types').GameState
    const cp = clone.players.find((p) => p.id === devPlayerId)
    if (!cp) return
    cp.resources.wood = Math.max(0, 6)
    await transport.loadGame(clone)
    await transport.devCreatePasture(playerIndex)
  }, [state, isInteractive, devPlayerId, transport])

  const saveDevState = useCallback(async () => {
    if (!state) return
    try {
      const snapshot = (await transport.getState({ unredacted: true })).state
      const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `open-agricola-round-${snapshot.round}.json`
      link.click()
      URL.revokeObjectURL(url)
    } catch (e) {
      console.error('saveDevState error', e)
    }
  }, [state, transport])

  const loadDevState = useCallback((file: File) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = reader.result
      if (!result) return
      const raw = JSON.parse(String(result)) as import('../../shared/contract/types').GameState
      void transport.loadGame(raw).catch((e) => console.error('loadDevState error', e))
    }
    reader.readAsText(file)
  }, [transport])

  if (isWs && wsStatus.phase !== 'ready' && !maintenanceOverBoard) {
    const wsProgressPhase =
      resolveGameLoadPhase({ wsStatus, hasGameView: false }) ??
      (wsStatus.phase === 'idle' ? 'wsConnecting' : null)

    if (wsProgressPhase) {
      const { percent, labelKey } = getGameLoadProgress(wsProgressPhase)
      return (
        <GameLoadScreen percent={percent} label={t(locale, labelKey)}>
          {persistencePaused ? (
            <div className="ws-status-text" role="alert">
              {t(locale, 'ui.roomPersistencePaused')}
            </div>
          ) : null}
        </GameLoadScreen>
      )
    }

    const isNetworkError = wsStatus.phase === 'error' &&
      (wsStatus.message === 'WebSocket connection failed' || wsStatus.message === 'no WebSocket instance')
    const colorConfirmingPlayer = wsStatus.phase === 'waiting'
      ? wsStatus.players.find(player => player.playerIndex === wsStatus.colorConfirmationPlayerIndex)
      : undefined
    const statusText = serverMaintenance
      ? t(locale, 'platform.serverMaintenance.game')
      : wsStatus.phase === 'reconnecting'
      ? t(locale, 'platform.roomReconnecting')
      : wsStatus.phase === 'team-waiting'
      ? t(locale, 'team.waitingTitle')
      : wsStatus.phase === 'waiting'
      ? colorConfirmingPlayer
        ? t(locale, 'platform.waitingForColorConfirmation', { player: getPlayerDisplayName(locale, colorConfirmingPlayer.name, colorConfirmingPlayer.playerIndex) })
        : t(locale, 'platform.waitingForPlayers')
      : wsStatus.phase === 'error'
        ? wsStatus.shortfall
          ? classicPoolMessage((key, params) => t(locale, key, params), wsStatus.shortfall)
          : wsStatus.message === 'gameTerminated'
          ? t(locale, 'platform.gameEnd.terminated')
          : wsStatus.code === 'invalid_room_access'
          ? t(locale, 'platform.invalidRoomAccess')
          : wsStatus.code === 'invited_player_unavailable'
          ? t(locale, 'platform.invitedPlayerUnavailable')
          : wsStatus.code === 'not_participant'
          ? t(locale, 'platform.roomAccessDenied')
          : wsStatus.code === 'login_required'
          ? t(locale, 'platform.authErrors.not_authenticated')
          : wsStatus.message === 'roomDissolved'
          ? t(locale, 'platform.roomDissolved')
          : wsStatus.message === 'roomTerminatedCardTakedown'
            ? t(locale, 'platform.roomTerminatedCardTakedown')
            : isNetworkError
            ? t(locale, 'platform.roomNetworkError')
            : `Error: ${wsStatus.message}`
        : ''

    const inviteUrl = wsStatus.phase === 'waiting' || wsStatus.phase === 'team-waiting'
      ? `${window.location.origin}${window.location.pathname}${buildRoomSearch(wsStatus.roomId)}`
      : null

    const handleCopyInvite = async () => {
      if (!inviteUrl) return
      setInviteCopyStatus(null)
      try {
        if (!navigator.clipboard) throw new Error('clipboard unavailable')
        await navigator.clipboard.writeText(inviteUrl)
        setInviteCopyStatus('success')
      } catch {
        setInviteCopyStatus('error')
      }
    }

    const handleDissolve = () => {
      if (!wsTransport) return
      if (!window.confirm(t(locale, 'platform.dissolveConfirm'))) return
      wsTransport.sendRoomCommand('dissolveRoom')
      setPage('lobby')
    }

    return (
      <div className="ws-status-screen">
        <div className={`ws-status-card${wsStatus.phase === 'team-waiting' ? ' ws-status-card--team' : ''}`}>
          {!isEmbedded && <div className="site-header-links"><SiteCommunityLinks /></div>}
          {!isEmbedded ? (
            <BrandMark
              title="Open Agricola"
              titleAs="h2"
              className="brand-mark-centered ws-status-brand"
              titleClassName="ws-status-title"
              homeLinkLabel={t(locale, 'platform.backToLobbyPlain')}
            />
          ) : null}
          <div className="ws-status-text" role={wsStatus.phase === 'error' ? 'alert' : undefined}>
            {statusText}
          </div>
          {persistencePaused ? (
            <div className="ws-status-text" role="alert">
              {t(locale, 'ui.roomPersistencePaused')}
            </div>
          ) : null}

          {(wsStatus.phase === 'waiting' || wsStatus.phase === 'team-waiting') && inviteUrl && (
            <div className="ws-invite-panel">
              <div className="ws-invite-label">{t(locale, 'platform.inviteLabel')}</div>
              <div className="ws-invite-url-row">
                <code className="ws-invite-url">{inviteUrl}</code>
                <button
                  type="button"
                  className="btn-primary ws-btn-sm"
                  onClick={() => { void handleCopyInvite() }}
                >
                  {t(locale, 'platform.copy')}
                </button>
              </div>
              {inviteCopyStatus && (
                <div
                  className={`ws-invite-feedback is-${inviteCopyStatus}`}
                  role={inviteCopyStatus === 'error' ? 'alert' : 'status'}
                  aria-live={inviteCopyStatus === 'error' ? 'assertive' : 'polite'}
                >
                  {t(locale, inviteCopyStatus === 'success'
                    ? 'platform.inviteCopySuccess'
                    : 'platform.inviteCopyFailure')}
                </div>
              )}
              <div className="ws-invite-roomid">{t(locale, 'platform.roomIdLabel')}<strong>{wsStatus.roomId}</strong></div>
              {wsStatus.phase === 'team-waiting'
                ? <TeamWaitingRoom value={wsStatus} onChooseTeam={(teamIndex, memberId, swapMemberId) => wsTransport?.sendRoomCommand('setTeam', { teamIndex, memberId, swapMemberId })}
                    onStart={() => wsTransport?.sendRoomCommand('startTeamGame')} disabled={persistencePaused} error={roomTeamError} />
                : <WaitingRoomPlayers players={wsStatus.players} playerColors={wsStatus.playerColors} playerIndex={wsTransport?.playerIndex ?? undefined} onColorChange={changePlayerColor} colorError={roomColorError}
                  colorConfirmationPlayerIndex={wsStatus.colorConfirmationPlayerIndex} onConfirmColor={() => wsTransport?.sendRoomCommand('confirmPlayerColor')} disabled={persistencePaused} />}
              {(wsStatus.phase === 'waiting' || wsStatus.isHost) && <button type="button" className="btn-danger ws-dissolve-btn" onClick={handleDissolve}>
                {t(locale, 'platform.dissolveRoom')}
              </button>}
            </div>
          )}

          {wsStatus.phase === 'error' && (
            <div className="ws-error-actions">
              {wsStatus.code === 'context_changed' ? (
                <button type="button" className="btn-primary" onClick={() => setPage('lobby')}>
                  {t(locale, 'platform.backToLobbyPlain')}
                </button>
              ) : (
                <button type="button" className="btn-primary" onClick={() => window.location.reload()}>
                  {t(locale, 'platform.retry')}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    )
  }

  if (publicSandboxPaused) return <main role="alert"><p>{t(locale, 'platform.publicSandboxPaused')}</p><button type="button" onClick={() => window.location.reload()}>{t(locale, 'platform.retry')}</button></main>

  if (!hasGameView) {
    const fetchPhase =
      resolveGameLoadPhase({ wsStatus: isWs ? wsStatus : undefined, hasGameView: false }) ?? 'fetchingState'
    const { percent, labelKey } = getGameLoadProgress(fetchPhase)
    return <GameLoadScreen percent={percent} label={t(locale, labelKey)} />
  }

  const visiblePrivateNotifications = isPublicFarmView ? [] : isHotseat
    ? privateEventNotifications.filter(notification => notification.recipientPlayerId === hotseatAudienceId)
    : privateEventNotifications
  const restoredOccupationEvent = automaticOccupationCards && occupationSelectionRejected ? state.events.at(-1) : undefined
  const rejectionReason = error === 'protectedObservationRejected' || error === 'commandRejected'
    ? error : restoredOccupationEvent?.type === 'continuation.restored' ? restoredOccupationEvent.reason : null
  const rejectionMessage = !isSpectator && !isPublicFarmView && !privateView && rejectionReason
    ? t(locale, continuationRestoredMessageKeys[rejectionReason]) : null
  const hasRehearsalOffer = !!rehearsal.offerId && error === 'protectedObservationRejected'
  const offerRehearsal = hasRehearsalOffer && matchesRehearsalSelection
  const showOccupationHandAction = occupationHandInteraction &&
    (offerRehearsal || !automaticOccupationCards || (occupationDraft?.submitFailed && !occupationSelectionRejected))
  const failedCandidate = matchesRehearsalSelection ? rehearsal.failedCandidate : undefined
  const requiredAction = rehearsal.requiredActionNameKey ? t(locale, rehearsal.requiredActionNameKey) : undefined
  const startRehearsal = () => { void rehearsal.start() }
  const startRehearsalDisabled = rehearsal.pending || persistencePaused
  const rehearsalNotice = rehearsal.branch ? (
    <div className="interaction-rehearsal interaction-actions" data-testid="outcome-rehearsal-progress">
      <div role="status">
        {t(locale, 'ui.outcomeRehearsalProgress', { position: rehearsal.branch.position, total: rehearsal.branch.total, candidate: cardLabel(rehearsal.branch.candidate) })}
        {passedCandidate && <div>{requiredAction
          ? t(locale, 'ui.outcomeRehearsalPassedWithAction', { action: requiredAction })
          : t(locale, 'ui.outcomeRehearsalPassed')}</div>}
      </div>
      {passedCandidate && <button className="is-primary" type="button" disabled={rehearsal.pending || persistencePaused}
        onClick={() => void rehearsal.nextCandidate()}>
        {t(locale, rehearsal.branch.position === rehearsal.branch.total ? 'ui.outcomeRehearsalFinish' : 'ui.outcomeRehearsalNext')}
      </button>}
      <button type="button" disabled={rehearsal.pending} onClick={() => void rehearsal.abandon()}>
        {t(locale, 'ui.outcomeRehearsalAbandon')}
      </button>
    </div>
  ) : failedCandidate || offerRehearsal ? (
    <div className="interaction-rehearsal interaction-actions">
      {failedCandidate ? (
        <div role="alert">
          {t(locale, requiredAction ? 'ui.outcomeRehearsalFailedWithAction' : 'ui.outcomeRehearsalFailed', {
            candidate: cardLabel(failedCandidate), ...(requiredAction ? { action: requiredAction } : {}),
          })}{' '}{t(locale, 'ui.outcomeRehearsalRestored')}
        </div>
      ) : (
        <div role="status">
          {requiredAction ? t(locale, 'ui.outcomeRehearsalOfferWithAction', { action: requiredAction }) : t(locale, 'ui.outcomeRehearsalOffer')}
        </div>
      )}
      {offerRehearsal && !occupationHandInteraction ? (
        <button type="button" data-testid="outcome-rehearsal-start" disabled={startRehearsalDisabled} onClick={startRehearsal}>
          {t(locale, 'ui.outcomeRehearsalStart')}
        </button>
      ) : null}
    </div>
  ) : occupationSelectionRejected && rejectionMessage ? (
    <div role="alert">{rejectionMessage}</div>
  ) : null
  const generalRejectionMessage = occupationHandInteraction || hasRehearsalOffer || failedCandidate ? null : rejectionMessage
  const notificationStack = generalRejectionMessage || recoveryNotice || persistencePaused || visiblePrivateNotifications.length > 0 || displayPublicEventNotifications.length > 0 ? (
    <div className="event-notifications" role="status" aria-live="polite">
      {generalRejectionMessage && (
        <div role="alert" className="private-event-notification" data-kind="prompt">{generalRejectionMessage}</div>
      )}
      {recoveryNotice ? (
        <div role="alert" className="event-notification">
          {t(locale, 'platform.roomInputChanged')}
          <button type="button" onClick={clearRecoveryNotice}>{t(locale, 'ui.close')}</button>
        </div>
      ) : null}
      {persistencePaused ? (
        <div className="public-event-notification" data-kind="future" role="alert">
          {t(locale, 'ui.roomPersistencePaused')}
        </div>
      ) : null}
      {buildEventNotificationStackItems(visiblePrivateNotifications, displayPublicEventNotifications).map((notification) => (
        <div
          key={notification.id}
          className={notification.className}
          data-kind={notification.kind}
        >
          {notification.message}
        </div>
      ))}
    </div>
  ) : null

  const gameEndControls = !isSpectator && wsTransport && !state.gameOver && !serverMaintenance ? (
    <GameEndControls transport={wsTransport} locale={locale} playerNames={state.players.map(player => player.name)} disabled={persistencePaused || wsStatus.phase !== 'ready'} onProposalChange={setGameEndMenuAlert}
      />
  ) : null

  const preferenceSeatIndex = !isSpectator && selfPlayer && !state.gameOver && !serverMaintenance
    ? state.players.findIndex(player => player.id === selfPlayer.id) : -1
  const preferenceSeat = preferenceSeatIndex >= 0 ? state.players[preferenceSeatIndex] : undefined
  const seatPreferenceToggle = preferenceSeat ? (
    <label className="header-menu-item" title={t(locale, 'ui.preferences.autoResolveReactionsHint')}>
      <input
        type="checkbox"
        data-testid="seat-auto-resolve-reactions"
        checked={playerPreferences(preferenceSeat).autoResolveIndependentReactions}
        disabled={rehearsal.inProgress || rehearsal.pending || persistencePaused || (isWs && wsStatus.phase !== 'ready')}
        onChange={(event) => {
          void transport.setPlayerPreferences(preferenceSeatIndex, {
            autoResolveIndependentReactions: event.target.checked,
          }).catch(() => {})
        }}
      />
      {t(locale, 'ui.preferences.autoResolveReactions')}
    </label>
  ) : null

  const encyclopediaWindow = encyclopediaAttentionWindow({ state, interaction, playerId: selfPlayer?.id })
  const spectatorStatus = isSpectator ? (
    <div className="public-event-notification spectating-status" role="status" data-testid="spectating-status">
      <span>{t(locale, spectatingEndReason ? `platform.spectating.${spectatingEndReason}` : 'platform.spectating.live')}</span>
      <div className="spectating-status__actions">
        <button type="button" className="btn-secondary" onClick={() => setPage('lobby')}>
          {t(locale, 'platform.backToLobbyPlain')}
        </button>
        {spectatingEndReason === 'completed' || spectatingEndReason === 'terminated' ? (
          <button type="button" className="btn-secondary" onClick={() => window.dispatchEvent(new Event(GAME_CONTEXT_CHANGED_EVENT))}>
            {t(locale, 'platform.spectating.replay')}
          </button>
        ) : null}
      </div>
    </div>
  ) : null
  const renderGameHeader = (encyclopediaEntry: boolean) => (
    <>
    <GameHeader
      locale={locale}
      state={state}
      currentPlayer={activePlayer ?? currentPlayer}
      devMode={devMode}
      setDevMode={setDevMode}
      myPlayerName={isHotseat && hotseatAudienceId
        ? playerNames[hotseatAudienceId]
        : selfPlayer ? playerNames[selfPlayer.id] : null}
      isMyTurn={isMyTurn}
      embedded={isEmbedded}
      menuExtra={<>{compactInteraction && !openingView ? (
        <button
          type="button"
          className="header-menu-item header-menu-action"
          data-close-header-menu
          onClick={showScoring}
        >
          {t(locale, 'ui.scoringPadButton')}
        </button>
      ) : null}{bugReportRoomId ? (
        <span ref={setBugReportMenuSlot} style={{ display: 'contents' }} />
      ) : null}<BoardAppearance locale={locale} />{seatPreferenceToggle}{!isEmbedded && user ? <InboxButton className="header-menu-item" /> : null}{gameEndControls}</>}
      menuAlert={gameEndMenuAlert}
      onOpenEncyclopedia={encyclopediaEntry ? () => setEncyclopediaOpenedIn({ window: encyclopediaWindow }) : undefined}
      encyclopediaEntryRef={encyclopediaEntry ? encyclopediaEntryRef : undefined}
    />
    {spectatorStatus}
    </>
  )
  const gameHeader = renderGameHeader(true)
  const multihandControls = isMultihand && state && selfPlayer && multihandRoomId
    ? <MultihandSeatControls state={state} locale={locale} controlledPlayerIndexes={controlledPlayerIndexes}
        pending={pendingMultihand} operatingPlayerId={selfPlayer.id}
        onChoose={input => setPreferredMultihandInput({ ...input, roomId: multihandRoomId })} />
    : null
  const hotseatHandoff = (playerId: string) => (
    <div className={`app app--handoff${isEmbedded ? ' app--embedded' : ''}`}>
      {renderGameHeader(false)}
      <HotseatHandoff
        playerName={playerNames[playerId] ?? playerId}
        locale={locale}
        onConfirm={() => confirmHotseatSeat(playerId)}
      />
    </div>
  )
  const withEncyclopedia = (game: ReactElement) => (
    <ActionReferencePlayerCount.Provider value={state.players.length}>
      {game}
      {encyclopediaOpenedIn ? (
        <InGameEncyclopedia
          locale={locale}
          openedWindow={encyclopediaOpenedIn.window}
          attentionWindow={encyclopediaWindow}
          onClose={() => {
            setEncyclopediaOpenedIn(null)
            encyclopediaEntryRef.current?.focus({ preventScroll: true })
          }}
        />
      ) : null}
    </ActionReferencePlayerCount.Provider>
  )

  if (state.phase === 'solo-hand-selection') {
    const waiting = interaction.stateId === 'wait' && interaction.request.kind === 'solo-hand-selection'
      ? { groups: interaction.request.groups, playerIndex: interaction.playerIndex,
          canSubmit: interaction.allowedCommands.some(command => command === 'submitSoloHandSelection') }
      : null
    return withEncyclopedia(
      <div className={`app app--setup${isEmbedded ? ' app--embedded' : ''}`}>
        {gameHeader}
        {multihandControls}
        {notificationStack}
        {bugReportBar}
        {waiting?.canSubmit ? (
          <SoloHandOverlay key={`${wsTransport?.roomId ?? roomId ?? state.gameSeed}:${JSON.stringify(waiting.groups)}`}
            groups={waiting.groups} locale={locale}
            onSubmit={async selection => {
              const response = await transport.soloHandSubmit(waiting.playerIndex, selection)
              if (!response.ok) throw new Error(response.error ?? 'Starting hand rejected')
            }} />
        ) : <GameLoadScreen percent={90} label={t(locale, 'solo.checking')} />}
      </div>
    )
  }

  if (isSpectator && (state.phase === 'draft' || state.phase === 'parent-selection')) {
    return withEncyclopedia(<div className={`app app--setup${isEmbedded ? ' app--embedded' : ''}`}>
      {gameHeader}
      {notificationStack}
      <PublicOpeningProgress state={state} locale={locale} connectedPlayerIndexes={connectedPlayerIndexes} />
    </div>)
  }

  if (state.phase === 'draft' && state.draft) {
    const hotseatSeatId = isHotseat ? nextHotseatDraftSeatId(state.draft) : null
    const meId = (isWs && localPlayerId && !isHotseat)
      ? localPlayerId
      : (hotseatSeatId ?? selfPlayer?.id ?? state.players[0]?.id ?? '')
    if (hotseatSeatId && hotseatSeatConfirmed !== hotseatAudienceKey) return hotseatHandoff(hotseatSeatId)
    return withEncyclopedia(
      <div className={`app app--setup${isEmbedded ? ' app--embedded' : ''}`}>
        {gameHeader}
        {multihandControls}
        {notificationStack}
        {bugReportBar}
        <DraftOverlay
          connectedPlayerIndexes={connectedPlayerIndexes}
          state={state}
          meId={meId}
          locale={locale}
          onSubmit={async (pick) => {
            try {
              await transport.draftSubmit(meId, pick)
            } catch (e) {
              console.error('draftSubmit error', e)
            }
          }}
        />
      </div>
    )
  }

  if (state.phase === 'parent-selection' && state.parentSelection) {
    const hotseatSeatId = isHotseat ? nextHotseatParentSeatId(state) : null
    const meId = (isWs && localPlayerId && !isHotseat)
      ? localPlayerId
      : (hotseatSeatId ?? selfPlayer?.id ?? state.players[0]?.id ?? '')
    const playerIndex = Math.max(0, state.players.findIndex((player) => player.id === meId))
    if (hotseatSeatId && hotseatSeatConfirmed !== hotseatAudienceKey) return hotseatHandoff(hotseatSeatId)
    return withEncyclopedia(
      <div className={`app app--setup${isEmbedded ? ' app--embedded' : ''}`}>
        {gameHeader}
        {multihandControls}
        {notificationStack}
        {bugReportBar}
        <ParentSelectionOverlay
          state={state}
          meId={meId}
          locale={locale}
          onSubmit={async (selection) => {
            try {
              await transport.parentSubmit(playerIndex, selection)
            } catch (e) {
              console.error('parentSubmit error', e)
            }
          }}
        />
      </div>
    )
  }

  if (isHotseat && activePlayer && hotseatSeatConfirmed !== hotseatAudienceKey) return hotseatHandoff(activePlayer.id)

  const farmBoardView = {
    ...farmBoardProjection,
    ...farmSelectionDraft.farmBoardDraft,
    handPlayer: targetFarmOwner ? selfPlayer ?? activePlayer ?? undefined : undefined,
    ...(isPublicFarmView ? {
      plowSelectableSet: new Set<string>(),
      pendingPlowTile: null,
      pendingPositionSelections: new Set<string>(),
      pendingSowSelections: {},
      sowRemaining: NO_SOW_REMAINING,
      pendingFenceSet: new Set<string>(),
      pendingFenceSourceMap: undefined,
      pendingPalisadeSet: new Set<string>(),
      pendingCanalSet: new Set<string>(),
      canalSelectableSet: new Set<string>(),
      connectedPositionSet: undefined,
    } : {}),
    locale,
    visiblePlayerIds: isHotseat
      ? hotseatSeatConfirmed === hotseatAudienceKey && hotseatAudienceId ? [hotseatAudienceId] : []
      : participantViewer?.visiblePlayerIds ?? (selfPlayer ? [selfPlayer.id] : []),
    activePlayerId: activePlayer?.id,
    turnPlayerId: activePlayer?.id,
    currentStartPlayerId: state.players.find((p) => p.startPlayer)?.id ?? '',
    nextStartPlayerId: state.players.find((p) => p.startPlayer)?.id ?? '',
    fieldPositions,
    isReorgActive: !isPublicFarmView && isReorgActive,
    hasReorgOverflow: !isPublicFarmView && hasReorgOverflow,
    animalReorg: isPublicFarmView ? null : animalReorg,
    isSelectingMinor,
    isSelectingOccupation,
    isSelectingImprovementAny,
    selectableMinorIds,
    selectableOccupationIds,
    cardAvailability,
    futureCardResources,
    devMode: !isPublicFarmView && devMode,
    isInteractive,
    cardPlayRequestKey,
    occupationHandSelection: occupationHandInteraction && !automaticOccupationCards
      ? { ...occupationHandInteraction, selectedCards: occupationCards } : undefined,
    highlightedHandCardId,
    highlightedFarmTileKeys,
    highlightedFenceEdgeIds,
  }
  const farmBoardActions = {
    toggleRoomTile: farmSelectionDraft.controls.toggleRoomTile,
    toggleStableTile: farmSelectionDraft.controls.toggleStableTile,
    toggleSpecialStable: farmSelectionDraft.controls.toggleSpecialStable,
    togglePlowTile: farmSelectionDraft.controls.togglePlowTile,
    updateSowSelection: farmSelectionDraft.controls.updateSowSelection,
    togglePositionSelection: wrappedTogglePositionSelection,
    toggleFenceEdge: farmSelectionDraft.controls.toggleFenceEdge,
    toggleCanalEdge: farmSelectionDraft.controls.toggleCanalEdge,
    adjustReorgAnimal,
    confirmAnimalReorg,
    cancelAnimalDiscardPrompt,
    setViewPlayerId: setViewPlayerIdSafe,
    resolveChoice,
    playCardChoice,
    toggleOccupationCard,
  }
  const interactionBarResourceQuantitySelect =
    interactionPresentationPlan.kind === 'resource-quantity-select'
      ? {
          availableByResource: interactionPresentationPlan.availableByResource,
          promptKey: interactionPresentationPlan.promptKey,
          requireAtLeastOne: interactionPresentationPlan.requireAtLeastOne,
          isConfirmDisabled: (counts: Partial<Record<keyof Resource, number>>) =>
            isInteractionSubmitDraftRejected({
              value: 'confirm',
              resourceCounts: counts,
            }),
          onConfirm: (counts: Partial<Record<keyof Resource, number>>) => {
            if (!isInteractive) return
            const submitCommand = buildInteractionSubmitCommand(interaction, {
              value: 'confirm',
              resourceCounts: counts,
            })
            runInteractionSubmitCommand(submitCommand)
          },
          onCancel: () => {
            if (!isInteractive) return
            const submitCommand = buildInteractionSubmitCommand(interaction, { value: 'cancel' })
            runInteractionSubmitCommand(submitCommand)
          },
        }
      : null
  const interactionBarMarketplaceSelect = interactionPresentationPlan.kind === 'marketplace-select'
    ? {
        request: interactionPresentationPlan.request,
        actorName: interaction.stateId === 'wait' ? playerNames[state.players[interaction.playerIndex]?.id ?? ''] ?? '' : '',
        isConfirmDisabled: (transfers: MarketplaceTransfer[]) => !isInteractive || isInteractionSubmitDraftRejected({ value: 'confirm', marketplaceTransfers: transfers }),
        onConfirm: (transfers: MarketplaceTransfer[]) => {
          if (!isInteractive) return
          runInteractionSubmitCommand(buildInteractionSubmitCommand(interaction, { value: 'confirm', marketplaceTransfers: transfers }))
        },
      }
    : null
  const interactionBarResourceBatchExchangeSelect =
    interactionPresentationPlan.kind === 'resource-batch-exchange-select'
      ? {
          discardAvailableByResource: interactionPresentationPlan.discardAvailableByResource,
          receiveResources: interactionPresentationPlan.receiveResources,
          maxTotal: interactionPresentationPlan.maxTotal,
          promptKey: interactionPresentationPlan.promptKey,
          isConfirmDisabled: (payload: {
            discard: Partial<Record<keyof Resource, number>>
            receive: Partial<Record<keyof Resource, number>>
          }) => isInteractionSubmitDraftRejected({
            value: 'confirm',
            resourceBatchExchange: payload,
          }),
          onConfirm: (payload: {
            discard: Partial<Record<keyof Resource, number>>
            receive: Partial<Record<keyof Resource, number>>
          }) => {
            if (!isInteractive) return
            const submitCommand = buildInteractionSubmitCommand(interaction, {
              value: 'confirm',
              resourceBatchExchange: payload,
            })
            runInteractionSubmitCommand(submitCommand)
          },
          onCancel: () => {
            if (!isInteractive) return
            const submitCommand = buildInteractionSubmitCommand(interaction, { value: 'cancel' })
            runInteractionSubmitCommand(submitCommand)
          },
        }
      : null
  const interactionBarModel = buildInteractionBarModel({
    locale,
    playerNames: state.players.map((p) => playerNames[p.id]),
    isInteractive,
    moorSolo: state.players.length === 1 && interaction.stateId === 'wait'
      && interaction.request.kind === 'choice' && interaction.request.moorSolo
      ? { ...interaction.request.moorSolo, food: currentPlayer.resources.food }
      : undefined,
    pending: {
      animalReorg: pendingAnimalReorg && { ...pendingAnimalReorg, breedsWithWater: state.enableIrrigation },
      choice: interactionBarPendingChoice,
      engineBlocked: pendingEngineBlocked,
      nextPlayerIndex: pendingNextPlayerIndex,
      playerSwitch: pendingPlayerSwitch,
      harvestFeedPlayerName: harvestPending?.playerName ?? null,
      harvestFeedConfirmDisabled,
      nextPlayerConfirmDisabled: currentConfirmRejected,
      playerSwitchConfirmDisabled: currentConfirmRejected,
      heating: heatingPending,
      marketplaceSelect: interactionBarMarketplaceSelect,
      resourceQuantitySelect: interactionBarResourceQuantitySelect,
      resourceBatchExchangeSelect: interactionBarResourceBatchExchangeSelect,
      suppressChoiceOptions: suppressPendingChoiceOptions,
    },
    farm: {
      pendingRoomTilesLength: farmSelectionDraft.interactionBarDraft.pendingRoomTilesLength,
      maxRoomSelections: farmSelectionDraft.interactionBarDraft.maxRoomSelections,
      pendingFenceEdgesLength: farmSelectionDraft.interactionBarDraft.pendingFenceEdgesLength,
      pendingCanalEdgesLength: farmSelectionDraft.interactionBarDraft.pendingCanalEdgesLength,
      maxCanalSelections: farmSelectionDraft.interactionBarDraft.maxCanalSelections,
      pendingStableTilesLength: farmSelectionDraft.interactionBarDraft.pendingStableTilesLength,
      maxStableSelections: farmSelectionDraft.interactionBarDraft.maxStableSelections,
      pendingSpecialStableSelected: farmSelectionDraft.interactionBarDraft.pendingSpecialStableSelected,
      pendingSowSelectionsLength: farmSelectionDraft.interactionBarDraft.pendingSowSelectionsLength,
      pendingPositionSelectionsLength: farmSelectionDraft.interactionBarDraft.pendingPositionSelectionsLength,
      maxPositionSelections: farmSelectionDraft.interactionBarDraft.maxPositionSelections,
      hasPendingPlowSelection: farmSelectionDraft.interactionBarDraft.hasPendingPlowSelection,
      errors: {
        fence: farmSelectionDraft.interactionBarDraft.fenceErrorText ?? '',
        canal: farmSelectionDraft.interactionBarDraft.canalErrorText ?? '',
        room: farmSelectionDraft.interactionBarDraft.roomErrorText ?? '',
        stable: farmSelectionDraft.interactionBarDraft.stableErrorText ?? '',
        plow: farmSelectionDraft.interactionBarDraft.plowErrorText ?? '',
        sow: farmSelectionDraft.interactionBarDraft.sowErrorText ?? '',
      },
      selecting: {
        fences: isSelectingFences,
        canals: isSelectingCanals,
        rooms: isSelectingRooms,
        stables: isSelectingStables,
        plow: isSelectingPlow,
        sow: isSelectingSow,
      },
      fence: {
        submitting: fenceSubmitting,
        canBuildPalisades: !!activePlayer && playerCanBuildPalisades(activePlayer, targetFarmOwner ?? activePlayer),
        placementMode: farmSelectionDraft.interactionBarDraft.fencePlacementMode,
        setPlacementMode: farmSelectionDraft.controls.setFencePlacementMode,
        borrowedSources: farmSelectionDraft.borrowedFenceSources,
      },
    },
    animalReorg: {
      state: animalReorg,
      remaining: reorgRemaining,
      hasOverflow: hasReorgOverflow,
      confirmDisabled: animalReorgConfirmDisabled,
    },
    controls: {
      canUndoStep,
      canUndoAction,
      historyLength,
      hasActionStartSnapshot,
      anytimeActions: pendingEngineBlocked ? [] : interaction.anytimeActions,
    },
  })
  if (passedCandidate) interactionBarModel.body = { kind: 'none' }
  if (isPublicFarmView && interactionBarPendingChoice) interactionBarModel.body = { kind: 'choice' }
  const interactionBarActions = buildInteractionBarActions({
    resolveChoice,
    confirmNextPlayer,
    confirmPlayerSwitch,
    confirmHarvestFeed: confirmHarvestSettlement,
    confirmHeating: confirmHarvestSettlement,
    undoStep,
    undoAction,
    showScoring,
    takeAnytimeAction,
    confirmAnimalReorg,
    cancelAnimalDiscardPrompt,
    openReserveCooking: reserveCooking.open,
  })
  const playerTabsPresentation = (
    <PlayerTabs
      locale={locale}
      players={state.players.map((p, i) => ({
        id: p.id,
        name: playerNames[p.id],
        score: scores?.find((summary) => summary.playerId === p.id)?.total ?? 0,
        color: p.color,
        isYou: selfPlayer ? p.id === selfPlayer.id : false,
        isCurrent: activePlayer ? p.id === activePlayer.id : i === state.currentPlayerIndex,
      }))}
      active={displayPlayer.id}
      onChange={setViewPlayerIdSafe}
    />
  )
  const hasHotseatExchangeOverlay = isHotseat && !isPublicFarmView && (
    isBakeExchange || isAnytimeExchange || exchangeDraft.harvest.isActive || !!reserveCooking.overlay
  )
  const nearbyMajorSupply = isInteractive && !isPublicFarmView && !!improvementSelection && selectableMajorIds.size > 0
  const majorImprovementsPresentation = (
    <MajorImprovements
      locale={locale}
      availableMajorImprovements={state.availableMajorImprovements}
      majorImprovementSupply={state.majorImprovementSupply}
      isSelectingMajor={nearbyMajorSupply}
      minorChoiceCount={selectableMinorIds.size}
      expansion={majorSupplyExpansion}
      onExpansionChange={setMajorSupplyExpansion}
      selectionRequestKey={improvementSelection?.requestKey}
      selectableMajorIds={isPublicFarmView ? new Set<string>() : selectableMajorIds}
      cardAvailability={isPublicFarmView ? {} : cardAvailability}
      resolveChoice={playCardChoice}
      cardPlayRequestKey={cardPlayRequestKey}
      futureCardResources={futureCardResources}
      isInteractive={isInteractive}
      devMode={devMode}
    />
  )
  const playerOverviewPresentation = (
    <DesktopPlayerOverview
      locale={locale}
      currentRound={state.round}
      beforeFeeding={isBeforeHarvestFeeding(state)}
      players={state.players}
      playerNames={playerNames}
      scores={scores ?? []}
      viewedPlayerId={displayPlayer.id}
      currentPlayerId={activePlayer?.id ?? currentPlayer.id}
      onViewPlayer={setViewPlayerIdSafe}
    />
  )
  const actionBoardOverview = (
    <section className="board-panel board-action" data-interaction-focus="actions">
      <ActionBoard locale={locale} season={state.enableThroughTheSeasons ? state.throughTheSeasons?.currentSeason : undefined} baseActions={baseActions} roundSlots={roundSlots} currentPlayer={currentPlayer} players={state.players} futureMeeples={state.futureMeeples} scheduledEffects={state.players.flatMap(player => (player.scheduledEffects ?? []).map(effect => ({ ...effect, playerId: player.id })))} canTakeAction={canTakeActionForBoard} isObservedSceneActive={isObservedSceneActive} takeAction={takeAction} currentRound={state.round} devMode={devMode} highlightedActionIds={highlightedActionIds} actionSpaceSelectionActive={!isPublicFarmView && placeFarmerChoiceBySpaceId.size > 0} actionSpaceReservations={actionBoardProjection.actionSpaceReservations} actionSpaceAttachments={actionBoardProjection.actionSpaceAttachments} boardMarkers={actionBoardProjection.boardMarkers} leftActionNames={actionBoardProjection.leftActionNames} enablePrecisionMode={isMobile} />
    </section>
  )
  const showMoorBoard = !!(state.enableFarmersOfTheMoor && state.farmersOfTheMoor)
  const showSeasonsBoard = !!(state.enableThroughTheSeasons && state.throughTheSeasons)
  const expansionActionBoards = showMoorBoard || showSeasonsBoard ? (
    <div className="expansion-action-boards">
      <div className="expansion-action-boards__grid" data-board-count={showMoorBoard && showSeasonsBoard ? 2 : 1}>
        {showMoorBoard && state.farmersOfTheMoor ? (
          <section className="board-panel board-special-actions" data-section-target="moor">
            <SpecialActionsPanel
              locale={locale}
              playerCount={state.players.length}
              cards={state.farmersOfTheMoor.specialActionCards}
              soloSupply={state.farmersOfTheMoor.soloSupply}
              currentPlayerId={currentPlayer.id}
              availability={currentPlayer.moorSpecialActionAvailability}
              canTakeSpecialAction={canTakeSpecialAction}
              disabledReasonKeyFor={(cardId, actionId) =>
                pendingMoorSpecialActionChoices.disabledReasons.get(pendingMoorSpecialActionKey(cardId, actionId))}
              selected={isPublicFarmView ? null : selectedSpecialAction}
              onTakeAction={takeSpecialAction}
            />
          </section>
        ) : null}
        {showSeasonsBoard && state.throughTheSeasons ? (
          <section className="board-panel board-seasons" data-section-target="seasons" tabIndex={-1}>
            <SeasonsBoard
              locale={locale}
              throughTheSeasons={state.throughTheSeasons}
              currentRound={state.round}
              seasonActions={seasonActions}
              players={state.players}
              canTakeAction={(space) => canTakeActionForBoard(space, currentPlayer)}
              isObservedSceneActive={isObservedSceneActive}
              takeAction={takeSeasonAction}
            />
          </section>
        ) : null}
      </div>
    </div>
  ) : null
  const sectionItems = sectionNavItems({
    handPlayerId: ownHandSectionAvailable({
      selfPlayerId: selfPlayer?.id ?? null,
      displayPlayerId: farmBoardView.handPlayer?.id ?? displayPlayer.id,
      visiblePlayerIds: farmBoardView.visiblePlayerIds,
      devMode: farmBoardView.devMode,
    }),
    viewedFarm: true,
    publicFarms: state.players.some(player => player.id !== displayPlayer.id),
    seasons: !!(state.enableThroughTheSeasons && state.throughTheSeasons),
    moor: !!(state.enableFarmersOfTheMoor && state.farmersOfTheMoor),
    majorSupply: true,
  })

  return withEncyclopedia(
    <>
    {serverMaintenance ? (
      <div className="server-maintenance-overlay" data-testid="server-maintenance-overlay">
        <div className="server-maintenance-overlay__card" role="alert">{t(locale, 'platform.serverMaintenance.game')}</div>
      </div>
    ) : null}
    <div className={`app${isEmbedded ? ' app--embedded' : ''}${isDesktopTable ? ' app--desktop-table' : ''}`} inert={serverMaintenance}>
      {notificationStack}
      <PublicEventResourceAnimations
        animations={displayPublicEventResourceAnimations}
        displayPlayerId={displayPlayer.id}
        locale={locale}
      />
      <PublicEventCardPassAnimation
        animations={displayPublicEventCardPassAnimations}
      />
      <div hidden={isPublicFarmView} inert={isPublicFarmView}>
        {selfPlayer && !privateView ? (
          <OrdinaryCardDrawOverlay
            state={state}
            playerId={selfPlayer.id}
            locale={locale}
            onKeep={async (choiceId, keepCardId) => {
              if (!isInteractive) return
              const playerIndex = state.players.findIndex((player) => player.id === selfPlayer.id)
              if (playerIndex < 0) return
              try {
                await transport.ordinaryDrawKeep(playerIndex, choiceId, keepCardId)
              } catch (e) {
                console.error('ordinaryDrawKeep error', e)
              }
            }}
          />
        ) : null}
        <ExchangeOverlayPresentation
          locale={locale}
          isInteractive={isInteractive}
          pendingChoice={pendingChoice}
          harvestPending={harvestPending}
          heatingPending={heatingPending}
          heatingConfirmDisabled={heatingConfirmDisabled}
          harvestFeedConfirmDisabled={harvestFeedConfirmDisabled}
          draft={exchangeDraft}
          reserveCooking={reserveCooking.overlay ? {
            draft: reserveCooking.overlay,
            confirm: confirmReserveCooking,
            cancel: reserveCooking.close,
          } : undefined}
          cardLabel={cardLabel}
          navigation={isHotseat ? playerTabsPresentation : undefined}
          actions={{
            confirmBakeExchange,
            confirmAnytimeExchange,
            cancelAnytimeExchange,
            confirmHarvestFeed: confirmHarvestSettlement,
            confirmHeating: confirmHarvestSettlement,
          }}
        />
        {showHarvestShortfall && isInteractive && !harvestConfirmDisabled && harvestShortfallMessage ? (
          <HarvestShortfallDialog
            locale={locale}
            message={harvestShortfallMessage}
            onBack={() => setShowHarvestShortfall(false)}
            onContinue={() => {
              setShowHarvestShortfall(false)
              submitHarvestSettlement()
            }}
          />
        ) : null}
      </div>
      {shouldShowScoringPad ? <ScoringPad locale={locale} scores={scores ?? []} teamScores={teamScores} teamConfiguration={state.team?.configuration} players={state.players} onClose={closeScoring}
        showDraftHistory={state.gameOver && (state.players.length > 1 || !!state.soloHandSelection?.kept)}
        startingHandSelection={state.players.length === 1 ? state.soloHandSelection : undefined}
        completionActions={state.gameOver && state.players.length === 1 && isWs && wsTransport?.roomId
          ? <SameConfigurationRematch key={wsTransport.roomId} roomId={wsTransport.roomId} locale={locale} displayName={state.players[0]?.nameIsDefault ? undefined : state.players[0]?.name} /> : undefined} /> : null}
      {shouldShowDevPanel({ devMode: devMode && !rehearsal.inProgress && !rehearsal.pending && !isPublicFarmView, hasGameView }) ? (
        <DevPanel
          locale={locale} players={state.players}
          devPlayerId={devPlayerId} devResource={devResource} devAmount={devAmount} devRound={devRound}
          resourceKeys={resourceKeys}
          setDevPlayerId={setDevPlayerId} setDevResource={setDevResource} setDevAmount={setDevAmount} setDevRound={setDevRound}
          applyDevResource={applyDevResource} applyDevRound={applyDevRound}
          devCardId={devCardId} setDevCardId={setDevCardId}
          playDevCard={playDevCard} drawDevCard={drawDevCard}
          createDevPasture={createDevPasture}
          saveDevState={saveDevState} loadDevState={loadDevState}
          canResetGame={canResetGame}
          seedValue={resetSeedInput} onSeedChange={setResetSeedInput} onResetGame={resetGame}
        />
      ) : null}

      <div ref={headerRef}>
        {gameHeader}
        {multihandControls}
      </div>

      {isDesktopTable && !nearbyMajorSupply ? majorImprovementsPresentation : null}

      <div
        className="game-layout"
        data-player-count={state.players.length}
        data-action-rail={actionBoardRailWidth(baseActions) > 0 ? 'expansion' : undefined}
        style={{ '--game-header-height': `${headerHeight}px`, '--desktop-action-rail': `${actionBoardRailWidth(baseActions)}px` } as CSSProperties}
      >
        {!isDesktopTable ? <div className="game-layout__players">{playerOverviewPresentation}</div> : null}
        <div className="game-layout__stage">
          <StageBar currentRound={state.round ?? 1} locale={locale} />
          {showSeasonsBoard && state.throughTheSeasons && (
            <CurrentSeason locale={locale} season={state.throughTheSeasons.currentSeason} currentRound={state.round}
              onJump={() => {
                const board = findSectionTarget('[data-section-target="seasons"]')
                if (board) {
                  board.focus({ preventScroll: true })
                  scrollSectionIntoView(board)
                }
              }} />
          )}
        </div>
        <div className="game-layout__left">
          {actionBoardOverview}
          {expansionActionBoards}
          {!isDesktopTable && !nearbyMajorSupply ? majorImprovementsPresentation : null}
        </div>
        <div className="game-layout__center">
          {isPublicFarmView && activePlayer ? (
            <div className="hotseat-public-farm" role="status">
              <span>{t(locale, 'ui.hotseatPublicFarm', { player: playerNames[displayPlayer.id] })}</span>
              <button type="button" className="btn-primary" onClick={() => setViewPlayerIdSafe(activePlayer.id)}>
                {t(locale, 'ui.hotseatReturnToPlayer', { player: playerNames[activePlayer.id] })}
              </button>
            </div>
          ) : null}
          {!hasHotseatExchangeOverlay ? playerTabsPresentation : null}
          <section className="board-panel board-farm" data-section-target="farm">
            <PlayerFarmPanel
              state={state}
              viewedPlayerId={displayPlayer.id}
              view={farmBoardView}
              actions={farmBoardActions}
              inlineCardStats={isMobile}
              handOutlet={isDesktopTable ? handOutlet : null}
              improvementSupply={nearbyMajorSupply ? majorImprovementsPresentation : null}
            />
          </section>
        </div>
        {isDesktopTable ? <div className="game-layout__hand" ref={setHandOutlet} /> : null}
        <DesktopPublicFarms
          state={state}
          viewedPlayerId={displayPlayer.id}
          pastureCapacities={pastureCapacities}
          view={farmBoardView}
          actions={farmBoardActions}
        />
        <div className="game-layout__right">
          {isDesktopTable ? playerOverviewPresentation : null}
          <button type="button" className="btn-secondary scoring-pad-button" onClick={showScoring}>
            {t(locale, 'ui.scoringPadButton')}
          </button>
          <ActionLog
            key={rehearsal.branch ? 'rehearsal' : 'room'}
            locale={locale}
            rehearsalGroups={rehearsal.logs?.map(group => ({ id: group.id, entries: group.entries,
              title: t(locale, 'ui.outcomeRehearsalProgress', { position: group.position, total: group.total, candidate: cardLabel(group.candidate) }),
            }))}
            log={privateView?.state.log ?? roomHistory.log}
            history={!privateView && historyWindow ? roomHistory : undefined}
            limit={historyWindow ? Number.MAX_SAFE_INTEGER : undefined}
            playerNames={playerNames}
            players={state.players}
            currentRound={state.round ?? 1}
            timelineBuckets={privateView ? undefined : actionLogTimelineBuckets}
            selectedReplayKey={selectedReplayKey}
            replayFilter={replayFilter}
            replaySummary={replaySummary}
            onReplayFilterChange={setReplayFilter}
            onSelectReplayEntry={handleSelectReplayEntry}
            onReplayStep={handleReplayStep}
            onReplayPlayPause={handleReplayPlayPause}
            onReplayLatest={handleReplayLatest}
            isReplayPlaying={isReplayPlaying}
          />
        </div>
      </div>

      <SectionNav locale={locale} items={sectionItems} />
      {bugReportBar}
      <div hidden={isPublicFarmView} inert={isPublicFarmView}>
        <InteractionBar model={interactionBarModel} actions={interactionBarActions}
          fenceQuote={fenceQuote}
          rehearsalNotice={rehearsalNotice}
          occupationHandAction={showOccupationHandAction ? {
            label: offerRehearsal ? t(locale, 'ui.outcomeRehearsalStart') : t(locale, 'ui.interactionOccupationHandConfirm', {
              selected: occupationCards.length, max: occupationHandInteraction.maxSelections,
            }),
            testId: offerRehearsal ? 'outcome-rehearsal-start' : 'occupation-hand-confirm',
            disabled: offerRehearsal ? startRehearsalDisabled : occupationConfirmDisabled,
            onClick: offerRehearsal ? startRehearsal : confirmOccupationHand,
          } : undefined}
          compactMobile={compactInteraction}
          prioritizeTask={!!farmInteraction || selectionInteraction?.kind === 'farm-position' || isReorgActive ||
            !!(selectedSpecialAction && isMoorTerrainAction(selectedSpecialAction.actionId)) || farmChoiceOptions.some(option => !!option.target)}
          onReturnToTarget={interactionFocus.hasTarget ? interactionFocus.returnToTarget : undefined} />
      </div>
    </div>
    </>
  )
}
