import { commitFarmOperation } from './farm-operations'
import { animalZoneOccupancyGroup, areZoneOccupancyLimitsSatisfied } from '../contract/animal-zone-occupancy'
import { countRoomAnimals } from './animals'
import type { GameState, PlayerState, Pasture } from '../contract/types.ts'
import { ALL_ANIMAL_KEYS, animalKeysForState, type AnimalKey } from '../contract/animals.ts'
import { positionKey } from '../domain/farm.ts'
import {
  getPastureAnimalCounts,
  getPastureCapacity,
  getPastureViews,
  withPastureAnimalCounts,
  type Pasture as PastureView,
} from './pasture'
import {
  getCardEffect,
  notifyAnimalsRemovedFromCardEffects,
  type Meeple,
  type PastureCapacityModifier,
} from '../cards/card-effects.ts'
import { playerHasCardCapability } from '../cards/helpers/card-type.ts'
import {
  clampAnimalCountsToCapacity,
  compactAnimalCounts,
  createAnimalCounts,
  isAnimalKey,
  readAnimalHolderCounts,
  singleAnimalType,
  sumAnimalCounts,
  writeAnimalHolderCounts,
  type AnimalCounts,
} from './animal-holder-state.ts'

// ---------------------------------------------------------------------------
// AnimalZone type and computation helpers (formerly in
// `shared/actions/helpers/animal-zones.ts`). Inlined here so the domain
// layer is self-contained.
// ---------------------------------------------------------------------------

export type AnimalZone = {
  id: string
  zoneType: 'pasture' | 'house' | 'stable' | 'card'
  capacity: number
  blocked?: boolean
  houseAnimalZone?: boolean
  animalType?: AnimalType | null
  animalCount?: number
  animalCounts?: Partial<Record<AnimalType, number>>
  allowedAnimalType?: AnimalType | null
  allowedAnimalTypes?: AnimalType[]
  /** At most this many species may share the zone; requires `allowedAnimalType: null`. */
  maxAnimalTypes?: number
  /** Animals that must stay in this zone, by species: no reorganization may lower them. */
  minimumAnimalCounts?: Partial<Record<AnimalType, number>>
  cardId?: string
  ownerPlayerId?: string
  animalOwnerPlayerId?: string
  breedingOwnerPlayerId?: string
  displayOwnerName?: string
  pastureIndex?: number
  farmPosition?: { row: number; col: number }
  /** Aggregate capacity supplied entirely by spaces on the zone owner's farm. */
  farmyardBacked?: true
  countsFarmyardSpaceAsUnused?: boolean
  displaySource?: 'played-card' | 'farm-position' | 'borrowed-played-card'
  occupancyGroup?: string
  occupiedZoneLimit?: number
  capacityCounterKey?: string
  capacityLossOnPayment?: boolean
  requiredEmptyZoneGroupIds?: string[]
}

type AnimalType = AnimalKey

export const buildCardAnimalZoneId = (
  cardId: string,
  position?: { row: number; col: number },
): string => position
  ? `card:${cardId}@${positionKey(position)}`
  : `card:${cardId}`

export const buildFarmyardCardAnimalZone = (
  cardId: string,
  { capacity, allowedAnimalType, farmPosition }: Pick<AnimalZone, 'capacity' | 'allowedAnimalType' | 'farmPosition'>,
): AnimalZone => ({
  id: buildCardAnimalZoneId(cardId, farmPosition),
  zoneType: 'card',
  cardId,
  capacity,
  animalType: allowedAnimalType ?? null,
  animalCount: 0,
  allowedAnimalType,
  ...(farmPosition ? { farmPosition, displaySource: 'farm-position' } : { farmyardBacked: true }),
})

export const buildHostedCardAnimalZoneId = (
  cardId: string,
  ownerPlayerId: string,
  animalOwnerPlayerId: string,
): string => `card:${cardId}:owner:${ownerPlayerId}:animalOwner:${animalOwnerPlayerId}`

export const isHouseAnimalZone = (zone: AnimalZone): boolean =>
  zone.zoneType === 'house' || zone.houseAnimalZone === true

export const countHouseAnimals = (
  player: PlayerState,
  state: GameState = { completedFeedingPhases: 0 } as GameState,
  type?: AnimalType,
): number =>
  computeAnimalZones(player, state)
    .filter(isHouseAnimalZone)
    .reduce((sum, zone) => {
      const count = zone.animalCount ?? 0
      if (count <= 0) return sum
      if (!zone.animalType) return sum
      if (type && zone.animalType !== type) return sum
      return sum + count
    }, 0)

const getPlayedCardIds = (player: PlayerState) => [
  ...(player.minorPlayed ?? []),
  ...(player.occupationPlayed ?? []),
  ...(player.improvements ?? []),
]

const collectPastureCapacityModifiers = (
  player: PlayerState,
  state: GameState,
): PastureCapacityModifier[] =>
  getPlayedCardIds(player).flatMap((cardId) =>
    getCardEffect(cardId)?.computePastureCapacityModifiers?.(player, state) ?? [],
  )

const applyPastureCapacityModifiers = (
  baseCapacity: number,
  ctx: {
    player: PlayerState
    state: GameState
    pasture: PastureView
    pastureIndex: number
  },
  modifiers: PastureCapacityModifier[],
): number => {
  let capacity = baseCapacity
  for (const modifier of modifiers.filter((mod) => mod.kind === 'replacement')) {
    if (modifier.appliesTo && !modifier.appliesTo(ctx)) continue
    capacity = modifier.apply(capacity, ctx)
  }
  for (const modifier of modifiers.filter((mod) => mod.kind === 'additive')) {
    if (modifier.appliesTo && !modifier.appliesTo(ctx)) continue
    capacity = modifier.apply(capacity, ctx)
  }
  return capacity
}

export const readAnimalCountsForZoneAssignment = (value: unknown): AnimalCounts => {
  const counts = readAnimalHolderCounts(value)
  if (sumAnimalCounts(counts) > 0) return counts
  if (!value || typeof value !== 'object') return counts
  const assignment = value as { animalType?: unknown; animalCount?: unknown }
  if (!isAnimalKey(assignment.animalType)) return counts
  if (typeof assignment.animalCount !== 'number' || !Number.isFinite(assignment.animalCount)) return counts
  counts[assignment.animalType] = Math.max(0, Math.floor(assignment.animalCount))
  return counts
}

