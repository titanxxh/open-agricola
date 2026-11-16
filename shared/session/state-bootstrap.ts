import { createTeamActionSpaces } from '../team/action-spaces'
import { createTeamState } from '../domain/team-scoring'
import { restoreSessionState } from './state-recovery'
import { isMoorBalanceRulesEnabled } from '../contract/game-variants'
// Catalog-dependent state helpers (server-facing).
//
// For the client-safe slice (pure data, no catalog), see `./state-constants`.
// This module re-exports everything from `./state-constants` so existing
// server/test consumers can keep importing from `shared/logic/state`.

import {
  createDefaultRoomTiles,
  getFarmyardTileKeySet,
  getFarmyardTilePositions,
  normalizeFarmyardExtensions,
  positionKey,
} from '../domain/farm'
import { createSeed, createSeededRng, resolveSeed, shuffleWithRng, type GameSeed } from '../utils/rng'
import { createActionSpaces } from '../actions'
import { majorImprovementIds } from '../cards/major'
import {
  createMajorImprovementSupply,
  getVisibleMajorImprovementIds,
  normalizeMajorImprovementSupply,
  standardMajorImprovementIds,
} from '../cards/major/supply'
import {
  implementedMinorImprovementCards,
  implementedOccupationCards,
  implementedCommunityMinors,
  implementedCommunityOccupations,
} from '../cards/catalog'
import { getEligibleClassicCardIds, normalizeClassicDeckIds } from '../cards/classic-catalog'
import { ClassicAdmissionError, classicSetupRejection } from './card-edition-admission'
import { ClassicPoolInsufficientError, classicPoolShortfall } from './classic-deal-pool'
import { cardIdsInDraft, initDraftState, initStagedDraftState } from '../draft/draft-manager'
import type { DraftPool, DraftStageSpec } from '../draft/types'
import type { ActionDefinition, ActionSpace, Field, GameState, OrdinaryCardDecks, PlayerState } from '../contract/types'
import { createPlayerActionSpaces } from '../cards/player-action-space'
import { normalizeFarmyardSpaceStates } from '../domain/farmyard-space-states'
import { normalizeBlockedBy, normalizeTakenBy } from '../domain/space'
import { getPastureAnimalCounts, withPastureAnimalCounts } from '../domain/pasture'
import { restoreCardWorkerSpaces } from '../domain/card-worker-space'
import { createInitialPlayerStats } from './stats'
import { createParentSelectionState, dealParentCardsIfNeeded, ensureParentMotherScheduleLogs, startParentSelectionIfNeeded } from '../parents/selection'
import { createSoloHandGroups } from './solo-hand-selection'
import { cardAllowedForPlayerCount } from '../cards/player-count-filter'
import {
  getCustomMinorImprovement,
  getCustomOccupation,
} from '../cards/custom-registry'
import {
  getRegisteredMinorImprovement,
  getRegisteredOccupation,
} from '../cards/registry-display'
import {
  applyRoundGrowth,
  defaultPlayerColors,
  defaultSandboxDeckIds,
  defaultSandboxPlayerNames,
  emptyResources,
  generateRoundActionOrder,
  normalizeFenceSegments,
  type DefaultSandboxDeckId,
  type InitialStateOptions,
} from './state-constants'
import { isPersistedGameEvent } from '../events/guards'
import { normalizePublicEventArchive } from '../events/archive'
import { eventsToLogEntries } from '../events/log-mapper'
import type { GameEvent } from '../contract/events'
import {
  applySeasonPreparationAdjustments,
  createThroughTheSeasonsState,
  normalizeThroughTheSeasonsState,
} from '../seasons/state'
import { createSeasonActionSpaces, seasonActionIds } from '../seasons/action-spaces'
import {
  createFarmersOfTheMoorState,
  normalizeFarmersOfTheMoorState,
} from '../moor/state'
import { normalizeFarmTerrain } from '../moor/farm-terrain'
import { getMoorStartCardTerrain } from '../moor/start-cards'
import { createMoorActionSpaces } from '../moor/action-spaces'

export * from './state-constants'


const normalizeDeckIds = (deckIds?: string[]): DefaultSandboxDeckId[] => {
  const next = deckIds
    ?.filter((deck): deck is string => typeof deck === 'string')
    .map((deck) => deck.trim().toUpperCase())
    .filter((deck): deck is DefaultSandboxDeckId =>
      (defaultSandboxDeckIds as readonly string[]).includes(deck),
    ) ?? []
  return next.length > 0 ? Array.from(new Set(next)) : [...defaultSandboxDeckIds]
}

const farmersOfTheMoorMinorHandSize = 4
const farmersOfTheMoorPublishedMinorHandSize = 3

export const getImplementedFarmersOfTheMoorMinorIds = (playerCount: number): readonly string[] =>
  implementedMinorImprovementCards
    .filter((card) => card.requiresFarmersOfTheMoor)
    .filter((card) => cardAllowedForPlayerCount(card.players, playerCount))
    .map((card) => card.id)

const resolveFarmersOfTheMoorMinorHandSize = (
  playerCount: number,
  allowIncomplete: boolean,
): number => {
  const available = getImplementedFarmersOfTheMoorMinorIds(playerCount).length
  const required = playerCount * farmersOfTheMoorMinorHandSize
  if (available >= required) return farmersOfTheMoorMinorHandSize
  if (!allowIncomplete) {
    throw new Error(
      `createInitialState: Farmers of the Moor minor pool has ${available} cards; need ${required} or enable allowIncompleteFarmersOfTheMoorMinorDeal`,
    )
  }
  return Math.min(
    farmersOfTheMoorMinorHandSize,
    Math.floor(available / playerCount),
  )
}

