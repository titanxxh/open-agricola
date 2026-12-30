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
  getBreedOffspringCount,
  getBreedThreshold,
  shouldEnforceReorganizeOnLastHarvest,
} from '../../cards/card-effects'
import type { BreedAnimalType, BreedThresholdContext } from '../../cards/card-effects'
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

type Litter = { type: BreedAnimalType; offspring: number; parents: number }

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

const birthsInPasture = (animals: number, water: number, threshold: number): number =>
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

const wateredLitter = (
  state: GameState,
  player: PlayerState,
  type: BreedAnimalType,
  ctx: BreedThresholdContext,
): Litter => {
  const threshold = getBreedThreshold(state, player, type, ctx)
  const breedableCount = countStandingAnimals(state, player, type, ctx)
  let unpaired = breedableCount
  let births = 0
  let parents = 0
  for (const pasture of player.pastures) {
    const animals = Math.min(unpaired, getPastureAnimalCounts(pasture)[type] ?? 0)
    const born = birthsInPasture(animals, countPastureWater(player, pasture.tiles ?? []), threshold)
    if (born === 0) continue
    const paired = born === 1 ? threshold : born * Math.max(PAIR, threshold)
    births += born
    parents += paired
    unpaired -= paired
  }
  return {
    type,
    offspring: births === 0 ? 0 : births * getBreedOffspringCount(state, player, type, { ...ctx, breedableCount }),
    parents,
  }
}

const breedingLitters = (state: GameState, player: PlayerState, opts: BreedOptions): Litter[] => {
  const litterOf = state.enableIrrigation ? wateredLitter : ordinaryLitter
  return (opts.animalTypes ?? animalKeysForState(state))
    .map((type) => litterOf(state, player, type, { sourceCard: opts.sourceCard }))
    .filter(({ offspring }) => offspring > 0)
}

const mostBirths = (
  pastures: readonly { water: number; capacity: number }[],
  animals: number,
  threshold: number,
): number => {
  let best = Array.from({ length: animals + 1 }, () => 0)
  for (const { water, capacity } of pastures) {
    best = best.map((_, total) => {
      let most = 0
      for (let inside = 0; inside <= Math.min(total, capacity); inside += 1) {
        most = Math.max(most, best[total - inside]! + birthsInPasture(inside, water, threshold))
      }
      return most
    })
  }
  return best[animals]!
}

const wateredPastures = (state: GameState, player: PlayerState) => {
  const zones = computeAnimalZones(player, state)
  const watered = zones.flatMap((zone) => {
    const pasture = zone.pastureIndex === undefined ? undefined : player.pastures[zone.pastureIndex]
    const water = countPastureWater(player, pasture?.tiles ?? [])
    return pasture && water > 0 ? [{ zone, pasture, water }] : []
  })
  return { zones, watered }
}

const waysToKeepZonesEmpty = (zones: readonly AnimalZone[]): string[][] =>
  [...new Set(zones.flatMap(({ requiredEmptyZoneGroupIds = [] }) => requiredEmptyZoneGroupIds))].reduce<string[][]>(
    (ways, groupId) => {
      const group = zones.filter(({ requiredEmptyZoneGroupIds }) => requiredEmptyZoneGroupIds?.includes(groupId)).map(({ id }) => id)
      return ways.flatMap((empty) => group.some((id) => empty.includes(id)) ? [empty] : group.map((id) => [...empty, id]))
    },
    [[]],
  )

export const canMoveAnimalsToWater = (state: GameState, player: PlayerState): boolean => {
  if (!state.enableIrrigation) return false
  const { watered } = wateredPastures(state, player)
  if (watered.length === 0) return false
  const owned = sumAnimalCounts(player.resources)
  const besideWater = watered.reduce((sum, { pasture }) => sum + sumAnimalCounts(getPastureAnimalCounts(pasture)), 0)
  return owned > besideWater || (owned > 0 && watered.length > 1)
}

export const couldBreedMoreAfterMovingAnimals = (state: GameState, player: PlayerState): boolean => {
  if (!state.enableIrrigation) return false
  const ctx = { sourceCard: 'harvest' }
  const types = animalKeysForState(state).flatMap((type) => {
    const animals = countStandingAnimals(state, player, type, ctx)
    const threshold = getBreedThreshold(state, player, type, ctx)
    return animals >= threshold ? [{ type, animals, threshold }] : []
  })
  if (types.length === 0) return false
  const { zones, watered } = wateredPastures(state, player)
  const arrangements = waysToKeepZonesEmpty(zones).map((empty) => watered.filter(({ zone }) => !empty.includes(zone.id)))
  return types.some(({ type, animals, threshold }) => {
    const current = watered.reduce((births, { pasture, water }) =>
      births + birthsInPasture(getPastureAnimalCounts(pasture)[type] ?? 0, water, threshold), 0)
    return arrangements.some((pastures) =>
      mostBirths(pastures.map(({ zone, water }) => ({ water, capacity: zoneRoomFor(zone, {}, type) })), animals, threshold) > current)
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