export const areRequiredEmptyZoneGroupsSatisfied = (
  zones: readonly Pick<AnimalZone, 'requiredEmptyZoneGroupIds' | 'animalCount' | 'animalCounts'>[],
): boolean => {
  const groupIds = new Set(zones.flatMap((zone) => zone.requiredEmptyZoneGroupIds ?? []))
  return [...groupIds].every((groupId) => zones.some((zone) =>
    zone.requiredEmptyZoneGroupIds?.includes(groupId)
    && Math.max(
      sumAnimalCounts(readAnimalCountsForZoneAssignment(zone)),
      Math.max(0, zone.animalCount ?? 0),
    ) === 0,
  ))
}

const isAnimalKeyForState = (state: GameState, value: unknown): value is AnimalType =>
  isAnimalKey(value) && animalKeysForState(state).includes(value)

const fixedAnimalTypeForZone = (state: GameState, zone: AnimalZone): AnimalType | null => {
  if ('allowedAnimalType' in zone && zone.allowedAnimalType == null) return null
  if (isAnimalKeyForState(state, zone.allowedAnimalType)) return zone.allowedAnimalType
  if (isAnimalKeyForState(state, zone.animalType)) return zone.animalType
  return null
}

const allowsMixedAnimalTypes = (zone: AnimalZone): boolean =>
  'allowedAnimalType' in zone && zone.allowedAnimalType == null

const maxAnimalTypesForZone = (zone: Pick<AnimalZone, 'maxAnimalTypes'>): number =>
  typeof zone.maxAnimalTypes === 'number' && Number.isFinite(zone.maxAnimalTypes)
    ? Math.max(1, Math.floor(zone.maxAnimalTypes))
    : Infinity

/** True when every zone keeps at least its `minimumAnimalCounts` of each species. */
export const areZoneAnimalMinimumsSatisfied = (
  zones: readonly Pick<AnimalZone, 'minimumAnimalCounts' | 'animalCounts'>[],
): boolean => zones.every((zone) => ALL_ANIMAL_KEYS.every((key) =>
  (zone.animalCounts?.[key] ?? 0) >= (zone.minimumAnimalCounts?.[key] ?? 0),
))

const occupiedAnimalTypeCount = (counts: Partial<Record<AnimalType, number>>): number =>
  ALL_ANIMAL_KEYS.filter((key) => (counts[key] ?? 0) > 0).length

/** Keep the most numerous species up to the zone's species limit. */
const limitAnimalTypes = (
  zone: Pick<AnimalZone, 'maxAnimalTypes'>,
  counts: Partial<Record<AnimalType, number>>,
) => {
  const limit = maxAnimalTypesForZone(zone)
  const occupied = ALL_ANIMAL_KEYS.filter((key) => (counts[key] ?? 0) > 0)
  if (occupied.length <= limit) return
  const kept = new Set([...occupied].sort((a, b) => (counts[b] ?? 0) - (counts[a] ?? 0)).slice(0, limit))
  for (const key of occupied) if (!kept.has(key)) counts[key] = 0
}

const preferredSingleAnimalType = (
  state: GameState,
  value: unknown,
  counts: Partial<Record<AnimalType, number>>,
): AnimalType | null => {
  const assignment = value && typeof value === 'object'
    ? value as { animalType?: unknown }
    : undefined
  if (isAnimalKeyForState(state, assignment?.animalType) && (counts[assignment.animalType] ?? 0) > 0) {
    return assignment.animalType
  }
  const keys = animalKeysForState(state)
  return singleAnimalType(counts) ?? keys.find((key) => (counts[key] ?? 0) > 0) ?? null
}

const applyAnimalCountsToZone = (
  zone: AnimalZone,
  counts: Partial<Record<AnimalType, number>>,
  fixedAnimalType: AnimalType | null,
) => {
  const compact = compactAnimalCounts(counts)
  const total = sumAnimalCounts(compact)
  if (fixedAnimalType || 'allowedAnimalType' in zone) zone.allowedAnimalType = fixedAnimalType
  else delete zone.allowedAnimalType
  zone.animalCount = total
  if (total <= 0) {
    delete zone.animalCounts
    zone.animalType = fixedAnimalType
    return
  }
  zone.animalCounts = compact
  zone.animalType = singleAnimalType(compact) ?? fixedAnimalType
}

const expandCountsToMeeples = (counts: Partial<Record<AnimalType, number>>): Meeple[] =>
  ALL_ANIMAL_KEYS.flatMap((type) =>
    Array.from({ length: Math.max(0, Math.floor(counts[type] ?? 0)) }, () => ({ type } as Meeple)),
  )

export const normalizeAnimalCountsForZone = (
  state: GameState,
  player: PlayerState,
  zone: AnimalZone,
  value: unknown,
): AnimalCounts => {
  const fixedType = fixedAnimalTypeForZone(state, zone)
  const raw = readAnimalCountsForZoneAssignment(value)
  const keys = animalKeysForState(state)
  for (const key of ALL_ANIMAL_KEYS) {
    if (!keys.includes(key)) raw[key] = 0
  }
  if (fixedType) {
    for (const key of keys) {
      if (key !== fixedType) raw[key] = 0
    }
  } else if (!allowsMixedAnimalTypes(zone)) {
    const type = preferredSingleAnimalType(state, value, raw)
    for (const key of keys) {
      if (key !== type) raw[key] = 0
    }
  } else {
    limitAnimalTypes(zone, raw)
  }
  let counts = raw
  const total = sumAnimalCounts(counts)
  if (total <= 0) return clampAnimalCountsToCapacity(counts, zone.capacity).counts
  const candidateZone: AnimalZone = {
    ...zone,
    animalType: singleAnimalType(counts) ?? fixedType,
    animalCount: total,
    animalCounts: compactAnimalCounts(counts),
    allowedAnimalType: fixedType,
  }
  const invalid = computeInvalidAnimalsForZone(state, player, candidateZone)
  for (const meeple of invalid) {
    counts[meeple.type] = Math.max(0, (counts[meeple.type] ?? 0) - 1)
  }
  counts = clampAnimalCountsToCapacity(counts, zone.capacity).counts
  return counts
}

export const getAllowedAnimalTypesForZone = (
  state: GameState,
  player: PlayerState,
  zone: AnimalZone,
): AnimalType[] => animalKeysForState(state).filter((animal) => {
  const candidate = createAnimalCounts(state.enableFarmersOfTheMoor === true)
  candidate[animal] = 1
  const normalized = normalizeAnimalCountsForZone(state, player, zone, { animalCounts: candidate })
  return (normalized[animal] ?? 0) > 0
})