const dealFarmersOfTheMoorMinorHands = (
  playerCount: number,
  seed: GameSeed,
  handSize: number,
): string[][] => {
  if (handSize <= 0) {
    return Array.from({ length: playerCount }, () => [])
  }
  const shuffled = shuffleWithRng(
    [...getImplementedFarmersOfTheMoorMinorIds(playerCount)],
    createSeededRng(seed, 'moor-minor-deal'),
  )
  return Array.from({ length: playerCount }, (_, index) =>
    shuffled.slice(index * handSize, index * handSize + handSize),
  )
}

/**
 * The Classic Decks a game deals from, or `undefined` for a revised game. Creation, fallback decks and legacy rebuilds
 * all follow the game's own edition, never the revised A–E default (ADR 0049).
 */
const resolveClassicDeckIds = (source: Pick<InitialStateOptions, 'cardEdition' | 'classicDeckIds'>): string[] | undefined =>
  source.cardEdition === 'classic' ? normalizeClassicDeckIds(source.classicDeckIds) : undefined

const revisedDealPool = (
  playerCount: number,
  deckIds: string[] | undefined,
  enableCommunityDeck: boolean,
): { occupation: string[]; minor: string[] } => {
  const allowedDecks = new Set<string>(normalizeDeckIds(deckIds))
  const allow = (players: string | undefined) =>
    cardAllowedForPlayerCount(players, playerCount)
  return {
    minor: [
      ...implementedMinorImprovementCards
        .filter((card) => allowedDecks.has(card.deck))
        .filter((card) => allow(card.players))
        .map((card) => card.id),
      ...(enableCommunityDeck
        ? implementedCommunityMinors
            .filter((card) => allow(card.players))
            .map((card) => card.id)
        : []),
    ],
    occupation: [
      ...implementedOccupationCards
        .filter((card) => allowedDecks.has(card.deck))
        .filter((card) => allow(card.players))
        .map((card) => card.id),
      ...(enableCommunityDeck
        ? implementedCommunityOccupations
            .filter((card) => allow(card.players))
            .map((card) => card.id)
        : []),
    ],
  }
}

/**
 * Deals from the revised pool by `deckIds`, or, when `classicDeckIds` is given, only from the eligible cards of those
 * Classic Decks (ADR 0049): no revised or community card joins a classic deal. Workshop cards join either pool, but a
 * classic deal throws `ClassicPoolInsufficientError` unless the eligible cards alone fill every hand.
 */
export const dealHands = (
  playerCount: number,
  seed: GameSeed,
  extraMinorIds: string[] = [],
  extraOccupationIds: string[] = [],
  deckIds?: string[],
  handSize = 7,
  enableCommunityDeck = false,
  classicDeckIds?: readonly string[],
) => {
  const rng = createSeededRng(seed, 'deal-hands')
  const allow = (players: string | undefined) =>
    cardAllowedForPlayerCount(players, playerCount)
  const lookupPlayersField = (id: string): string | undefined =>
    getCustomMinorImprovement(id)?.players
    ?? getCustomOccupation(id)?.players
    ?? getRegisteredMinorImprovement(id)?.players
    ?? getRegisteredOccupation(id)?.players
    ?? undefined
  const allowExtra = (id: string) => allow(lookupPlayersField(id))
  if (classicDeckIds) {
    const shortfall = classicPoolShortfall(classicDeckIds, playerCount, playerCount * handSize)
    if (shortfall) throw new ClassicPoolInsufficientError(shortfall)
  }
  const officialPool = classicDeckIds
    ? getEligibleClassicCardIds(classicDeckIds, playerCount)
    : revisedDealPool(playerCount, deckIds, enableCommunityDeck)
  const minorPool = Array.from(new Set([
    ...officialPool.minor,
    ...extraMinorIds.filter(allowExtra),
  ]))
  const occupationPool = Array.from(new Set([
    ...officialPool.occupation,
    ...extraOccupationIds.filter(allowExtra),
  ]))
  const shuffledMinor = shuffleWithRng(minorPool, rng)
  const shuffledOccupation = shuffleWithRng(occupationPool, rng)
  const minorHands: string[][] = []
  const occupationHands: string[][] = []
  for (let index = 0; index < playerCount; index += 1) {
    minorHands.push(shuffledMinor.slice(index * handSize, index * handSize + handSize))
    occupationHands.push(shuffledOccupation.slice(index * handSize, index * handSize + handSize))
  }
  const dealtCount = playerCount * handSize
  return {
    minorHands,
    occupationHands,
    minorDeck: shuffledMinor.slice(dealtCount),
    occupationDeck: shuffledOccupation.slice(dealtCount),
  }
}

const createFallbackOrdinaryCardDecks = (
  players: PlayerState[],
  seed: GameSeed,
  draft: GameState['draft'],
  enableCommunityDeck: boolean,
  options: Pick<InitialStateOptions, 'extraMinorIds' | 'extraOccupationIds' | 'deckIds' | 'classicDeckIds'> = {},
): OrdinaryCardDecks => {
  const full = dealHands(
    players.length,
    seed,
    options.extraMinorIds ?? [],
    options.extraOccupationIds ?? [],
    options.deckIds,
    0,
    enableCommunityDeck,
    options.classicDeckIds,
  )
  const draftIds = cardIdsInDraft(draft)
  const dealtOccupation = new Set(players.flatMap((player) => player.occupationHand ?? []))
  const dealtMinor = new Set(players.flatMap((player) => player.minorHand ?? []))
  return {
    occupation: full.occupationDeck.filter((id) => !dealtOccupation.has(id) && !draftIds.occupation.has(id)),
    minor: full.minorDeck.filter((id) => !dealtMinor.has(id) && !draftIds.minor.has(id)),
  }
}

