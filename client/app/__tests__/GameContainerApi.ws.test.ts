// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import * as path from 'node:path'
import type { GameEvent } from '../../../shared/contract/events'

import {
  canTakeVisibleMoorSpecialAction,
  buildPendingMoorSpecialActionChoiceMaps,
  buildPlaceFarmerChoiceMap,
  buildSelectableMajorIds,
  buildSelectableMinorIds,
  buildSelectableOccupationIds,
  devResourceKeysForState,
  allowIncompleteFarmersOfTheMoorMinorDealFromQuery,
  enableSnakeOpeningFromQuery,
  enableThroughTheSeasonsFromQuery,
  farmCommitErrorMessageKey,
  findEnabledCardChoiceValue,
  getCurrentlySelectableRoomKeys,
  isDevModeAllowedFromQuery,
  maxPlayersFromQuery,
  requestedWsPlayerIdFromQuery,
  getPendingMoorSpecialActionChoice,
  getPendingMoorSpecialActionTileChoice,
  getPendingMoorSpecialActionTileKeys,
  hasPendingMoorSpecialActionChoice,
  parsePendingMoorSpecialActionChoice,
  playerIdFromWsStatus,
  splitBoardActionSpaces,
  shouldShowDevPanel,
  shouldSuppressPendingChoiceOptionsInInteractionBar,
} from '../game-container-helpers'
import {
  applyPublicEventCancellationSnapshot,
  buildReplayFeedback,
  clearReplayFeedback,
  filterPublicFarmHighlightsForPlayer,
  filterPublicFenceHighlightsForPlayer,
  hasPublicEventHighlights,
  mergePublicEventHighlights,
  mergePublicEventResourceAnimations,
  removePublicEventHighlights,
  removePublicEventResourceAnimations,
} from '../public-event-cue-presentation'
import { seasonActionIdBySeason } from '../../../shared/seasons/action-spaces'
import type { ActionSpace } from '../../../shared/contract/types'
import type { GameState, PlayerState } from '../../../shared/contract/types'
import type { MoorSpecialActionCardState } from '../../../shared/moor/types'
import type { PublicEventResourceAnimation } from '../public-event-notifications'
import { collectNewPublicEventFeedback, maxPublicEventSeq } from '../public-event-notifications'
import type { ReplayTimelineEntry } from '../replay-timeline'

const animation = (id: string): PublicEventResourceAnimation => ({
  id,
  kind: 'move',
  resources: { wood: 1 },
  from: { kind: 'actionSpace', actionId: 'forest' },
  to: { kind: 'playerResources', playerId: 'p1' },
})

const appDir = path.resolve(process.cwd(), 'client/app')

const listAppSourceFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) return listAppSourceFiles(fullPath)
    return /\.(ts|tsx)$/.test(entry.name) ? [fullPath] : []
  })