const rehydrateAnimalHolderZones = (
  state: GameState,
  player: PlayerState,
  zones: AnimalZone[],
) => {
  for (const zone of zones) {
    if (zone.zoneType !== 'card' || !zone.cardId) continue
    const storagePlayer = zone.ownerPlayerId
      ? state.players?.find((candidate) => candidate.id === zone.ownerPlayerId) ?? player
      : player
    if (typeof storagePlayer.cardStates?.[zone.cardId]?.counters?.held === 'number') continue
    const fixedType = fixedAnimalTypeForZone(state, zone)
    const extraData = storagePlayer.cardStates?.[zone.cardId]?.extraData
    const countsByZone = extraData?.animalCountsByZone
    const keyedCounts = countsByZone && typeof countsByZone === 'object'
      ? (countsByZone as Record<string, unknown>)[zone.id]
      : undefined
    const stored = keyedCounts !== undefined
      ? keyedCounts
      : zone.id === buildCardAnimalZoneId(zone.cardId)
        ? extraData
        : undefined
    const counts = normalizeAnimalCountsForZone(state, player, zone, stored)
    applyAnimalCountsToZone(zone, counts, fixedType)
  }
}

const ensureCardExtraData = (
  player: PlayerState,
  cardId: string,
): Record<string, unknown> | null => {
  const cardState = player.cardStates?.[cardId]
  if (!cardState) return null
  if (!cardState.extraData || typeof cardState.extraData !== 'object') cardState.extraData = {}
  return cardState.extraData as Record<string, unknown>
}

const storagePlayerForCardZone = (
  state: GameState,
  player: PlayerState,
  zone: AnimalZone,
): PlayerState => zone.ownerPlayerId
  ? state.players?.find((candidate) => candidate.id === zone.ownerPlayerId) ?? player
  : player

const isCounterBackedAnimalZone = (zone: AnimalZone): boolean =>
  zone.zoneType === 'card' && typeof zone.capacityCounterKey === 'string'

const animalOwnerIdFromZoneId = (zoneId: string): string | undefined =>
  zoneId.match(/:animalOwner:([^:]+)$/)?.[1]

const preservedCardZoneEntries = (
  extraData: Record<string, unknown>,
  currentAnimalOwnerPlayerId: string,
  activeZoneIds: Set<string>,
): Record<string, unknown> => {
  const zoneCounts = extraData.animalCountsByZone
  if (!zoneCounts || typeof zoneCounts !== 'object') return {}
  const preserved: Record<string, unknown> = {}
  for (const [zoneId, entry] of Object.entries(zoneCounts)) {
    if (activeZoneIds.has(zoneId)) continue
    if (!entry || typeof entry !== 'object') continue
    const animalOwnerPlayerId = typeof (entry as { animalOwnerPlayerId?: unknown }).animalOwnerPlayerId === 'string'
      ? (entry as { animalOwnerPlayerId: string }).animalOwnerPlayerId
      : animalOwnerIdFromZoneId(zoneId)
    if (!animalOwnerPlayerId) continue
    if (animalOwnerPlayerId === currentAnimalOwnerPlayerId) continue
    preserved[zoneId] = entry
  }
  return preserved
}

const clearAnimalHolderStorage = (extraData: Record<string, unknown>) => {
  delete extraData.animalCountsByZone
  delete extraData.animalCounts
  delete extraData.animalType
  delete extraData.held
}

const clearInactiveCardZoneStorage = (
  player: PlayerState,
  activeCardZones: AnimalZone[],
) => {
  const activeCardIds = new Set(activeCardZones.map((zone) => zone.cardId).filter(Boolean))
  for (const cardId of getPlayedCardIds(player)) {
    if (activeCardIds.has(cardId)) continue
    const extraData = player.cardStates?.[cardId]?.extraData
    if (!extraData || typeof extraData !== 'object') continue
    const preserved = preservedCardZoneEntries(extraData, player.id, new Set())
    clearAnimalHolderStorage(extraData as Record<string, unknown>)
    if (Object.keys(preserved).length > 0) extraData.animalCountsByZone = preserved
  }
}

const writeCardZoneStorage = (
  state: GameState,
  player: PlayerState,
  cardZones: AnimalZone[],
) => {
  const byStorageAndCard = new Map<string, { storagePlayer: PlayerState; zones: AnimalZone[] }>()
  for (const zone of cardZones) {
    if (!zone.cardId) continue
    const storagePlayer = storagePlayerForCardZone(state, player, zone)
    const key = `${storagePlayer.id}:${zone.cardId}`
    const entry = byStorageAndCard.get(key) ?? { storagePlayer, zones: [] }
    entry.zones.push(zone)
    byStorageAndCard.set(key, entry)
  }
  clearInactiveCardZoneStorage(
    player,
    [...byStorageAndCard.values()]
      .filter((entry) => entry.storagePlayer.id === player.id)
      .flatMap((entry) => entry.zones),
  )
  for (const { storagePlayer, zones } of byStorageAndCard.values()) {
    const cardId = zones[0]?.cardId
    if (!cardId) continue
    const extraData = ensureCardExtraData(storagePlayer, cardId)
    if (!extraData) continue
    const useZoneStorage = zones.length > 1 || zones.some((zone) =>
      zone.id !== buildCardAnimalZoneId(cardId) || zone.farmPosition
    )
    if (!useZoneStorage) {
      writeAnimalHolderCounts(extraData, readAnimalCountsForZoneAssignment(zones[0]))
      delete extraData.animalCountsByZone
      continue
    }
    const activeZoneIds = new Set(zones.map((zone) => zone.id))
    const next: Record<string, unknown> = {
      ...preservedCardZoneEntries(extraData, player.id, activeZoneIds),
    }
    for (const zone of zones) {
      const counts = readAnimalCountsForZoneAssignment(zone)
      if (sumAnimalCounts(counts) <= 0) continue
      const slot: Record<string, unknown> = {}
      writeAnimalHolderCounts(slot, counts)
      slot.capacity = zone.capacity
      if (zone.cardId) slot.cardId = zone.cardId
      if (zone.ownerPlayerId) slot.ownerPlayerId = zone.ownerPlayerId
      if (zone.animalOwnerPlayerId) slot.animalOwnerPlayerId = zone.animalOwnerPlayerId
      if (zone.allowedAnimalType !== undefined) slot.allowedAnimalType = zone.allowedAnimalType
      if (zone.allowedAnimalTypes) slot.allowedAnimalTypes = zone.allowedAnimalTypes
      if (zone.farmPosition) slot.farmPosition = zone.farmPosition
      next[zone.id] = slot
    }
    if (Object.keys(next).length > 0) extraData.animalCountsByZone = next
    else delete extraData.animalCountsByZone
    delete extraData.animalCounts
    delete extraData.animalType
    delete extraData.held
  }
}