const normalizeOrdinaryCardDecks = (
  raw: GameState,
  players: PlayerState[],
  seed: GameSeed,
): OrdinaryCardDecks => {
  const decks = raw.ordinaryCardDecks
  if (decks && Array.isArray(decks.occupation) && Array.isArray(decks.minor)) {
    return {
      occupation: decks.occupation.filter((id): id is string => typeof id === 'string'),
      minor: decks.minor.filter((id): id is string => typeof id === 'string'),
    }
  }
  return createFallbackOrdinaryCardDecks(players, seed, raw.draft ?? null, raw.enableCommunityDeck ?? false, {
    classicDeckIds: resolveClassicDeckIds(raw),
  })
}

type ActionDefinitionLookup = (id: string) => ActionDefinition | undefined

export const normalizeState = (raw: GameState, getActionDefinition?: ActionDefinitionLookup): GameState => {
  const seed = resolveSeed(raw.gameSeed)
  const enableFarmersOfTheMoor = raw.enableFarmersOfTheMoor === true
  const farmersOfTheMoor = enableFarmersOfTheMoor
    ? normalizeFarmersOfTheMoorState(
        raw.farmersOfTheMoor,
        (raw.players ?? []).map((player) => player.id),
        seed,
      )
    : null
  const roundActionOrder =
    raw.roundActionOrder?.length === 14
      ? raw.roundActionOrder
      : generateRoundActionOrder(seed)
  const baseSpaces = [...createActionSpaces(raw.players?.length), ...createTeamActionSpaces(raw.team?.configuration, raw.players?.length ?? 2)]
  const spaceMap = new Map(
    (raw.actionSpaces ?? []).map((space) => [space.id, space]),
  )
  const actionSpaces: ActionSpace[] = baseSpaces.map((space): ActionSpace => {
    const stored = spaceMap.get(space.id)
    return {
      ...space,
      resources: stored?.resources ?? space.resources,
      takenBy: normalizeTakenBy(stored?.takenBy),
      blockedBy: normalizeBlockedBy(stored?.blockedBy),
      exclusiveUse: stored?.exclusiveUse,
      maxOccupancy: stored?.maxOccupancy ?? space.maxOccupancy,
    }
  })
  if (enableFarmersOfTheMoor) {
    for (const moorSpace of createMoorActionSpaces(raw.players?.length ?? 2)) {
      const stored = spaceMap.get(moorSpace.id)
      if (stored) {
        moorSpace.resources = stored.resources ?? moorSpace.resources
        moorSpace.takenBy = normalizeTakenBy(stored.takenBy)
        moorSpace.blockedBy = normalizeBlockedBy(stored.blockedBy)
        moorSpace.exclusiveUse = stored.exclusiveUse
        moorSpace.maxOccupancy = stored.maxOccupancy ?? moorSpace.maxOccupancy
      }
      actionSpaces.push(moorSpace)
    }
  }
  if (raw.enableThroughTheSeasons) {
    for (const seasonSpace of createSeasonActionSpaces(raw.players?.length)) {
      const stored = spaceMap.get(seasonSpace.id)
      if (stored) {
        seasonSpace.resources = stored.resources ?? seasonSpace.resources
        seasonSpace.takenBy = normalizeTakenBy(stored.takenBy)
        seasonSpace.blockedBy = normalizeBlockedBy(stored.blockedBy)
        seasonSpace.exclusiveUse = stored.exclusiveUse
        seasonSpace.maxOccupancy = stored.maxOccupancy ?? seasonSpace.maxOccupancy
      }
      actionSpaces.push(seasonSpace)
    }
  }
  // Append PlayerActionCard dynamic spaces
  const playerActionSpaces = createPlayerActionSpaces({ players: raw.players } as GameState)
  for (const pas of playerActionSpaces) {
    const stored = spaceMap.get(pas.id)
    if (stored) {
      pas.resources = stored.resources ?? pas.resources
      pas.takenBy = normalizeTakenBy(stored.takenBy)
      pas.blockedBy = normalizeBlockedBy(stored.blockedBy)
      pas.exclusiveUse = stored.exclusiveUse
      pas.maxOccupancy = stored.maxOccupancy ?? pas.maxOccupancy
    }
    actionSpaces.push(pas)
  }
  actionSpaces.push(...restoreCardWorkerSpaces(raw.actionSpaces ?? []))
  // Preserve other caller-added runtime spaces, including the test worker sink.
  const allBaseActionIds = new Set(createActionSpaces().map((space) => space.id))
  const knownIds = new Set(actionSpaces.map((s) => s.id))
  for (const stored of raw.actionSpaces ?? []) {
    if (knownIds.has(stored.id)) continue
    if (allBaseActionIds.has(stored.id) || seasonActionIds.includes(stored.id) || stored.id === 'marketplace') continue
    // Same-Core history can recover caller-added definitions from its existing
    // ActionRegistry. A new Core cannot execute unknown serialized space data.
    const definition = typeof stored.canBeExecutedByPlayer === 'function' && typeof stored.execute === 'function'
      ? stored : getActionDefinition?.(stored.id)
    if (!definition) continue
    actionSpaces.push({
      ...definition,
      ...stored,
      canBeExecutedByPlayer: definition.canBeExecutedByPlayer,
      execute: definition.execute,
      takenBy: normalizeTakenBy(stored.takenBy),
      blockedBy: normalizeBlockedBy(stored.blockedBy),
    } as ActionSpace)
  }
  const inDraftPhase = raw.phase === 'draft' && raw.draft != null
  const needsHands =
    !inDraftPhase &&
    raw.players.some(
      (player) =>
        (player.minorHand?.length ?? 0) === 0 ||
        (player.occupationHand?.length ?? 0) === 0,
    )
  const dealtHands = needsHands
    ? dealHands(raw.players.length, seed, [], [], undefined, 7, false, resolveClassicDeckIds(raw))
    : null
  const players = raw.players.map((player, index) => {
    const improvements = player.improvements ?? []
    const minorHand = player.minorHand ?? []
    const minorPlayed = player.minorPlayed ?? []
    const occupationHand = player.occupationHand ?? []
    const occupationPlayed = player.occupationPlayed ?? []
    const extraOccupationsFromCards = player.extraOccupationsFromCards ?? []
    const playedCards = player.playedCards ?? []
    const normalized: PlayerState = {
      ...player,
      color:
        player.color ?? defaultPlayerColors[index % defaultPlayerColors.length],
      resources: enableFarmersOfTheMoor
        ? {
            ...player.resources,
            fuel: player.resources?.fuel ?? 0,
            horse: player.resources?.horse ?? 0,
          }
        : { ...player.resources },
      houseType: player.houseType ?? 'wood',
      improvements: improvements.length > 0 ? improvements : [],
      minorHand:
        minorHand.length > 0
          ? minorHand
          : dealtHands?.minorHands[index] ?? [],
      minorPlayed: minorPlayed.length > 0 ? minorPlayed : [],
      occupationHand:
        occupationHand.length > 0
          ? occupationHand
          : dealtHands?.occupationHands[index] ?? [],
      occupationPlayed: occupationPlayed.length > 0 ? occupationPlayed : [],
      extraOccupationsFromCards: extraOccupationsFromCards.length > 0 ? extraOccupationsFromCards : [],
      playedCards:
        playedCards.length > 0
          ? playedCards
          : [
              ...improvements.map((id) => `major:${id}`),
              ...minorPlayed.map((id) => `minor:${id}`),
              ...occupationPlayed.map((id) => `occupation:${id}`),
            ],
      houseAnimals: player.houseAnimals ?? {},
      workers: player.workers && player.workers.length > 0
        ? player.workers
        : [
            { id: '1', isActive: true,  isNewborn: false },
            { id: '2', isActive: true,  isNewborn: false },
            { id: '3', isActive: false, isNewborn: false },
            { id: '4', isActive: false, isNewborn: false },
            { id: '5', isActive: false, isNewborn: false },
          ],
      stableAnimals: player.stableAnimals ?? {},
      pastures: player.pastures ?? [],
      fenceSegments: normalizeFenceSegments(player.fenceSegments ?? [], player.id),
      stats: player.stats,
      roomTiles:
        player.roomTiles && player.roomTiles.length > 0
          ? [...player.roomTiles]
          : createDefaultRoomTiles(player.rooms ?? 2),
      stableTiles: player.stableTiles ?? [],
      majorEffects: player.majorEffects ?? { wellRounds: 0 },
      parentCards: player.parentCards ?? { mother: null, father: null },
      supplyTokensConsumed: player.supplyTokensConsumed ?? {},
      farmyardExtensions: normalizeFarmyardExtensions(player.farmyardExtensions),
      farmyardSpaceStates: normalizeFarmyardSpaceStates(player.farmyardSpaceStates),
    }
    if (enableFarmersOfTheMoor) {
      const startCardId = farmersOfTheMoor?.startCardByPlayerId[normalized.id]
      const hasRawTerrain = Array.isArray(player.farmTerrain)
      const rawTerrain = normalizeFarmTerrain(player.farmTerrain, normalized)
      normalized.farmTerrain = hasRawTerrain
        ? rawTerrain
        : startCardId
          ? getMoorStartCardTerrain(startCardId)
          : []
      normalized.sickWorkerIds = Array.isArray(player.sickWorkerIds)
        ? player.sickWorkerIds.filter((id): id is string => typeof id === 'string')
        : []
    } else {
      delete normalized.farmyardExtensions
      delete normalized.farmTerrain
      delete normalized.sickWorkerIds
      delete normalized.resources.fuel
      delete normalized.resources.horse
    }
    const desiredRooms = normalized.rooms ?? normalized.roomTiles.length
    if (normalized.roomTiles.length < desiredRooms) {
      const used = new Set(normalized.roomTiles.map((tile) => positionKey(tile)))
      getFarmyardTilePositions(normalized).forEach((pos) => {
        if (normalized.roomTiles.length >= desiredRooms) return
        const key = positionKey(pos)
        if (used.has(key)) return
        normalized.roomTiles.push(pos)
        used.add(key)
      })
    }
    if (normalized.roomTiles.length > desiredRooms) {
      normalized.roomTiles = normalized.roomTiles.slice(0, desiredRooms)
    }
    const used = new Set(normalized.roomTiles.map((tile) => positionKey(tile)))
    normalized.farmTerrain?.forEach((tile) => used.add(positionKey(tile)))
    const allPositions = getFarmyardTilePositions(normalized)
    const allPositionKeys = getFarmyardTileKeySet(normalized)
    const nextEmpty = () =>
      allPositions.find((pos) => !used.has(positionKey(pos)))
    const normalizedStableTiles = (normalized.stableTiles ?? []).filter(
      (tile) => {
        const key = positionKey(tile)
        if (!allPositionKeys.has(key)) return false
        if (used.has(key)) {
          return false
        }
        used.add(key)
        return true
      },
    )
    normalized.stableTiles = normalizedStableTiles
    const normalizedFields = (normalized.fields ?? []).flatMap((rawField) => {
      const field = rawField as Field
      if (!Array.isArray(field.stacks)) field.stacks = []
      const row = Number.isFinite(field.row) ? field.row : -1
      const col = Number.isFinite(field.col) ? field.col : -1
      const key = `${row}-${col}`
      if (allPositionKeys.has(key) && !used.has(key)) {
        used.add(key)
        return [{ ...field, row, col }]
      }
      const next = nextEmpty()
      if (!next) {
        return []
      }
      used.add(positionKey(next))
      return [{ ...field, row: next.row, col: next.col }]
    })
    normalized.fields = normalizedFields
    normalized.pastures = (normalized.pastures ?? []).map((pasture, index) => withPastureAnimalCounts({
      id: pasture.id ?? `pasture-${index + 1}`,
      tiles: pasture.tiles ?? [],
      animalType: null,
      animalCount: 0,
    }, getPastureAnimalCounts(pasture)))
    const pastureTileKeys = new Set(
      normalized.pastures.flatMap((pasture) =>
        (pasture.tiles ?? []).map((tile) => positionKey(tile)),
      ),
    )
    const looseStableKeys = new Set(
      normalized.stableTiles
        .map((tile) => positionKey(tile))
        .filter((key) => !pastureTileKeys.has(key)),
    )
    normalized.stableAnimals = Object.fromEntries(
      Object.entries(normalized.stableAnimals ?? {}).filter(([key]) =>
        looseStableKeys.has(key),
      ),
    )
    const roomKeys = new Set(normalized.roomTiles.map(positionKey))
    normalized.houseAnimals = Object.fromEntries(Object.entries(normalized.houseAnimals).filter(([key]) => roomKeys.has(key)))
    return normalized
  })
  const takenImprovements = new Set(
    players.flatMap((player) => player.improvements),
  )
  const majorImprovementSupply = normalizeMajorImprovementSupply(
    (raw as { majorImprovementSupply?: unknown }).majorImprovementSupply,
    takenImprovements,
  )
  const visibleMajorImprovements = getVisibleMajorImprovementIds(majorImprovementSupply)
  const availableMajorImprovements = (
    visibleMajorImprovements ??
    (raw.availableMajorImprovements?.length
      ? raw.availableMajorImprovements
      : [...standardMajorImprovementIds])
  ).filter(
    (id) => majorImprovementIds.includes(id) && !takenImprovements.has(id),
  )
  const rawEvents = raw.events
  if (!Array.isArray(rawEvents) || !Number.isSafeInteger(raw.nextEventSeq)) {
    throw new Error('Invalid event state')
  }
  const events = rawEvents.filter(isPersistedGameEvent)
  const maxEventSeq = events.reduce(
    (max, event) =>
      Number.isSafeInteger(event.seq) && event.seq > 0 && event.seq > max
        ? event.seq
        : max,
    0,
  )
  const nextEventSeq =
    Number.isSafeInteger(raw.nextEventSeq) && raw.nextEventSeq > maxEventSeq
      ? raw.nextEventSeq
      : maxEventSeq + 1
  if (
    !Array.isArray(raw.publicEventArchive) ||
    !Number.isSafeInteger(raw.nextPublicEventArchivePacketSeq)
  ) {
    throw new Error('Invalid public event archive state')
  }
  const archiveState = normalizePublicEventArchive(
    raw.publicEventArchive,
    raw.nextPublicEventArchivePacketSeq,
  )
  const ordinaryCardDecks = normalizeOrdinaryCardDecks(raw, players, createSeed())
  const enableThroughTheSeasons = raw.enableThroughTheSeasons ?? false
  const enableSnakeOpening = raw.enableSnakeOpening === true && players.length > 1
  const rawDraftPoolSize = raw.draftPoolSize ?? raw.draft?.stages[0]?.poolSize
  const draftPoolSize = rawDraftPoolSize === undefined
    ? undefined
    : Number.isInteger(rawDraftPoolSize) && rawDraftPoolSize >= 7 && rawDraftPoolSize <= 10
      ? rawDraftPoolSize
      : 7
  const normalizedState: GameState = {
    ...raw,
    players,
    actionSpaces,
    gameSeed: seed,
    roundActionOrder,
    availableMajorImprovements,
    majorImprovementSupply,
    phase: raw.phase ?? 'playing',
    roundPhase: raw.roundPhase ?? 'work',
    draft: raw.draft ?? null,
    draftMode: raw.draftMode ?? raw.draft?.mode,
    draftPoolSize,
    parentSelection: raw.parentSelection ?? null,
    events,
    nextEventSeq,
    publicEventArchive: archiveState.publicEventArchive,
    nextPublicEventArchivePacketSeq: archiveState.nextPublicEventArchivePacketSeq,
    futureMeeples: raw.futureMeeples ?? [],
    pendingFutureMeeples: raw.pendingFutureMeeples ?? [],
    enableCommunityDeck: raw.enableCommunityDeck ?? false,
    enableParentCards: raw.enableParentCards ?? false,
    enableThroughTheSeasons,
    throughTheSeasons: enableThroughTheSeasons
      ? normalizeThroughTheSeasonsState(raw.throughTheSeasons, seed)
      : null,
    enableFarmersOfTheMoor,
    farmersOfTheMoor,
    enableMoorBalanceRules: isMoorBalanceRulesEnabled(raw),
    enableSnakeOpening,
    snakeOpening: enableSnakeOpening ? { reversed: raw.snakeOpening?.reversed === true } : null,
    ordinaryCardDecks,
    ordinaryCardDrawChoices: raw.ordinaryCardDrawChoices ?? {},
    nextOrdinaryCardDrawChoiceSeq: raw.nextOrdinaryCardDrawChoiceSeq ?? 1,
    completedFeedingPhases: raw.completedFeedingPhases ?? 0,
  }
  ensureParentMotherScheduleLogs(normalizedState)
  return normalizedState
}