describe('GameContainerApi WS player identity', () => {
  it.each([
    '?player=p1&transport=ws',
    '?player=p2&transport=ws',
    '?playerId=2&transport=ws',
    '?page=game&playerId=p2&transport=ws',
  ])('uses the assigned seat when creating an ordinary room from %s', search => {
    expect(requestedWsPlayerIdFromQuery(search)).toBeNull()
  })

  it.each([2, 3, 4, 5, 6])('preserves a requested seat in dev%s context links', count => {
    expect(requestedWsPlayerIdFromQuery(`?room=dev${count}&player=p1`)).toBe('p1')
    expect(requestedWsPlayerIdFromQuery(`?room=dev${count}&playerId=${count}`)).toBe(`p${count}`)
    expect(requestedWsPlayerIdFromQuery(`?context=dev${count}&player=p${count}`)).toBe(`p${count}`)
    expect(requestedWsPlayerIdFromQuery(`?context=dev${count}-00000000-0000-4000-8000-000000000000&player=p${count}`)).toBe(`p${count}`)
  })

  it('ignores player hints for ordinary contexts regardless of secondary dev parameters', () => {
    expect(requestedWsPlayerIdFromQuery('?context=ordinary&room=dev2&player=p2&devMode=1')).toBeNull()
    expect(requestedWsPlayerIdFromQuery('?context=dev2-not-a-uuid&player=p2')).toBeNull()
    expect(requestedWsPlayerIdFromQuery('?room=ordinary&player=p2')).toBeNull()
    expect(requestedWsPlayerIdFromQuery('?room=dev2&player=p2&devMode=1')).toBe('p2')
  })
  it('keeps option string prefix parsing inside interaction helpers', () => {
    const allowed = new Set([
      'game-container-helpers.ts',
      '__tests__/GameContainerApi.ws.test.ts',
      '__tests__/interaction-presentation.test.ts',
      '__tests__/farm-board-projection.test.ts',
      '__tests__/GameContainerApi.presentation.test.tsx',
    ])
    const offenders = listAppSourceFiles(appDir).flatMap((file) => {
      const rel = path.relative(appDir, file).split(path.sep).join('/')
      if (allowed.has(rel)) return []
      const matches = readFileSync(file, 'utf8').match(
        /(?:['"`](?:allow-occupied|card-action|minor|major):|OCCUPIED_SPACE_CHOICE_PREFIX)/g,
      )
      return matches ? [`${rel}: ${matches.join(', ')}`] : []
    })

    expect(offenders).toEqual([])
  })

  it('uses the joined websocket seat as the local player when URL has no player param', () => {
    expect(playerIdFromWsStatus({ phase: 'ready', roomId: 'room-1', viewer: { kind: 'participant', playerIndex: 1 } })).toBe('p2')
  })

  it('allows dev mode for fixed dev rooms, embedded sandbox, and documented non-game shortcuts', () => {
    expect(isDevModeAllowedFromQuery('?page=game&transport=ws&room=dev2&devMode=1')).toBe(true)
    expect(isDevModeAllowedFromQuery('?page=game&transport=ws&room=dev5&devMode=1')).toBe(true)
    expect(isDevModeAllowedFromQuery('?page=game&transport=ws&room=dev6&devMode=1')).toBe(true)
    expect(isDevModeAllowedFromQuery(
      '?page=game&transport=ws&room=dev2-12345678-1234-1234-1234-123456789abc&devMode=1',
    )).toBe(true)
    expect(isDevModeAllowedFromQuery('?page=game&transport=ws&room=dev2-not-a-uuid&devMode=1')).toBe(false)
    expect(isDevModeAllowedFromQuery('?page=game&embedded=1&devMode=1')).toBe(true)
    expect(isDevModeAllowedFromQuery('?page=workshop&player=p1&devMode=1')).toBe(true)
    expect(isDevModeAllowedFromQuery('?player=p1&devMode=1')).toBe(true)
    expect(isDevModeAllowedFromQuery('?page=game&transport=ws&room=abc123&devMode=1')).toBe(false)
    expect(isDevModeAllowedFromQuery('?transport=ws&room=abc123&player=p1&devMode=1')).toBe(false)
    expect(isDevModeAllowedFromQuery('?page=game&devMode=1')).toBe(false)
  })

  it('keeps dev hotseat identity through creation and reload, only when shortcuts are enabled', () => {
    const query = '?page=game&transport=ws&hotseat=1&player=p1&devMode=1'
    vi.stubEnv('DEV', true)
    expect(isDevModeAllowedFromQuery(query)).toBe(true)
    expect(isDevModeAllowedFromQuery(`${query}&room=abc123`)).toBe(true)
    expect(isDevModeAllowedFromQuery(query.replace('&player=p1', ''))).toBe(false)
    vi.stubEnv('DEV', false)
    vi.stubEnv('VITE_ENABLE_DEV_AUTH_SHORTCUTS', '0')
    expect(isDevModeAllowedFromQuery(query)).toBe(false)
    vi.stubEnv('VITE_ENABLE_DEV_AUTH_SHORTCUTS', '1')
    expect(isDevModeAllowedFromQuery(query)).toBe(true)
    vi.unstubAllEnvs()
  })

  it('parses websocket room maxPlayers from query as a 1-6 range with a two-player default', () => {
    expect(maxPlayersFromQuery('?page=game&transport=ws&maxPlayers=6')).toBe(6)
    expect(maxPlayersFromQuery('?page=game&transport=ws&maxPlayers=5')).toBe(5)
    expect(maxPlayersFromQuery('?page=game&transport=ws&maxPlayers=99')).toBe(6)
    expect(maxPlayersFromQuery('?page=game&transport=ws&maxPlayers=1')).toBe(1)
    expect(maxPlayersFromQuery('?page=game&transport=ws&maxPlayers=')).toBe(2)
    expect(maxPlayersFromQuery('?page=game&transport=ws&maxPlayers=bogus')).toBe(2)
    expect(maxPlayersFromQuery('?page=game&transport=ws')).toBe(2)
  })

  it('parses the Through the Seasons room option from query', () => {
    expect(enableThroughTheSeasonsFromQuery('?page=game&transport=ws&enableThroughTheSeasons=true')).toBe(true)
    expect(enableThroughTheSeasonsFromQuery('?page=game&transport=ws&enableThroughTheSeasons=1')).toBe(false)
    expect(enableThroughTheSeasonsFromQuery('?page=game&transport=ws')).toBe(false)
  })

  it('parses the incomplete Farmers of the Moor minor-deal room option from query', () => {
    expect(allowIncompleteFarmersOfTheMoorMinorDealFromQuery('?allowIncompleteFarmersOfTheMoorMinorDeal=true')).toBe(true)
    expect(allowIncompleteFarmersOfTheMoorMinorDealFromQuery('?allowIncompleteFarmersOfTheMoorMinorDeal=1')).toBe(false)
    expect(allowIncompleteFarmersOfTheMoorMinorDealFromQuery('?page=game')).toBe(false)
  })

  it('parses the Snake opening room option from query', () => {
    expect(enableSnakeOpeningFromQuery('?page=game&transport=ws&enableSnakeOpening=true')).toBe(true)
    expect(enableSnakeOpeningFromQuery('?page=game&transport=ws&enableSnakeOpening=1')).toBe(false)
    expect(enableSnakeOpeningFromQuery('?page=game&transport=ws')).toBe(false)
  })

  it('includes FoM resources in the dev resource picker only for Farmers of the Moor games', () => {
    expect(devResourceKeysForState({ enableFarmersOfTheMoor: false })).not.toContain('horse')
    expect(devResourceKeysForState({ enableFarmersOfTheMoor: true })).toEqual(
      expect.arrayContaining(['horse', 'fuel']),
    )
  })

  it('includes fruit and cider in the dev resource picker only for Irrigation games', () => {
    const expansionKeys = (state: Parameters<typeof devResourceKeysForState>[0]) =>
      devResourceKeysForState(state).filter(key => ['horse', 'fuel', 'fruit', 'cider'].includes(key)).toSorted()
    expect(expansionKeys({})).toEqual([])
    expect(expansionKeys({ enableIrrigation: true })).toEqual(['cider', 'fruit'])
    expect(expansionKeys({ enableIrrigation: true, enableFarmersOfTheMoor: true })).toEqual(['cider', 'fruit', 'fuel', 'horse'])
  })

  it('shows the dev panel for every player view when dev mode is enabled', () => {
    expect(shouldShowDevPanel({ devMode: true, hasGameView: true })).toBe(true)
    expect(shouldShowDevPanel({ devMode: true, hasGameView: false })).toBe(false)
    expect(shouldShowDevPanel({ devMode: false, hasGameView: true })).toBe(false)
  })

  it('separates season action spaces from the normal action board', () => {
    const makeSpace = (id: string): ActionSpace => ({
      id,
      nameKey: `actions.${id}.name`,
      roundAvailable: 1,
      gainPerRound: {},
      resources: {
        wood: 0,
        clay: 0,
        reed: 0,
        stone: 0,
        food: 0,
        grain: 0,
        vegetable: 0,
        sheep: 0,
        boar: 0,
        cattle: 0,
        begging: 0,
      },
      takenBy: [],
    })
    const forest = makeSpace('forest')
    const sheep = makeSpace('sheep-market')
    const winter = makeSpace(seasonActionIdBySeason.winter)

    expect(splitBoardActionSpaces([forest, sheep, winter], ['sheep-market'])).toEqual({
      baseActions: [forest],
      seasonActions: [winter],
    })
    const cattle = makeSpace('cattle-market')
    expect(splitBoardActionSpaces([forest, sheep, cattle, winter], ['sheep-market', null])).toEqual({
      baseActions: [forest],
      seasonActions: [winter],
    })
  })

  it('maps failed farm commits to local interaction error messages', () => {
    expect(farmCommitErrorMessageKey('room', 'NOT_CONNECTED')).toBe('ui.roomErrorNotConnected')
    expect(farmCommitErrorMessageKey('room', 'OCCUPIED')).toBe('ui.roomErrorOccupied')
    expect(farmCommitErrorMessageKey('sow', 'NO_WATER')).toBe('ui.sowErrorNoWater')
    expect(farmCommitErrorMessageKey('room', 'log.buildRoomFail')).toBe('ui.roomErrorNoResources')
    expect(farmCommitErrorMessageKey('stable', 'LIMIT_REACHED')).toBe('ui.stableErrorLimit')
    expect(farmCommitErrorMessageKey('plow', 'FENCED')).toBe('ui.plowErrorFenced')
    expect(farmCommitErrorMessageKey('sow', 'NO_SELECTION')).toBe('ui.sowErrorNoSelection')
  })

  it('uses authoritative Moor special action availability', () => {
    const player = {
      id: 'p1',
      resources: {
        wood: 0, clay: 0, reed: 0, stone: 0, food: 0,
        grain: 0, vegetable: 0, sheep: 0, boar: 0, cattle: 0, begging: 0, fuel: 0, horse: 0,
      },
      workers: [{ id: '1', isActive: true, isNewborn: false }],
      sickWorkerIds: ['1'],
    } as PlayerState
    const state = { players: [player], currentPlayerIndex: 0, actionSpaces: [] } as unknown as GameState
    const card = {
      id: 'moor-special-hiring-fair',
      players: [4],
      actions: ['hiring-fair'],
      image: '',
      location: { kind: 'market' },
    } as MoorSpecialActionCardState

    expect(canTakeVisibleMoorSpecialAction(state, player, card, 'hiring-fair')).toBe(false)
    const availablePlayer = { ...player, moorSpecialActionAvailability: { [card.id]: { 'hiring-fair': true } } }
    expect(canTakeVisibleMoorSpecialAction(state, availablePlayer, card, 'hiring-fair')).toBe(true)
  })

  it('keeps only currently connected room tiles selectable', () => {
    const baseTiles = [
      { row: 0, col: 0 },
      { row: 0, col: 1 },
      { row: 1, col: 1 },
      { row: 2, col: 1 },
    ]

    expect(getCurrentlySelectableRoomKeys(
      baseTiles,
      new Set(['1-0']),
      new Set(),
    )).toEqual(new Set(['0-0', '1-1']))

    expect(getCurrentlySelectableRoomKeys(
      baseTiles,
      new Set(['1-0']),
      new Set(['1-1']),
    )).toEqual(new Set(['0-0', '0-1', '1-1', '2-1']))
  })

  it('merges and removes public event highlights for timer cleanup', () => {
    const incoming = {
      actionIds: ['forest'],
      farmTiles: [{ playerId: 'p1', key: '0-0' }],
      fenceEdges: [{ playerId: 'p1', edgeId: 'h-0-0' }],
    }

    expect(hasPublicEventHighlights(incoming)).toBe(true)

    const merged = mergePublicEventHighlights({
      actionIds: [],
      farmTiles: [],
      fenceEdges: [],
    }, incoming)

    expect(merged).toEqual(incoming)
    expect(removePublicEventHighlights(merged, incoming)).toEqual({
      actionIds: [],
      farmTiles: [],
      fenceEdges: [],
    })

    const overlapped = mergePublicEventHighlights(merged, incoming)
    expect(removePublicEventHighlights(overlapped, incoming)).toEqual(incoming)
  })

  it('preserves action highlights for public events that do not produce notifications', () => {
    const workerPlaced = {
      schemaVersion: 1,
      id: 'evt-worker',
      seq: 1,
      round: 1,
      phase: 'work',
      visibility: 'public',
      actorPlayerId: 'p1',
      type: 'worker.placed',
      workerId: 'w1',
      spaceId: 'forest',
    } satisfies GameEvent

    const feedback = collectNewPublicEventFeedback([workerPlaced], 0, 'en', 'public-test')

    expect(feedback.notifications).toEqual([])
    expect(mergePublicEventHighlights({
      actionIds: [],
      farmTiles: [],
      fenceEdges: [],
    }, feedback.highlights).actionIds).toEqual(['forest'])
  })

  it('maps extra place-farmer choices back to board action space ids', () => {
    const choiceMap = buildPlaceFarmerChoiceMap('ui.interactionPlaceFarmerExtra', [
      { value: 'forest', labelKey: 'actions.forest.name' },
      { value: 'allow-occupied:lessons', labelKey: 'actions.lessons.name' },
      { value: 'clay-pit', labelKey: 'actions.clay-pit.name', disabled: true },
      { value: 'with-cider:lessons', labelKey: 'ui.interactionDrinkOnSpace' },
      { value: 'with-cider:fishing', labelKey: 'ui.interactionDrinkOnSpace' },
    ])

    expect([...choiceMap.keys()]).toEqual(['forest', 'lessons', 'clay-pit'])
    expect(choiceMap.get('forest')?.value).toBe('forest')
    expect(choiceMap.get('lessons')?.value).toBe('allow-occupied:lessons')
    expect(choiceMap.get('clay-pit')?.disabled).toBe(true)
    expect(buildPlaceFarmerChoiceMap('ui.interactionChooseOne', [
      { value: 'forest', labelKey: 'actions.forest.name' },
    ])).toEqual(new Map())
  })

  it('builds selectable card ids from prefixed interaction options', () => {
    const options = [
      { value: 'minor:E001_ClayPipe', labelKey: 'improvements.E001_ClayPipe.name' },
      { value: 'major:Major_Fireplace', labelKey: 'improvements.Major_Fireplace.name' },
      { value: 'G001_PlowDriver', labelKey: 'occupations.G001_PlowDriver.name' },
    ]

    expect(buildSelectableMinorIds(options)).toEqual(new Set(['E001_ClayPipe', 'G001_PlowDriver']))
    expect(buildSelectableMajorIds(options, ['Major_Fireplace'])).toEqual(new Set(['Major_Fireplace']))
    expect(buildSelectableOccupationIds(options)).toEqual(new Set([
      'minor:E001_ClayPipe',
      'major:Major_Fireplace',
      'G001_PlowDriver',
    ]))
  })

  it('submits the current enabled card option value without dropping its type prefix', () => {
    const options = [
      { value: 'minor:E001_ClayPipe', labelKey: 'improvements.E001_ClayPipe.name' },
      { value: 'major:Major_Fireplace', labelKey: 'improvements.Major_Fireplace.name' },
      { value: 'G001_PlowDriver', labelKey: 'occupations.G001_PlowDriver.name' },
      { value: 'minor:A076_Cob', labelKey: 'minors.A076_Cob.name', disabled: true },
    ]
    expect(findEnabledCardChoiceValue(options, 'E001_ClayPipe')).toBe('minor:E001_ClayPipe')
    expect(findEnabledCardChoiceValue(options, 'Major_Fireplace')).toBe('major:Major_Fireplace')
    expect(findEnabledCardChoiceValue(options, 'G001_PlowDriver')).toBe('G001_PlowDriver')
    expect(findEnabledCardChoiceValue(options, 'A076_Cob')).toBeUndefined()
    expect(findEnabledCardChoiceValue(options, 'missing')).toBeUndefined()
  })

  it('parses pending Moor special action card choices', () => {
    expect(parsePendingMoorSpecialActionChoice({
      value: 'card-action:moor-special-hiring-fair:action:hiring-fair',
      labelKey: 'moor.specialActions.hiring-fair',
    })).toEqual({
      value: 'card-action:moor-special-hiring-fair:action:hiring-fair',
      cardId: 'moor-special-hiring-fair',
      actionId: 'hiring-fair',
      tile: undefined,
      tileKey: undefined,
      disabled: false,
    })

    expect(parsePendingMoorSpecialActionChoice({
      value: 'card-action:moor-special-fell-trees:action:fell-trees:2:0',
      labelKey: 'moor.specialActions.fell-trees',
      disabled: true,
    })).toEqual({
      value: 'card-action:moor-special-fell-trees:action:fell-trees:2:0',
      cardId: 'moor-special-fell-trees',
      actionId: 'fell-trees',
      tile: { row: 2, col: 0 },
      tileKey: '2-0',
      disabled: true,
    })

    expect(parsePendingMoorSpecialActionChoice({
      value: 'card-action:bad',
      labelKey: 'moor.specialActions.hiring-fair',
    })).toBeNull()
  })

  it('builds pending Moor special action lookup maps from choice options', () => {
    const maps = buildPendingMoorSpecialActionChoiceMaps([
      {
        value: 'card-action:moor-special-hiring-fair:action:hiring-fair',
        labelKey: 'moor.specialActions.hiring-fair',
      },
      {
        value: 'card-action:moor-special-fell-trees:action:fell-trees:2:0',
        labelKey: 'moor.specialActions.fell-trees',
      },
      {
        value: 'card-action:moor-special-fell-trees:action:fell-trees:3:0',
        labelKey: 'moor.specialActions.fell-trees',
        disabled: true,
      },
    ])

    expect(maps.isActive).toBe(true)
    expect(maps.byCardAction.get('moor-special-hiring-fair:hiring-fair')?.value)
      .toBe('card-action:moor-special-hiring-fair:action:hiring-fair')
    expect(maps.byCardActionTile.get('moor-special-fell-trees:fell-trees:2-0')?.value)
      .toBe('card-action:moor-special-fell-trees:action:fell-trees:2:0')
    expect(maps.selectableTileKeysByCardAction.get('moor-special-fell-trees:fell-trees'))
      .toEqual(new Set(['2-0']))
    expect(hasPendingMoorSpecialActionChoice(maps, 'moor-special-hiring-fair', 'hiring-fair')).toBe(true)
    expect(getPendingMoorSpecialActionChoice(maps, 'moor-special-hiring-fair', 'hiring-fair')?.value)
      .toBe('card-action:moor-special-hiring-fair:action:hiring-fair')
    expect(getPendingMoorSpecialActionTileChoice(maps, 'moor-special-fell-trees', 'fell-trees', { row: 2, col: 0 })?.value)
      .toBe('card-action:moor-special-fell-trees:action:fell-trees:2:0')
    expect(getPendingMoorSpecialActionTileKeys(maps, 'moor-special-fell-trees', 'fell-trees'))
      .toEqual(new Set(['2-0']))
  })

  it('suppresses generic InteractionBar buttons for pending Moor card-action choices', () => {
    expect(shouldSuppressPendingChoiceOptionsInInteractionBar({
      options: [{
        value: 'card-action:moor-special-hiring-fair:action:hiring-fair',
        labelKey: 'moor.specialActions.hiring-fair',
      }],
    })).toBe(true)
    expect(shouldSuppressPendingChoiceOptionsInInteractionBar({
      options: [{ value: 'confirm', labelKey: 'ui.interactionConfirmButton' }],
    })).toBe(false)
  })

  it('removes only one counted resource animation batch occurrence', () => {
    const incoming = [animation('a')]
    const merged = mergePublicEventResourceAnimations([], incoming)
    const overlapped = mergePublicEventResourceAnimations(merged, incoming)
    expect(removePublicEventResourceAnimations(overlapped, incoming)).toEqual(incoming)
  })

  it('collects resource animations for public events that do not produce notifications', () => {
    const moved = {
      schemaVersion: 1,
      id: 'evt-moved',
      seq: 1,
      round: 1,
      phase: 'work',
      visibility: 'public',
      actorPlayerId: 'p1',
      type: 'resource.moved',
      resources: { wood: 1 },
      from: { kind: 'actionSpace', spaceId: 'forest' },
      to: { kind: 'player', playerId: 'p1' },
      reason: 'collect',
    } satisfies GameEvent

    const feedback = collectNewPublicEventFeedback([moved], 0, 'en', 'public-test')

    expect(feedback.notifications).toEqual([])
    expect(feedback.resourceAnimations).toEqual([expect.objectContaining({ id: 'public-test:evt-moved:move:0' })])
    expect(mergePublicEventResourceAnimations([], feedback.resourceAnimations)).toHaveLength(1)
  })

  it('namespaces replay feedback without touching live cursor inputs', () => {
    const event = {
      schemaVersion: 1,
      id: 'evt-replay',
      seq: 1,
      round: 1,
      phase: 'work',
      visibility: 'public',
      actorPlayerId: 'p1',
      sourceActionId: 'forest',
      type: 'resource.paid',
      resources: { wood: 1 },
      paymentFor: 'bonus',
    } satisfies GameEvent
    const entry = {
      key: 'event:1:0:evt-replay:1',
      kind: 'event',
      packetSeq: 1,
      packetLocalIndex: 0,
      event,
      eventId: event.id,
      eventSeq: event.seq,
      status: 'active',
      payloadSource: 'currentEvents',
      replayable: true,
    } satisfies ReplayTimelineEntry

    const feedback = buildReplayFeedback(entry, 'en')

    expect(feedback.notifications).toHaveLength(1)
    expect(feedback.notifications.every((item) =>
      item.id.startsWith('replay:event:1:0:evt-replay:1:'))).toBe(true)
    expect(feedback.resourceAnimations).toHaveLength(1)
    expect(feedback.resourceAnimations.every((item) =>
      item.id.startsWith('replay:event:1:0:evt-replay:1:'))).toBe(true)
    expect(feedback.highlights.actionIds).toEqual(['forest'])
  })

  it('namespaces replay card pass animations', () => {
    const event = {
      schemaVersion: 1,
      id: 'evt-pass',
      seq: 1,
      round: 1,
      phase: 'work',
      visibility: 'public',
      actorPlayerId: 'p1',
      type: 'card.passed',
      fromPlayerId: 'p1',
      toPlayerId: 'p2',
      cardId: 'A004_Passed',
    } satisfies GameEvent
    const entry = {
      key: 'event:1:0:evt-pass:1',
      kind: 'event',
      packetSeq: 1,
      packetLocalIndex: 0,
      event,
      eventId: event.id,
      eventSeq: event.seq,
      status: 'active',
      payloadSource: 'currentEvents',
      replayable: true,
    } satisfies ReplayTimelineEntry

    const feedback = buildReplayFeedback(entry, 'en')

    expect(feedback.cardPassAnimations).toEqual([
      expect.objectContaining({
        id: 'replay:event:1:0:evt-pass:1:evt-pass:card-pass:0',
        eventId: 'evt-pass',
        cardId: 'A004_Passed',
      }),
    ])
  })

  it('does not build replay feedback for missing entries', () => {
    expect(buildReplayFeedback({
      key: 'event:1:0:missing:9',
      kind: 'event',
      packetSeq: 1,
      packetLocalIndex: 0,
      event: null,
      eventId: 'missing',
      eventSeq: 9,
      status: 'missing',
      payloadSource: 'missing',
      replayable: false,
    }, 'en')).toEqual(clearReplayFeedback())
  })

  it('clears canceled public feedback and aligns the cursor to the undo snapshot', () => {
    const canceledEvent = {
      schemaVersion: 1,
      id: 'evt-canceled',
      seq: 3,
      round: 1,
      phase: 'work',
      visibility: 'public',
      actorPlayerId: 'p1',
      type: 'resource.paid',
      resources: { wood: 1 },
      paymentFor: 'bonus',
    } satisfies GameEvent
    const undoSnapshotEvents = [
      {
        schemaVersion: 1,
        id: 'evt-kept',
        seq: 2,
        round: 1,
        phase: 'work',
        visibility: 'public',
        actorPlayerId: 'p1',
        type: 'game.started',
      },
    ] satisfies GameEvent[]
    const clearPublicEventFeedback = vi.fn()
    const setLastSeenPublicEventSeq = vi.fn()

    expect(collectNewPublicEventFeedback([canceledEvent], 0, 'en', 'public-test').notifications)
      .toHaveLength(1)

    expect(applyPublicEventCancellationSnapshot({
      publicEventCancellations: [{
        reason: 'undoStep',
        previousMaxSeq: 3,
        nextMaxSeq: 2,
        canceledEventIds: ['evt-canceled'],
        canceledSeqs: [3],
      }],
      state: { events: undoSnapshotEvents },
    }, {
      clearPublicEventFeedback,
      setLastSeenPublicEventSeq,
    })).toBe(true)
    expect(clearPublicEventFeedback).toHaveBeenCalledTimes(1)
    expect(setLastSeenPublicEventSeq).toHaveBeenCalledWith(maxPublicEventSeq(undoSnapshotEvents))
    expect(collectNewPublicEventFeedback(undoSnapshotEvents, setLastSeenPublicEventSeq.mock.calls[0]![0], 'en', 'public-test'))
      .toEqual({
        notifications: [],
        highlights: { actionIds: [], farmTiles: [], fenceEdges: [] },
        resourceAnimations: [],
        cardPassAnimations: [],
        nextCursor: 2,
      })
  })

  it('ignores snapshots without public event cancellations', () => {
    const clearPublicEventFeedback = vi.fn()
    const setLastSeenPublicEventSeq = vi.fn()

    expect(applyPublicEventCancellationSnapshot({
      state: { events: [] },
    }, {
      clearPublicEventFeedback,
      setLastSeenPublicEventSeq,
    })).toBe(false)
    expect(clearPublicEventFeedback).not.toHaveBeenCalled()
    expect(setLastSeenPublicEventSeq).not.toHaveBeenCalled()
  })

  it('filters public farm highlights by viewed player', () => {
    expect(filterPublicFarmHighlightsForPlayer([
      { playerId: 'p1', key: '0-0' },
      { playerId: 'p2', key: '0-0' },
    ], 'p1')).toEqual(new Set(['0-0']))

    expect(filterPublicFenceHighlightsForPlayer([
      { playerId: 'p1', edgeId: 'h-0-0' },
      { playerId: 'p2', edgeId: 'h-0-0' },
    ], 'p2')).toEqual(new Set(['h-0-0']))
  })
})