export const syncCardAnimalStorage = (state: GameState, player: PlayerState): void => {
  writeCardZoneStorage(state, player, computeAnimalZones(player, state).filter((zone) =>
    zone.zoneType === 'card' && !isCounterBackedAnimalZone(zone),
  ))
}

export const getPlacedAnimalsByType = (player: PlayerState, state: GameState): AnimalCounts => {
  const counts = createAnimalCounts(state.enableFarmersOfTheMoor === true)
  for (const zone of computeAnimalZones(player, state)) {
    const assigned = normalizeAnimalCountsForZone(state, player, zone, zone)
    for (const animal of animalKeysForState(state)) counts[animal] = (counts[animal] ?? 0) + (assigned[animal] ?? 0)
  }
  return counts
}

const reserveCardZoneAnimals = (
  state: GameState,
  player: PlayerState,
  zones: AnimalZone[],
  totals: Partial<Record<AnimalType, number>>,
): AnimalCounts => {
  const reserved = createAnimalCounts(state.enableFarmersOfTheMoor === true)
  const cardZones = zones.filter((zone) => zone.zoneType === 'card' && zone.cardId)
  for (const zone of cardZones) {
    const counts = clampAnimalCountsToCapacity(
      readAnimalCountsForZoneAssignment(zone),
      zone.capacity,
    ).counts
    const kept = createAnimalCounts(state.enableFarmersOfTheMoor === true)
    for (const animalType of animalKeysForState(state)) {
      const take = Math.min(counts[animalType] ?? 0, totals[animalType] ?? 0)
      if (take <= 0) continue
      kept[animalType] = take
      reserved[animalType] = (reserved[animalType] ?? 0) + take
      totals[animalType] = (totals[animalType] ?? 0) - take
    }
    applyAnimalCountsToZone(zone, kept, fixedAnimalTypeForZone(state, zone))
  }
  writeCardZoneStorage(state, player, cardZones.filter((zone) => !isCounterBackedAnimalZone(zone)))
  return reserved
}

/** Loose-stable tile keys (stables not inside any pasture). */
export const getLooseStableKeys = (player: PlayerState) => {
  const pastureTiles = new Set(
    player.pastures.flatMap((pasture) =>
      (pasture.tiles ?? []).map((tile) => positionKey(tile)),
    ),
  )
  return player.stableTiles
    .map((tile) => positionKey(tile))
    .filter((key) => !pastureTiles.has(key))
}

/** Compute the full list of animal zones (pastures + house + loose stables + card zones). */
export const computeAnimalZones = (
  player: PlayerState,
  state: GameState = { completedFeedingPhases: 0 } as GameState,
): AnimalZone[] => {
  const allCards = getPlayedCardIds(player)
  const pastureCapacityModifiers = collectPastureCapacityModifiers(player, state)
  const zones: AnimalZone[] = [
    ...getPastureViews(player).map((pasture, index) => {
      const capacity = applyPastureCapacityModifiers(
        pasture.capacity,
        { player, state, pasture, pastureIndex: index },
        pastureCapacityModifiers,
      )
      const counts = getPastureAnimalCounts(pasture)
      const animalType = singleAnimalType(counts)
      const animalCount = sumAnimalCounts(counts)
      return {
        id: pasture.id,
        zoneType: 'pasture' as const,
        capacity,
        animalType,
        animalCount,
        ...(animalCount > 0 && !animalType ? { animalCounts: compactAnimalCounts(counts) } : {}),
        pastureIndex: index,
      }
    }),
    ...player.roomTiles.map(tile => ({
      id: `house:${positionKey(tile)}`,
      zoneType: 'house' as const,
      capacity: 1,
      houseAnimalZone: true,
      farmPosition: tile,
      occupancyGroup: `house:${player.id}`,
      occupiedZoneLimit: 1,
      animalType: player.houseAnimals?.[positionKey(tile)] ?? null,
      animalCount: player.houseAnimals?.[positionKey(tile)] ? 1 : 0,
    })),
    ...getLooseStableKeys(player).map((key) => ({
      id: `stable:${key}`,
      zoneType: 'stable' as const,
      capacity: 1,
      animalType: player.stableAnimals?.[key]?.animalType ?? null,
      animalCount: player.stableAnimals?.[key]?.animalCount ?? 0,
    })),
  ]
  for (const cardId of allCards) {
    const effect = getCardEffect(cardId)
    if (effect?.onComputeAnimalZones) {
      const firstNewZoneIndex = zones.length
      const result = effect.onComputeAnimalZones(player, zones, state)
      if (Array.isArray(result)) {
        zones.push(...result)
      }
      for (let i = firstNewZoneIndex; i < zones.length; i += 1) {
        const zone = zones[i]!
        if (zone.zoneType !== 'card') continue
        if (!zone.cardId) zone.cardId = cardId
        zone.ownerPlayerId ??= player.id
        zone.animalOwnerPlayerId ??= player.id
        zone.displaySource ??= 'played-card'
      }
    }
  }
  for (const owner of state.players ?? []) {
    if (owner.id === player.id) continue
    for (const cardId of getPlayedCardIds(owner)) {
      const effect = getCardEffect(cardId)
      if (!effect?.onComputeSharedAnimalZones) continue
      const firstNewZoneIndex = zones.length
      const result = effect.onComputeSharedAnimalZones(owner, player, zones, state)
      if (Array.isArray(result)) {
        zones.push(...result)
      }
      for (let i = firstNewZoneIndex; i < zones.length; i += 1) {
        const zone = zones[i]!
        if (zone.zoneType !== 'card') continue
        if (!zone.cardId) zone.cardId = cardId
        zone.ownerPlayerId ??= owner.id
        zone.animalOwnerPlayerId ??= player.id
        zone.displayOwnerName ??= owner.name
        zone.displaySource = 'borrowed-played-card'
      }
    }
  }
  if (playerHasCardCapability(player, 'blocksHouseAnimalZones')) {
    for (let i = zones.length - 1; i >= 0; i -= 1) {
      if (isHouseAnimalZone(zones[i]!)) zones.splice(i, 1)
    }
  }
  zones.forEach((zone) => {
    if (zone.blocked) {
      zone.capacity = 0
    }
  })
  const roomZones = zones.filter(zone => zone.zoneType === 'house')
  const roomLimit = Math.min(...roomZones.map(zone => zone.occupiedZoneLimit ?? Infinity))
  if (roomLimit === 1) {
    const anchor = player.roomTiles.reduce<typeof player.roomTiles[number] | undefined>((bottomLeft, tile) =>
      !bottomLeft || tile.col < bottomLeft.col || (tile.col === bottomLeft.col && tile.row > bottomLeft.row)
        ? tile : bottomLeft, undefined)
    for (let i = zones.length - 1; i >= 0; i -= 1) {
      const zone = zones[i]!
      if (zone.zoneType === 'house' && (!anchor || zone.id !== `house:${positionKey(anchor)}`)) zones.splice(i, 1)
    }
  }
  rehydrateAnimalHolderZones(state, player, zones)
  return zones
}

