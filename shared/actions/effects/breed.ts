import { buildAnimalReorgRequest } from '../../domain/animal-reorg'
import type {
  ActionDefinition,
  ActionExecutionResult,
  ActionFlow,
  GameState,
  HarvestBreedSummary,
  OpenBirth,
  PlayerState,
} from '../../contract/types'
import type { EventSink } from '../../contract/events'
import { zoneRoomFor } from '../../contract/animal-zone-capacity'
import { animalKeysForState } from '../../contract/animals'
import { sumAnimalCounts } from '../../domain/animal-holder-state'
import {
  computeAnimalZones,
  readAnimalCountsForZoneAssignment,
  type AnimalZone,
} from '../../domain/animal-zones'
import {
  getBreedableAnimals,
  getCardBreedingPlaces,
  getBreedOffspringCount,
  getBreedThreshold,
  shouldEnforceReorganizeOnLastHarvest,
} from '../../cards/card-effects'
import type { BreedAnimalType, BreedingPlace, BreedThresholdContext } from '../../cards/card-effects'
import { countPastureWater } from '../../domain/canals'
import { hasUnsettledNonHarvestNewborns } from '../../domain/open-births'
import { getPastureAnimalCounts } from '../../domain/pasture'

export type BreedOptions = {
  animalTypes?: ReadonlyArray<BreedAnimalType>
  sourceCard: string
}

const breedingAnimalCount = (
  state: GameState,
  player: PlayerState,
  animalType: BreedAnimalType,
  ctx: BreedThresholdContext,
) => {
  let lent = 0
  let borrowed = 0
  for (const animalOwner of state.players ?? []) {
    let available: number | undefined
    for (const zone of computeAnimalZones(animalOwner, state)) {
      if (!zone.breedingOwnerPlayerId) continue
      if (zone.breedingOwnerPlayerId === zone.animalOwnerPlayerId) continue
      const amount = readAnimalCountsForZoneAssignment(zone)[animalType] ?? 0
      if (amount <= 0) continue
      if (zone.animalOwnerPlayerId === player.id) {
        lent += amount
        continue
      }
      if (available === undefined) {
        const owned = getBreedableAnimals(state, animalOwner, animalType, animalOwner.resources[animalType] ?? 0, ctx)
        available = Math.max(0, owned.count - owned.virtual)
      }
      const eligible = Math.min(available, amount)
      available -= eligible
      if (zone.breedingOwnerPlayerId === player.id) borrowed += eligible
    }
  }
  const own = getBreedableAnimals(state, player, animalType, Math.max(0, (player.resources[animalType] ?? 0) - lent), ctx)
  return { count: own.count + borrowed, virtual: own.virtual, borrowed }
}

type Litter = { type: BreedAnimalType; offspring: number; parents: number; births?: number }

const ordinaryLitter = (
  state: GameState,
  player: PlayerState,
  type: BreedAnimalType,
  ctx: BreedThresholdContext,
): Litter => {
  const { count: breedableCount, virtual, borrowed } = breedingAnimalCount(state, player, type, ctx)
  const threshold = getBreedThreshold(state, player, type, ctx)
  return {
    type,
    offspring: breedableCount < threshold ? 0 : getBreedOffspringCount(state, player, type, { ...ctx, breedableCount }),
    parents: Math.max(0, threshold - virtual - borrowed),
  }
}

const PAIR = 2

const birthsAt = (animals: number, water: number, threshold: number): number =>
  animals < threshold ? 0 : Math.min(water, Math.max(1, Math.floor(animals / Math.max(PAIR, threshold))))

const countStandingAnimals = (
  state: GameState,
  player: PlayerState,
  type: BreedAnimalType,
  ctx: BreedThresholdContext,
): number => {
  const { count, virtual } = getBreedableAnimals(state, player, type, player.resources[type] ?? 0, ctx)
  return Math.max(0, count - virtual)
}

type OccupiedBreedingPlace = BreedingPlace & { animals: Partial<Record<BreedAnimalType, number>> }

