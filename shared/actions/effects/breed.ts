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
import { animalKeysForState } from '../../contract/animals'
import {
  computeAnimalZones,
  readAnimalCountsForZoneAssignment,
} from '../../domain/animal-zones'
import {
  getBreedableAnimals,
  getBreedOffspringCount,
  getBreedThreshold,
  shouldEnforceReorganizeOnLastHarvest,
} from '../../cards/card-effects'
import type { BreedAnimalType, BreedThresholdContext } from '../../cards/card-effects'
import { hasUnsettledNonHarvestNewborns } from '../../domain/open-births'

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

const breedingLitters = (state: GameState, player: PlayerState, opts: BreedOptions): Litter[] => {
  const litters: Litter[] = []
  for (const type of opts.animalTypes ?? animalKeysForState(state)) {
    const ctx = { sourceCard: opts.sourceCard }
    const { count: breedableCount, virtual, borrowed } = breedingAnimalCount(state, player, type, ctx)
    const threshold = getBreedThreshold(state, player, type, ctx)
    if (breedableCount < threshold) continue
    const offspring = getBreedOffspringCount(state, player, type, { ...ctx, breedableCount })
    if (offspring <= 0) continue
    litters.push({
      type,
      offspring,
      parents: Math.max(0, threshold - virtual - borrowed),
    })
  }
  return litters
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