/** Canonicalize an existing ordinary pet at an authoritative write boundary.
 * This is a move of its room identity, not a new animal placement.
 */
export const reconcileOrdinaryHousePet = (player: PlayerState, state: GameState): void => {
  const animals = Object.values(player.houseAnimals ?? {})
  const animal = animals[0]
  if (animals.length !== 1 || !animal) return
  const rooms = computeAnimalZones(player, state).filter(zone => zone.zoneType === 'house')
  const room = rooms[0]
  if (rooms.length !== 1 || !room || room.occupiedZoneLimit !== 1 || room.capacity < 1 || room.blocked || !room.farmPosition) return
  const key = positionKey(room.farmPosition)
  if (player.houseAnimals?.[key] !== animal) player.houseAnimals = { [key]: animal }
}

/** Total assigned animal count across pastures + house + loose stables. */
export const getAssignedAnimalCount = (player: PlayerState) => {
  const pastureCount = player.pastures.reduce(
    (sum, pasture) => sum + pasture.animalCount,
    0,
  )
  const houseCount = countRoomAnimals(player)
  const stableCount = Object.values(player.stableAnimals ?? {}).reduce((sum, assignment) => sum + assignment.animalCount, 0)
  return pastureCount + houseCount + stableCount
}

/** Total animal capacity across all zones. */
export const getTotalAnimalCapacity = (
  player: PlayerState,
  state: GameState = { completedFeedingPhases: 0 } as GameState,
) => {
  const zones = computeAnimalZones(player, state)
  let capacity = zones.reduce((sum, zone) => sum + zone.capacity, 0)
  const groups = new Set(zones.map(animalZoneOccupancyGroup).filter(group => group !== undefined))
  for (const group of groups) {
    const members = zones.filter(zone => animalZoneOccupancyGroup(zone) === group)
    const limit = Math.min(...members.map(zone => zone.occupiedZoneLimit ?? Infinity))
    const capacities = members.map(zone => zone.capacity).sort((a, b) => b - a)
    capacity -= capacities.slice(limit).reduce((sum, value) => sum + value, 0)
  }
  return capacity
}

const expandZoneToMeeples = (zone: AnimalZone): Meeple[] => {
  const counts = readAnimalCountsForZoneAssignment(zone)
  return expandCountsToMeeples(counts)
}

/**
 * Run the owning card's `getInvalidAnimals` hook for a card-typed zone.
 * Returns the meeples flagged invalid by the card. Returns an empty list if
 * the zone is not card-typed or the card has no hook registered.
 */
export const computeInvalidAnimalsForZone = (
  state: GameState,
  player: PlayerState,
  zone: AnimalZone,
): Meeple[] => {
  if (zone.zoneType !== 'card' || !zone.cardId) return []
  const effect = getCardEffect(zone.cardId)
  if (!effect?.getInvalidAnimals) return []
  const meeples = expandZoneToMeeples(zone)
  try {
    return effect.getInvalidAnimals(player, zone, meeples, state)
  } catch (err) {
    if (zone.cardId.startsWith('CUSTOM_')) {
      console.warn(
        `[animal-zones] custom card ${zone.cardId} getInvalidAnimals threw, skipping:`,
        err,
      )
      return []
    }
    throw err
  }
}

type AnimalAccommodationWorkZone = AnimalZone & {
  animalCounts: AnimalCounts
  animalCount: number
}

const createAccommodationWorkZone = (
  state: GameState,
  zone: AnimalZone,
): AnimalAccommodationWorkZone => {
  const workZone: AnimalAccommodationWorkZone = {
    ...zone,
    animalCounts: createAnimalCounts(state.enableFarmersOfTheMoor === true),
    animalCount: 0,
    animalType: null,
  }
  return workZone
}

const targetAnimalList = (
  state: GameState,
  targetCounts: Partial<Record<AnimalType, number>>,
): AnimalType[] | null => {
  const keys = animalKeysForState(state)
  for (const key of ALL_ANIMAL_KEYS) {
    if (!keys.includes(key) && (targetCounts[key] ?? 0) > 0) return null
  }
  return keys.flatMap((key) =>
    Array.from({ length: Math.max(0, Math.floor(targetCounts[key] ?? 0)) }, () => key),
  )
}

const candidateZoneWithAnimal = (
  zone: AnimalAccommodationWorkZone,
  type: AnimalType,
): AnimalAccommodationWorkZone => {
  const animalCounts = { ...zone.animalCounts }
  animalCounts[type] = (animalCounts[type] ?? 0) + 1
  const animalCount = zone.animalCount + 1
  return {
    ...zone,
    animalCounts,
    animalCount,
    animalType: singleAnimalType(animalCounts),
  }
}

const canPlaceAnimalInWorkZone = (
  state: GameState,
  player: PlayerState,
  zones: AnimalAccommodationWorkZone[],
  zoneIndex: number,
  zone: AnimalAccommodationWorkZone,
  type: AnimalType,
): AnimalAccommodationWorkZone | null => {
  if (zone.blocked || zone.animalCount >= zone.capacity) return null
  if (!areZoneOccupancyLimitsSatisfied(zones.map((entry, index) =>
    index === zoneIndex ? { ...entry, animalCount: zone.animalCount + 1 } : entry,
  ))) return null
  if ('allowedAnimalType' in zone && zone.allowedAnimalType !== null && zone.allowedAnimalType !== type) {
    return null
  }
  if (!allowsMixedAnimalTypes(zone) && zone.animalCount > 0 && (zone.animalCounts[type] ?? 0) <= 0) {
    return null
  }
  if ((zone.animalCounts[type] ?? 0) <= 0
    && occupiedAnimalTypeCount(zone.animalCounts) >= maxAnimalTypesForZone(zone)) return null
  const next = candidateZoneWithAnimal(zone, type)
  return computeInvalidAnimalsForZone(state, player, next).length === 0 ? next : null
}