const cardBreedingZones = (state: GameState, player: PlayerState, ctx: BreedThresholdContext) => {
  const places = getCardBreedingPlaces(state, player, ctx).filter(({ water }) => water > 0)
  if (places.length === 0) return []
  const zones = new Map(computeAnimalZones(player, state).map(zone => [zone.id, zone]))
  return places.flatMap(place => {
    const zone = zones.get(place.zoneId)
    return zone ? [{ place, zone }] : []
  })
}

const breedingPlaces = (state: GameState, player: PlayerState, ctx: BreedThresholdContext): OccupiedBreedingPlace[] => [
  ...player.pastures.map(pasture => ({
    zoneId: pasture.id, water: countPastureWater(player, pasture.tiles ?? []), animals: getPastureAnimalCounts(pasture),
  })),
  ...cardBreedingZones(state, player, ctx).map(({ place, zone }) => ({ ...place, animals: readAnimalCountsForZoneAssignment(zone) })),
]

const wateredLitters = (
  state: GameState,
  player: PlayerState,
  types: readonly BreedAnimalType[],
  ctx: BreedThresholdContext,
  isOpen: (place: BreedingPlace) => boolean = () => true,
): Litter[] => {
  const places = breedingPlaces(state, player, ctx)
    .filter(isOpen)
    .sort((left, right) => Number(left.oneBirthFor !== undefined) - Number(right.oneBirthFor !== undefined))
  const parentsAt = new Map<string, number>()
  const singleBirths = new Set<string>()
  return types.map(type => {
    const threshold = getBreedThreshold(state, player, type, ctx)
    const breedableCount = countStandingAnimals(state, player, type, ctx)
    let unpaired = breedableCount
    let births = 0
    let parents = 0
    for (const { zoneId, water, animals, parentsNeeded = threshold, animalTypes, oneBirthFor } of places) {
      if (animalTypes?.includes(type) === false || (oneBirthFor !== undefined && singleBirths.has(oneBirthFor))) continue
      const key = `${zoneId}|${type}`
      const needed = Math.min(threshold, parentsNeeded)
      const possible = birthsAt(Math.min(unpaired, (animals[type] ?? 0) - (parentsAt.get(key) ?? 0)), water, needed)
      if (possible <= 0) continue
      const born = oneBirthFor === undefined ? possible : 1
      const paired = born === 1 ? needed : born * Math.max(PAIR, needed)
      if (oneBirthFor !== undefined) singleBirths.add(oneBirthFor)
      parentsAt.set(key, (parentsAt.get(key) ?? 0) + paired)
      births += born
      parents += paired
      unpaired -= paired
    }
    return {
      type,
      births,
      offspring: births === 0 ? 0 : births * getBreedOffspringCount(state, player, type, { ...ctx, breedableCount }),
      parents,
    }
  })
}

export const getAnimalTypesBredOnlyFor = (
  state: GameState, player: PlayerState, oneBirthFor: string, ctx: BreedThresholdContext,
): BreedAnimalType[] => animalKeysForState(state).filter(type => {
  const births = (isOpen?: (place: BreedingPlace) => boolean) => wateredLitters(state, player, [type], ctx, isOpen)[0]?.births ?? 0
  return births() > births(place => place.oneBirthFor !== oneBirthFor)
})

const breedingLitters = (state: GameState, player: PlayerState, opts: BreedOptions): Litter[] => {
  const types = opts.animalTypes ?? animalKeysForState(state)
  const ctx = { sourceCard: opts.sourceCard }
  const litters = state.enableIrrigation
    ? wateredLitters(state, player, types, ctx)
    : types.map((type) => ordinaryLitter(state, player, type, ctx))
  return litters.filter(({ offspring }) => offspring > 0)
}

type RoomyBreedingPlace = { zoneId: string; water: number; capacity: number; threshold: number; mostHere: number }