/** Undo snapshots copy core fields and share immutable history versions. */
export const cloneStateWithHistory = (state: GameState, getActionDefinition?: ActionDefinitionLookup): GameState =>
  restoreSessionState(state, getActionDefinition)

export const cloneState = (state: GameState): GameState => {
  const cloned = restoreSessionState(state, id => state.actionSpaces.find(space => space.id === id))
  // Preview copies permit callers to mutate their own history records;
  // recovery snapshots keep the immutable history-stream representation.
  cloned.log = JSON.parse(JSON.stringify(state.log)) as GameState['log']
  cloned.events = JSON.parse(JSON.stringify(state.events)) as GameState['events']
  cloned.publicEventArchive = JSON.parse(JSON.stringify(state.publicEventArchive)) as GameState['publicEventArchive']
  return cloned
}

/** Snake Opening is a multiplayer variant; one player uses the standard solo rules. */
const isSnakeOpeningActive = (options: InitialStateOptions): boolean =>
  options.enableSnakeOpening === true && Math.floor(options.playerCount ?? 2) > 1

const createInitialPlayers = (
  seed: GameSeed,
  options: InitialStateOptions = {},
  classicDeckIds?: readonly string[],
): PlayerState[] => {
  const {
    playerCount = 2,
    extraMinorIds = [],
    extraOccupationIds = [],
    deckIds,
    playerNames = [],
    draftMode,
    enableCommunityDeck = false,
    enableFarmersOfTheMoor = false,
    allowIncompleteFarmersOfTheMoorMinorDeal = false,
  } = options
  const count = Math.max(1, Math.min(6, Math.floor(playerCount)))
  const snakeOpening = isSnakeOpeningActive(options)
  let dealtHands = { minorHands: [] as string[][], occupationHands: [] as string[][] }
  if (draftMode !== 'simultaneous' && count !== 1) {
    if (enableFarmersOfTheMoor) {
      const ordinaryMinorDeal = dealHands(
        count,
        seed,
        extraMinorIds,
        extraOccupationIds,
        deckIds,
        farmersOfTheMoorPublishedMinorHandSize,
        enableCommunityDeck,
        classicDeckIds,
      )
      const occupationDeal = dealHands(
        count,
        seed,
        extraMinorIds,
        extraOccupationIds,
        deckIds,
        7,
        enableCommunityDeck,
        classicDeckIds,
      )
      const moorMinorHandSize = resolveFarmersOfTheMoorMinorHandSize(
        count,
        allowIncompleteFarmersOfTheMoorMinorDeal,
      )
      const moorMinorHands = dealFarmersOfTheMoorMinorHands(count, seed, moorMinorHandSize)
      dealtHands = {
        occupationHands: occupationDeal.occupationHands,
        minorHands: ordinaryMinorDeal.minorHands.map((hand, index) => [
          ...(moorMinorHands[index] ?? []),
          ...hand,
        ]),
      }
    } else {
      dealtHands = dealHands(count, seed, extraMinorIds, extraOccupationIds, deckIds, 7, enableCommunityDeck, classicDeckIds)
    }
  }
  const base: Array<{
    id: PlayerState['id']
    name: string
    color: PlayerState['color']
    startPlayer: boolean
  }> = [
    { id: 'p1', name: defaultSandboxPlayerNames[0], color: 'red', startPlayer: true },
    { id: 'p2', name: defaultSandboxPlayerNames[1], color: 'blue', startPlayer: false },
    { id: 'p3', name: defaultSandboxPlayerNames[2], color: 'black', startPlayer: false },
    { id: 'p4', name: defaultSandboxPlayerNames[3], color: 'yellow', startPlayer: false },
    { id: 'p5', name: defaultSandboxPlayerNames[4], color: 'green', startPlayer: false },
    { id: 'p6', name: defaultSandboxPlayerNames[5], color: 'purple', startPlayer: false },
  ]
  return base.slice(0, count).map((info, index) => {
    const startingFood = count === 1 ? 0 : snakeOpening || !info.startPlayer ? 3 : 2
    const player: PlayerState = {
      id: info.id,
      name: playerNames[index]?.trim() ? playerNames[index]! : info.name,
      nameIsDefault: !playerNames[index]?.trim(),
      color: info.color,
      resources: enableFarmersOfTheMoor
        ? { ...emptyResources, food: startingFood, fuel: 0, horse: 0 }
        : { ...emptyResources, food: startingFood },
      workers: [
        { id: '1', isActive: true,  isNewborn: false },
        { id: '2', isActive: true,  isNewborn: false },
        { id: '3', isActive: false, isNewborn: false },
        { id: '4', isActive: false, isNewborn: false },
        { id: '5', isActive: false, isNewborn: false },
      ],
      rooms: 2,
      houseType: 'wood',
      fields: [],
      roomTiles: createDefaultRoomTiles(2),
      stableTiles: [],
      improvements: [],
      minorHand: dealtHands.minorHands[index] ?? [],
      minorPlayed: [],
      occupationHand: dealtHands.occupationHands[index] ?? [],
      occupationPlayed: [],
      extraOccupationsFromCards: [],
      playedCards: [],
      houseAnimals: {},
      stableAnimals: {},
      pastures: [],
      fenceSegments: [],
      majorEffects: { wellRounds: 0 },
      startPlayer: info.startPlayer,
      activeModifiers: [],
      cardStates: {},
      farmyardSpaceStates: [],
      stats: createInitialPlayerStats({ isFirstPlayer: info.startPlayer }),
      parentCards: { mother: null, father: null },
      supplyTokensConsumed: {},
    }
    return player
  })
}