export const canAccommodateAnimalTotals = (
  state: GameState,
  player: PlayerState,
  targetCounts: Partial<Record<AnimalType, number>>,
): boolean => {
  const animals = targetAnimalList(state, targetCounts)
  if (!animals) return false
  const zones = computeAnimalZones(player, state).map((zone) => createAccommodationWorkZone(state, zone))
  const animalKeys = animalKeysForState(state)
  const failedStates = new Set<string>()
  const stateKey = (index: number, currentZones: AnimalAccommodationWorkZone[]) =>
    `${index}|${currentZones.map((zone) =>
      `${zone.animalCount}:${animalKeys.map((key) => zone.animalCounts[key] ?? 0).join(',')}`,
    ).join('|')}`
  const placeFrom = (index: number, currentZones: AnimalAccommodationWorkZone[]): boolean => {
    const type = animals[index]
    if (!type) return areRequiredEmptyZoneGroupsSatisfied(currentZones)
    const key = stateKey(index, currentZones)
    if (failedStates.has(key)) return false
    for (let i = 0; i < currentZones.length; i += 1) {
      const nextZone = canPlaceAnimalInWorkZone(state, player, currentZones, i, currentZones[i]!, type)
      if (!nextZone) continue
      const nextZones = [...currentZones]
      nextZones[i] = nextZone
      if (placeFrom(index + 1, nextZones)) return true
    }
    failedStates.add(key)
    return false
  }
  return placeFrom(0, zones)
}

export const canAccommodateAllAnimals = (
  state: GameState,
  player: PlayerState,
  animals: readonly AnimalType[],
): boolean => {
  const targetCounts: Partial<Record<AnimalType, number>> = {}
  const enabledAnimals = animalKeysForState(state)
  for (const type of animals) {
    if (!enabledAnimals.includes(type)) return false
    targetCounts[type] = (targetCounts[type] ?? player.resources[type] ?? 0) + 1
  }
  for (const type of enabledAnimals) {
    targetCounts[type] ??= player.resources[type] ?? 0
  }
  return canAccommodateAnimalTotals(state, player, targetCounts)
}

/**
 * Propose additions to the current layout, without moving or removing animals.
 * Unlike accommodation queries, this maximizes a partial fixed-layout result.
 * Invalid existing layouts remain the player's responsibility.
 */
export const prefillAnimalZones = (
  state: GameState,
  player: PlayerState,
  zones: AnimalZone[] = computeAnimalZones(player, state),
): AnimalZone[] => {
  const keys = animalKeysForState(state)
  const workZones: AnimalAccommodationWorkZone[] = zones.map((zone) => {
    const animalCounts = readAnimalCountsForZoneAssignment(zone)
    return { ...zone, animalCounts, animalCount: sumAnimalCounts(animalCounts), animalType: singleAnimalType(animalCounts) }
  })
  const placed = createAnimalCounts(state.enableFarmersOfTheMoor === true)
  const groupKey = animalZoneOccupancyGroup
  const exclusiveCounts = new Map<string | undefined, number>()
  for (const zone of workZones) {
    for (const type of ALL_ANIMAL_KEYS) placed[type] = (placed[type] ?? 0) + (zone.animalCounts[type] ?? 0)
    const occupied = ALL_ANIMAL_KEYS.filter((type) => (zone.animalCounts[type] ?? 0) > 0)
    if (zone.animalCount > zone.capacity
      || (zone.blocked && zone.animalCount > 0)
      || occupied.some((type) => !keys.includes(type))
      || (!allowsMixedAnimalTypes(zone) && occupied.length > 1)
      || occupied.length > maxAnimalTypesForZone(zone)
      || (zone.allowedAnimalType != null && occupied.some((type) => type !== zone.allowedAnimalType))
      || computeInvalidAnimalsForZone(state, player, zone).length > 0) return zones
    if (groupKey(zone) !== undefined && zone.animalCount > 0) {
      exclusiveCounts.set(groupKey(zone), (exclusiveCounts.get(groupKey(zone)) ?? 0) + 1)
    }
  }
  if (!areRequiredEmptyZoneGroupsSatisfied(workZones)
    || keys.some((type) => (placed[type] ?? 0) > (player.resources[type] ?? 0))
    || workZones.some((zone) => groupKey(zone) !== undefined && zone.occupiedZoneLimit !== undefined
      && (exclusiveCounts.get(groupKey(zone)) ?? 0) > zone.occupiedZoneLimit)) return zones

  // A zone's floor is filled first, from unplaced animals and then from other zones' spare ones.
  let raisedToFloors = false
  for (const zone of workZones) {
    for (const type of keys) {
      let missing = (zone.minimumAnimalCounts?.[type] ?? 0) - (zone.animalCounts[type] ?? 0)
      if (missing <= 0) continue
      const unplaced = Math.min(missing, Math.max(0, (player.resources[type] ?? 0) - (placed[type] ?? 0)))
      placed[type] = (placed[type] ?? 0) + unplaced
      missing -= unplaced
      let added = unplaced
      for (const other of workZones) {
        if (missing <= 0) break
        if (other === zone) continue
        const spare = Math.min(missing, (other.animalCounts[type] ?? 0) - (other.minimumAnimalCounts?.[type] ?? 0))
        if (spare <= 0) continue
        other.animalCounts[type] = (other.animalCounts[type] ?? 0) - spare
        other.animalCount -= spare
        other.animalType = singleAnimalType(other.animalCounts)
        missing -= spare
        added += spare
      }
      if (added <= 0) continue
      zone.animalCounts[type] = (zone.animalCounts[type] ?? 0) + added
      zone.animalCount += added
      zone.animalType = singleAnimalType(zone.animalCounts)
      raisedToFloors = true
    }
  }

  const freeCapacity = workZones.reduce((sum, zone) => sum + Math.max(0, zone.capacity - zone.animalCount), 0)
  const animals = keys.flatMap((type) => Array.from({
    length: Math.min(freeCapacity, Math.max(0, Math.floor(player.resources[type] ?? 0) - (placed[type] ?? 0))),
  }, () => type))
  let best = workZones
  let bestAdded = 0
  const seen = new Set<string>()
  const emptyGroups = [...new Set(workZones.flatMap((zone) => zone.requiredEmptyZoneGroupIds ?? []))]
  const exclusiveLimits = new Map<string | undefined, number>()
  for (const zone of workZones) {
    if (groupKey(zone) !== undefined && zone.occupiedZoneLimit !== undefined) {
      exclusiveLimits.set(groupKey(zone), Math.min(
        exclusiveLimits.get(groupKey(zone)) ?? Infinity,
        Math.max(0, Math.floor(zone.occupiedZoneLimit)),
      ))
    }
  }
  const search = (index: number, current: AnimalAccommodationWorkZone[], added: number): void => {
    if (added > bestAdded) {
      best = current
      bestAdded = added
    }
    if (index === animals.length) return
    const free = freeCapacity - added
    let capacityBound = free
    for (const group of emptyGroups) {
      const reserved = Math.min(...current.filter((zone) =>
        zone.animalCount === 0 && zone.requiredEmptyZoneGroupIds?.includes(group),
      ).map((zone) => zone.capacity))
      // Use each group's bound separately: overlapping groups may share an empty zone.
      capacityBound = Math.min(capacityBound, free - reserved)
    }
    let exclusiveBound = free
    for (const [group, limit] of exclusiveLimits) {
      const members = current.filter((zone) => groupKey(zone) === group)
      const occupied = members.filter((zone) => zone.animalCount > 0).length
      const emptyCapacities = members.filter((zone) => zone.animalCount === 0)
        .map((zone) => zone.capacity).sort((a, b) => b - a)
      exclusiveBound -= emptyCapacities.slice(Math.max(0, limit - occupied)).reduce((sum, capacity) => sum + capacity, 0)
    }
    capacityBound = Math.min(capacityBound, exclusiveBound)
    if (added + Math.min(animals.length - index, capacityBound) <= bestAdded) return
    const key = index + '|' + current.map((zone) => keys.map((type) => zone.animalCounts[type] ?? 0).join(',')).join('|')
    if (seen.has(key)) return
    seen.add(key)
    const type = animals[index]!
    const indices = current.map((_, i) => i).sort((a, b) =>
      Number((current[b]!.animalCounts[type] ?? 0) > 0) - Number((current[a]!.animalCounts[type] ?? 0) > 0) || a - b,
    )
    for (const i of indices) {
      const candidate = canPlaceAnimalInWorkZone(state, player, current, i, current[i]!, type)
      if (!candidate) continue
      const next = [...current]
      next[i] = candidate
      const limit = exclusiveLimits.get(groupKey(candidate))
      if (limit !== undefined && next.filter((zone) => groupKey(zone) === groupKey(candidate) && zone.animalCount > 0).length > limit) continue
      if (areRequiredEmptyZoneGroupsSatisfied(next)) search(index + 1, next, added + 1)
    }
    search(index + 1, current, added)
  }
  search(0, workZones, 0)
  if (bestAdded === 0 && !raisedToFloors) return zones
  return best.map((zone, index) => ({
    ...zones[index]!,
    animalType: zone.animalType,
    animalCount: zone.animalCount,
    ...(allowsMixedAnimalTypes(zone) || zones[index]!.animalCounts
      ? { animalCounts: compactAnimalCounts(zone.animalCounts) } : {}),
  }))
}