const mostBirths = (places: readonly RoomyBreedingPlace[], animals: number): number => {
  let best = Array.from({ length: animals + 1 }, () => 0)
  for (const { water, capacity, threshold, mostHere } of places) {
    best = best.map((_, total) => {
      let most = 0
      for (let inside = 0; inside <= Math.min(total, capacity); inside += 1) {
        most = Math.max(most, best[total - inside]! + Math.min(mostHere, birthsAt(inside, water, threshold)))
      }
      return most
    })
  }
  return best[animals]!
}

const wateredZones = (state: GameState, player: PlayerState, ctx: BreedThresholdContext) => {
  const zones = computeAnimalZones(player, state)
  const pastures = zones.flatMap((zone) => {
    const pasture = zone.pastureIndex === undefined ? undefined : player.pastures[zone.pastureIndex]
    const water = countPastureWater(player, pasture?.tiles ?? [])
    return pasture && water > 0 ? [{ zone, place: { zoneId: zone.id, water } as BreedingPlace }] : []
  })
  return { zones, watered: [...pastures, ...cardBreedingZones(state, player, ctx)] }
}

const waysToKeepZonesEmpty = (zones: readonly AnimalZone[]): string[][] =>
  [...new Set(zones.flatMap(({ requiredEmptyZoneGroupIds = [] }) => requiredEmptyZoneGroupIds))].reduce<string[][]>(
    (ways, groupId) => {
      const group = zones.filter(({ requiredEmptyZoneGroupIds }) => requiredEmptyZoneGroupIds?.includes(groupId)).map(({ id }) => id)
      return ways.flatMap((empty) => group.some((id) => empty.includes(id)) ? [empty] : group.map((id) => [...empty, id]))
    },
    [[]],
  )

const animalsIn = (zone: AnimalZone): number => sumAnimalCounts(readAnimalCountsForZoneAssignment(zone))

export const canMoveAnimalsToWater = (state: GameState, player: PlayerState): boolean => {
  if (!state.enableIrrigation) return false
  const { watered } = wateredZones(state, player, { sourceCard: 'harvest' })
  const besideWater = [...new Map(watered.map(({ zone }) => [zone.id, zone])).values()]
  if (besideWater.length === 0) return false
  const owned = sumAnimalCounts(player.resources)
  return owned > besideWater.reduce((sum, zone) => sum + animalsIn(zone), 0) || (owned > 0 && besideWater.length > 1)
}

export const couldBreedMoreAfterMovingAnimals = (state: GameState, player: PlayerState): boolean => {
  if (!state.enableIrrigation) return false
  const ctx = { sourceCard: 'harvest' }
  const { zones, watered } = wateredZones(state, player, ctx)
  if (watered.length === 0) return false
  const current = new Map(wateredLitters(state, player, animalKeysForState(state), ctx).map(({ type, births = 0 }) => [type, births]))
  const shared = new Set(watered.flatMap(({ place }) => place.oneBirthFor === undefined ? [] : [place.oneBirthFor]))
  const placesFor = (type: BreedAnimalType, threshold: number): RoomyBreedingPlace[] => {
    const toPlace = ({ place, zone }: typeof watered[number]): RoomyBreedingPlace => ({
      zoneId: zone.id, water: place.water, capacity: zoneRoomFor(zone, {}, type),
      threshold: Math.min(threshold, place.parentsNeeded ?? threshold), mostHere: place.oneBirthFor === undefined ? Infinity : 1,
    })
    const own = watered.filter(({ place }) => place.oneBirthFor === undefined && place.animalTypes?.includes(type) !== false)
    const singles = [...shared].flatMap(group => {
      const members = watered.filter(({ place }) => place.oneBirthFor === group && place.animalTypes?.includes(type) !== false)
      const takenByAnother = members.some(({ zone }) => animalsIn(zone) > (readAnimalCountsForZoneAssignment(zone)[type] ?? 0))
      const spare = members.find(({ zone }) => !own.some(entry => entry.zone.id === zone.id))
      return takenByAnother || !spare ? [] : [spare]
    })
    return [...own, ...singles].map(toPlace)
  }
  const arrangements = waysToKeepZonesEmpty(zones)
  return animalKeysForState(state).some((type) => {
    const animals = countStandingAnimals(state, player, type, ctx)
    if (animals === 0) return false
    const places = placesFor(type, getBreedThreshold(state, player, type, ctx))
    return arrangements.some((empty) =>
      mostBirths(places.filter(({ zoneId }) => !empty.includes(zoneId)), animals) > (current.get(type) ?? 0))
  })
}