export const createInitialState = (
  seed?: number,
  extraMinorIdsOrOptions: string[] | InitialStateOptions = [],
  extraOccupationIds: string[] = [],
  preparation: 'apply' | 'defer' = 'apply',
): GameState => {
  const options: InitialStateOptions = Array.isArray(extraMinorIdsOrOptions)
    ? { extraMinorIds: extraMinorIdsOrOptions, extraOccupationIds }
    : extraMinorIdsOrOptions
  const incompatible = classicSetupRejection(options, true)
  if (incompatible) throw new ClassicAdmissionError(incompatible)
  const gameSeed = resolveSeed(seed)
  const roundActionOrder = generateRoundActionOrder(gameSeed)
  if (options.enableFarmersOfTheMoor) {
    roundActionOrder.splice(roundActionOrder.indexOf('major-improvement'), 1)
    roundActionOrder.unshift('major-improvement')
  }
  const useDraft = options.draftMode === 'simultaneous'
  const classicDeckIds = resolveClassicDeckIds(options)
  const players = createInitialPlayers(gameSeed, options, classicDeckIds)
  const soloHandMode = players.length === 1 ? options.soloHandMode ?? 'random' : undefined
  if (options.soloHandMode !== undefined && players.length !== 1) throw new Error('Solo hand mode requires one player')
  if (soloHandMode && useDraft) throw new Error('Solo hand selection cannot use simultaneous draft')
  const soloDeal = soloHandMode
    ? dealHands(1, gameSeed, options.extraMinorIds, options.extraOccupationIds, options.deckIds, 0, options.enableCommunityDeck,
      classicDeckIds) : null
  const soloMoorMinors = soloHandMode
    ? dealFarmersOfTheMoorMinorHands(1, gameSeed, getImplementedFarmersOfTheMoorMinorIds(1).length)[0] ?? [] : []
  const soloGroups = soloHandMode && soloDeal ? createSoloHandGroups(soloHandMode, {
    occupation: soloDeal.occupationDeck,
    minor: soloDeal.minorDeck,
    moorMinor: soloMoorMinors,
  }, options.enableFarmersOfTheMoor === true) : null
  const soloHandSelection = soloHandMode === 'choose-7' && soloGroups
    ? { playerId: players[0]!.id, groups: soloGroups, kept: null } : null
  if (soloGroups) {
    players[0]!.occupationHand = soloHandSelection ? [] : soloGroups.filter(group => group.kind === 'occupation').flatMap(group => group.cardIds)
    players[0]!.minorHand = soloHandSelection ? [] : soloGroups.filter(group => group.kind !== 'occupation').flatMap(group => group.cardIds)
  }
  const enableSnakeOpening = isSnakeOpeningActive(options)
  const enableFarmersOfTheMoor = options.enableFarmersOfTheMoor === true
  const farmersOfTheMoor = enableFarmersOfTheMoor
    ? createFarmersOfTheMoorState(players.map((player) => player.id), gameSeed)
    : null
  if (enableFarmersOfTheMoor && farmersOfTheMoor) {
    for (const player of players) {
      player.farmTerrain = getMoorStartCardTerrain(farmersOfTheMoor.startCardByPlayerId[player.id]!)
      player.sickWorkerIds = []
      player.resources.fuel = player.resources.fuel ?? 0
      player.resources.horse = player.resources.horse ?? 0
    }
  }
  const ordinaryCardDeckSeed = resolveSeed(options.ordinaryCardDeckSeed)
  const parentSelectionSeed = resolveSeed(options.parentSelectionSeed)
  let ordinaryCardDecks: OrdinaryCardDecks

  let phase: GameState['phase'] = 'playing'
  let draft: GameState['draft'] = null
  if (useDraft) {
    const poolSize = Math.floor(options.draftPoolSize ?? 7)
    if (poolSize < 7 || poolSize > 10) {
      throw new Error(
        `createInitialState: draftPoolSize must be between 7 and 10, got ${poolSize}`,
      )
    }
    const playerCount = players.length
    const seatOrder = players.map((p) => p.id)
    if (enableFarmersOfTheMoor) {
      const occupationDeal = dealHands(
        playerCount,
        gameSeed,
        options.extraMinorIds ?? [],
        options.extraOccupationIds ?? [],
        options.deckIds,
        7,
        options.enableCommunityDeck ?? false,
        classicDeckIds,
      )
      const publishedMinorDeal = dealHands(
        playerCount,
        gameSeed,
        options.extraMinorIds ?? [],
        options.extraOccupationIds ?? [],
        options.deckIds,
        farmersOfTheMoorPublishedMinorHandSize,
        options.enableCommunityDeck ?? false,
        classicDeckIds,
      )
      const moorMinorHandSize = resolveFarmersOfTheMoorMinorHandSize(
        playerCount,
        options.allowIncompleteFarmersOfTheMoorMinorDeal === true,
      )
      const moorMinorHands = dealFarmersOfTheMoorMinorHands(playerCount, gameSeed, moorMinorHandSize)
      const occupationPools: Record<string, DraftPool> = {}
      const publishedMinorPools: Record<string, DraftPool> = {}
      const moorMinorPools: Record<string, DraftPool> = {}
      seatOrder.forEach((pid, i) => {
        occupationPools[pid] = {
          occ: occupationDeal.occupationHands[i] ?? [],
          minor: [],
        }
        moorMinorPools[pid] = {
          occ: [],
          minor: moorMinorHands[i] ?? [],
        }
        publishedMinorPools[pid] = {
          occ: [],
          minor: publishedMinorDeal.minorHands[i] ?? [],
        }
      })
      const stages: DraftStageSpec[] = [{
        kind: 'occupation',
        poolSize: 7,
        totalRounds: 7,
        pools: occupationPools,
      }]
      if (moorMinorHandSize > 0) {
        stages.push({
          kind: 'farmersOfTheMoorMinor',
          poolSize: moorMinorHandSize,
          totalRounds: moorMinorHandSize,
          pools: moorMinorPools,
        })
      }
      stages.push({
        kind: 'publishedMinor',
        poolSize: farmersOfTheMoorPublishedMinorHandSize,
        totalRounds: farmersOfTheMoorPublishedMinorHandSize,
        pools: publishedMinorPools,
      })
      draft = initStagedDraftState(seatOrder, stages)
    } else {
      const draftDeal = dealHands(
        playerCount,
        gameSeed,
        options.extraMinorIds ?? [],
        options.extraOccupationIds ?? [],
        options.deckIds,
        poolSize,
        options.enableCommunityDeck ?? false,
        classicDeckIds,
      )
      const hands: Record<string, DraftPool> = {}
      seatOrder.forEach((pid, i) => {
        hands[pid] = {
          occ: draftDeal.occupationHands[i] ?? [],
          minor: draftDeal.minorHands[i] ?? [],
        }
      })
      draft = initDraftState(seatOrder, hands, poolSize)
    }
    ordinaryCardDecks = createFallbackOrdinaryCardDecks(
      players,
      ordinaryCardDeckSeed,
      draft,
      options.enableCommunityDeck ?? false,
      { ...options, classicDeckIds },
    )
    phase = 'draft'
  } else {
    ordinaryCardDecks = createFallbackOrdinaryCardDecks(
      players,
      ordinaryCardDeckSeed,
      null,
      options.enableCommunityDeck ?? false,
      { ...options, classicDeckIds },
    )
  }
  if (soloHandSelection) {
    phase = 'solo-hand-selection'
    const candidates = new Set(soloHandSelection.groups.flatMap(group => group.cardIds))
    ordinaryCardDecks.occupation = ordinaryCardDecks.occupation.filter(id => !candidates.has(id))
    ordinaryCardDecks.minor = ordinaryCardDecks.minor.filter(id => !candidates.has(id))
  }
  if (soloHandMode) {
    const moorIds = new Set(soloMoorMinors)
    ordinaryCardDecks.minor = ordinaryCardDecks.minor.filter(id => !moorIds.has(id))
  }

  const initialEvents: GameEvent[] = [{
    schemaVersion: 1,
    id: '1',
    seq: 1,
    round: 1,
    phase: 'work',
    type: 'game.started',
    visibility: 'public',
  }]
  const playerNames = Object.fromEntries(players.map((p) => [p.id, p.name]))
  const majorImprovementSupply = createMajorImprovementSupply(players.length, { enableFarmersOfTheMoor })
  const initialState: GameState = {
    round: 1,
    phase,
    roundPhase: 'work',
    draft,
    draftMode: useDraft ? 'simultaneous' : undefined,
    draftPoolSize: useDraft ? options.draftPoolSize ?? 7 : undefined,
    ...(soloHandMode ? { soloHandMode, soloHandSelection } : {}),
    parentSelection: null,
    currentPlayerIndex: 0,
    roundFirstPlayerId: players.find((player) => player.startPlayer)?.id,
    players,
    actionSpaces: [
      ...createActionSpaces(players.length),
      ...createTeamActionSpaces(options.teamConfig, players.length),
      ...(enableFarmersOfTheMoor ? createMoorActionSpaces(players.length) : []),
      ...(options.enableThroughTheSeasons ? createSeasonActionSpaces(players.length) : []),
    ],
    log: eventsToLogEntries(initialEvents, { playerNames }),
    events: initialEvents,
    nextEventSeq: 2,
    publicEventArchive: [{
      schemaVersion: 1,
      id: '1',
      packetSeq: 1,
      type: 'publicEvents.committed',
      eventIds: ['1'],
      eventSeqs: [1],
      firstEventSeq: 1,
      lastEventSeq: 1,
    }],
    nextPublicEventArchivePacketSeq: 2,
    roundActionOrder,
    gameSeed,
    ...(options.teamConfig ? { team: createTeamState(options.teamConfig, players.length, gameSeed, options.teamAssignments) } : {}),
    availableMajorImprovements: getVisibleMajorImprovementIds(majorImprovementSupply) ?? [...standardMajorImprovementIds],
    majorImprovementSupply,
    futureMeeples: [],
    pendingFutureMeeples: [],
    gameOver: false,
    enableCommunityDeck: options.enableCommunityDeck ?? false,
    enableParentCards: options.enableParentCards ?? false,
    enableThroughTheSeasons: options.enableThroughTheSeasons ?? false,
    throughTheSeasons: options.enableThroughTheSeasons
      ? createThroughTheSeasonsState(gameSeed)
      : null,
    enableFarmersOfTheMoor,
    farmersOfTheMoor,
    enableMoorBalanceRules: isMoorBalanceRulesEnabled(options),
    enableSnakeOpening,
    snakeOpening: enableSnakeOpening ? { reversed: false } : null,
    ...(classicDeckIds ? { cardEdition: 'classic' as const, classicDeckIds } : {}),
    ordinaryCardDecks,
    ordinaryCardDrawChoices: {},
    nextOrdinaryCardDrawChoiceSeq: 1,
    workPhaseObtainedResources: {},
    completedFeedingPhases: 0,
  }
  if (preparation === 'apply') {
    applyRoundGrowth(initialState)
    applySeasonPreparationAdjustments(initialState)
  }
  if (soloHandSelection && initialState.enableParentCards) {
    // Freeze the private parent deal now, but expose/settle it only after hands.
    initialState.parentSelection = createParentSelectionState(players.map(player => player.id), parentSelectionSeed)
    if (options.draftParents === false) {
      for (const candidates of Object.values(initialState.parentSelection.candidates)) {
        candidates.mother = candidates.mother.slice(0, 1)
        candidates.father = candidates.father.slice(0, 1)
      }
    }
  } else if (options.draftParents === false) {
    dealParentCardsIfNeeded(initialState, parentSelectionSeed)
  } else {
    startParentSelectionIfNeeded(initialState, parentSelectionSeed)
  }
  return initialState
}