/**
 * Imperative: rebalance animals across zones to fit current capacity.
 *
 * **MUTATES** `player.pastures`, `player.houseAnimals`,
 * `player.stableAnimals`, card animal-holder storage, and the per-type
 * counters in `player.resources`.
 */
export const enforceAnimalCapacity = (
  player: PlayerState,
  state: GameState = { completedFeedingPhases: 0 } as GameState,
) => {
  const zones = computeAnimalZones(player, state)
  const zoneCapacity = (id: string) => zones.find((z) => z.id === id)?.capacity ?? 0

  const animalKeys = animalKeysForState(state)
  const totals: Partial<Record<AnimalType, number>> = {}
  for (const key of animalKeys) totals[key] = player.resources[key] ?? 0
  const resourcesBefore = { ...totals }
  const reservedCardTotals = reserveCardZoneAnimals(state, player, zones, totals)
  const looseStableKeys = getLooseStableKeys(player)
  const stableAnimals: PlayerState['stableAnimals'] = {}
  looseStableKeys.forEach((key) => {
    const assignment = player.stableAnimals?.[key]
    if (assignment) stableAnimals[key] = { ...assignment }
  })
  commitFarmOperation(player, { kind: 'pastures', positions: [], pastures: player.pastures.map((pasture) => {
    let capacity = zoneCapacity(pasture.id)
    const stored = getPastureAnimalCounts(pasture)
    const kept = createAnimalCounts(state.enableFarmersOfTheMoor === true)
    for (const animalType of animalKeys) {
      const count = Math.min(stored[animalType] ?? 0, totals[animalType] ?? 0, capacity)
      if (count <= 0) continue
      kept[animalType] = count
      totals[animalType] = (totals[animalType] ?? 0) - count
      capacity -= count
    }
    return withPastureAnimalCounts(pasture, kept)
  }) })
  const houseZones = zones.filter(zone => zone.zoneType === 'house')
  player.houseAnimals = {}
  const assignHouseAnimal = (zone: AnimalZone, animal: AnimalType): boolean => {
    const occupied = houseZones.map(candidate => ({ ...candidate,
      animalCount: candidate.id === zone.id || player.houseAnimals[candidate.id.slice('house:'.length)] ? 1 : 0,
    }))
    if (zone.capacity <= 0 || (totals[animal] ?? 0) <= 0 || !areZoneOccupancyLimitsSatisfied(occupied)) return false
    player.houseAnimals[zone.id.slice('house:'.length)] = animal
    totals[animal] = (totals[animal] ?? 0) - 1
    return true
  }
  for (const zone of houseZones) {
    if (zone.animalType) assignHouseAnimal(zone, zone.animalType)
  }
  looseStableKeys.forEach((key) => {
    const assignment = stableAnimals[key]
    if (!assignment) return
    const type = assignment.animalType
    const cap = zoneCapacity(`stable:${key}`)
    const remaining = totals[type] ?? 0
    const count = Math.min(remaining, cap)
    totals[type] = remaining - count
    if (count > 0) stableAnimals[key] = { animalType: type, animalCount: count }
    else delete stableAnimals[key]
  })
  const fillPasture = (pasture: Pasture, animalType: AnimalType) => {
    const capacity = zoneCapacity(pasture.id)
    const remaining = totals[animalType] ?? 0
    if (remaining <= 0) return pasture
    const count = Math.min(remaining, capacity)
    totals[animalType] = remaining - count
    return withPastureAnimalCounts(pasture, { [animalType]: count })
  }
  commitFarmOperation(player, { kind: 'pastures', positions: [], pastures: player.pastures.map((pasture) => {
    if (pasture.animalCount > 0) return pasture
    for (const animalType of animalKeys) {
      const next = fillPasture(pasture, animalType)
      if (next.animalType) return next
    }
    return pasture
  }) })
  for (const zone of houseZones) {
    if (player.houseAnimals[zone.id.slice('house:'.length)]) continue
    for (const animal of animalKeys) {
      if (assignHouseAnimal(zone, animal)) break
    }
  }
  looseStableKeys.forEach((key) => {
    if (stableAnimals[key]) return
    const capacity = zoneCapacity(`stable:${key}`)
    if (capacity <= 0) return
    for (const animalType of animalKeys) {
      if ((totals[animalType] ?? 0) <= 0) continue
      const animalCount = Math.min(totals[animalType] ?? 0, capacity)
      stableAnimals[key] = { animalType, animalCount }
      totals[animalType] = (totals[animalType] ?? 0) - animalCount
      return
    }
  })
  player.stableAnimals = stableAnimals
  for (const animalType of animalKeys) {
    player.resources[animalType] = reservedCardTotals[animalType] ?? 0
    player.resources[animalType] += player.pastures
      .reduce((sum, pasture) => sum + (getPastureAnimalCounts(pasture)[animalType] ?? 0), 0)
    player.resources[animalType] += Object.values(player.houseAnimals).filter(animal => animal === animalType).length
    Object.values(stableAnimals).forEach((assignment) => {
      if (assignment.animalType === animalType) player.resources[animalType] = (player.resources[animalType] ?? 0) + assignment.animalCount
    })
  }
  const removed = createAnimalCounts(state.enableFarmersOfTheMoor === true)
  for (const animalType of animalKeys) {
    const amount = (resourcesBefore[animalType] ?? 0) - (player.resources[animalType] ?? 0)
    if (amount > 0) removed[animalType] = amount
  }
  if (sumAnimalCounts(removed) > 0) notifyAnimalsRemovedFromCardEffects(state, player, removed)

  // Per-card zone validation hook: The reference `getInvalidAnimals($zone,...)`. We
  // run this for each card-typed zone so card authors can mirror the reference's
  // per-meeple constraint logic (e.g. C11 WildlifeReserve at most 1 of each
  // animal type, C12 CattleFarm dynamic-cap = pasture count). Concrete
  // resource adjustment on hook violations is per-card; the helper only
  // surfaces the invalid list so cards can react in their own listeners.
  const zonesForHook = computeAnimalZones(player, state)
  for (const zone of zonesForHook) {
    if (zone.zoneType !== 'card') continue
    computeInvalidAnimalsForZone(state, player, zone)
  }
}