export const canBreedAnimals = (
  state: GameState,
  player: PlayerState,
  opts: BreedOptions,
): boolean => !hasUnsettledNonHarvestNewborns(state, player) && breedingLitters(state, player, opts).length > 0

export const breed = (
  state: GameState,
  player: PlayerState,
  opts: BreedOptions,
  eventSink?: EventSink,
): { breedSummary: HarvestBreedSummary; birth: OpenBirth } => {
  const birth: OpenBirth = { parents: {}, newborns: {} }
  const summary: HarvestBreedSummary = { resources: {}, animalTypes: 0, animalCount: 0 }
  for (const { type, offspring, parents } of breedingLitters(state, player, opts)) {
    birth.parents[type] = parents
    birth.newborns[type] = offspring
    player.resources[type] += offspring
    summary.resources[type] = offspring
    summary.animalTypes += 1
    summary.animalCount += offspring
  }
  if (summary.animalCount > 0) {
    eventSink?.emit<'farm.animalBred'>({
      type: 'farm.animalBred',
      animals: summary.resources,
      source: opts.sourceCard === 'harvest' ? 'harvest' : 'cardEffect',
    })
  }
  return { breedSummary: summary, birth }
}

type BreedActionContext = {
  animalTypes?: BreedAnimalType[] | null
  sourceCard?: string
}

export const breedAction: ActionDefinition = {
  id: 'breed',
  nameKey: 'actions.breed.name',
  descriptionKey: 'actions.breed.description',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: () => true,
  previewEffect: ({ state, player, actionContext }) => {
    const ctx = (actionContext ?? {}) as BreedActionContext
    const litters = breedingLitters(state, player, {
      animalTypes: ctx.animalTypes ?? undefined,
      sourceCard: ctx.sourceCard ?? 'unknown',
    })
    return {
      kind: 'resourceExchange',
      resourcesGained: Object.fromEntries(litters.map(({ type, offspring }) => [type, offspring])),
    }
  },
  execute: ({ state, player, actionContext, eventSink }): ActionExecutionResult => {
    const ctx = (actionContext ?? {}) as BreedActionContext
    const sourceCard = ctx.sourceCard ?? 'unknown'
    const { breedSummary, birth } = breed(state, player, {
      animalTypes: ctx.animalTypes ?? undefined,
      sourceCard,
    }, eventSink)
    if (sourceCard === 'harvest') {
      state.harvestBreedSummary ??= {}
      state.harvestBreedSummary[player.id] = breedSummary
    }
    if (breedSummary.animalCount > 0) {
      const births = sourceCard === 'harvest' ? (state.harvestBirths ??= {}) : (state.nonHarvestBirths ??= {})
      births[player.id] = birth
    }
    const buildReorgRequest = (): ActionExecutionResult => ({
      type: 'request',
      request: buildAnimalReorgRequest(state, player),
      sourceCard,
    })
    if (breedSummary.animalCount > 0) {
      return { type: 'ok', ...(sourceCard === 'harvest' ? { extraData: { harvestBreedPlacementMinimums: true } } : {}) }
    }
    if (
      sourceCard === 'harvest'
      && state?.round === 14
      && shouldEnforceReorganizeOnLastHarvest(state, player)
    ) {
      return buildReorgRequest()
    }
    return { type: 'ok' }
  },
}

export const breedLeaf = (
  sourceCard: string,
  animalTypes?: ReadonlyArray<BreedAnimalType>,
): ActionFlow => ({
  type: 'leaf',
  actionId: 'breed',
  actionContext: {
    animalTypes: animalTypes ? [...animalTypes] : null,
    sourceCard,
  },
  sourceCard,
})