// ---------------------------------------------------------------------------
// AnimalZones — domain facade class.
// ---------------------------------------------------------------------------

/**
 * View of a player's animal zones (pastures + house + loose stables +
 * card-typed zones). Owns the computation previously delegated to
 * `actions/helpers/animal-zones.ts`.
 *
 * Mutation contract: query methods do NOT mutate the underlying
 * `PlayerState`. Only `enforceCapacity()` mutates by design.
 */
export class AnimalZones {
  private readonly player: PlayerState
  private readonly state: GameState

  constructor(player: PlayerState, state: GameState) {
    this.player = player
    this.state = state
  }

  /** All zones (pastures, house, loose stables, card zones) the player has. */
  zones(): AnimalZone[] {
    return computeAnimalZones(this.player, this.state)
  }

  /** Actual animals already assigned outside pastures; capacity is never an animal count. */
  nonPastureAnimalCounts(): AnimalCounts {
    const totals = createAnimalCounts(this.state.enableFarmersOfTheMoor === true)
    for (const zone of this.zones()) {
      if (zone.zoneType === 'pasture') continue
      const counts = readAnimalCountsForZoneAssignment(zone)
      for (const key of ALL_ANIMAL_KEYS) totals[key] = (totals[key] ?? 0) + (counts[key] ?? 0)
    }
    return totals
  }

  /**
   * Count of a given animal type, or all assigned animals if no type given.
   */
  countAnimals(type?: AnimalType): number {
    if (type === undefined) {
      return getAssignedAnimalCount(this.player)
    }
    return (this.player.resources[type] as number) ?? 0
  }

  /** Total capacity across all zones (used for room-for-X questions). */
  totalCapacity(): number {
    return getTotalAnimalCapacity(this.player, this.state)
  }

  /**
   * Per-type remaining capacity (animals that still fit on the board).
   * NOTE: total capacity is type-agnostic in the reference; we report the same
   * `free` value for each animal type.
   */
  capacityRemaining(): Record<AnimalType, number> {
    const total = this.totalCapacity()
    const assigned = getAssignedAnimalCount(this.player)
    const free = Math.max(0, total - assigned)
    const result = {} as Record<AnimalType, number>
    for (const animalType of animalKeysForState(this.state)) result[animalType] = free
    return result
  }

  /**
   * Imperative: rebalance animals across zones to fit current capacity.
   * **MUTATES** `player.pastures`, `player.houseAnimals`,
   * `player.stableAnimals`, and the per-type counters in `player.resources`.
   */
  enforceCapacity(): void {
    enforceAnimalCapacity(this.player, this.state)
  }

  /** Capacity of a specific pasture zone (0 if not a pasture). */
  pastureCapacity(zoneId: string): number {
    const pasture = (this.player.pastures ?? []).find((p) => p.id === zoneId)
    if (!pasture) return 0
    return getPastureCapacity(this.player, pasture)
  }

  /** Loose-stable tile keys (stables not inside any pasture). */
  looseStableKeys(): string[] {
    return getLooseStableKeys(this.player)
  }

  /**
   * Per-card invalid-animals hook for a given zone. Returns the list of
   * meeple records flagged invalid by the card (e.g. C11 WildlifeReserve).
   * Returns empty list if zone is unknown or not card-typed.
   */
  invalidAnimalsForZone(zoneId: string) {
    const zone = this.zones().find((z) => z.id === zoneId)
    if (!zone) return []
    return computeInvalidAnimalsForZone(this.state, this.player, zone)
  }
}
