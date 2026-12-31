import type { ActionHookRegistry } from '../actions/hooks'
import { buildPaymentSources } from '../actions/effects/pay'
import { PaymentSolver } from '../actions/payment'
import type { CardProvidedPaymentResourceProvider, GameState, PaymentResourceMap, PlayerState, Worker } from '../contract/types'
import type { CardDefinition } from '../contract/cards'
import type { HarvestHeatedEvent } from '../contract/events'
import { isCardProvidedPaymentResourceKey } from '../contract/resource-keys'
import { getPlayedCardDefinitions } from '../cards/helpers/card-type'
import { getCardEffect } from '../cards/card-effects'
import { collectFarmChoiceCostAdjustments } from '../cards/card-listeners'
import { availableWorkers, workersAtHome, smallestAvailableWorker } from '../domain/player'
import { findActionSpaceById } from '../domain/space'
import { isThroughTheSeasonsSeason } from '../seasons/rules'
import { projectHeatingPayment } from '../domain/heating-payment'
import { getMoorWorkerPlacementPolicy } from './worker-placement'

export type HeatingPaymentPayload = {
  fuelUsed?: number
  providerPayments?: PaymentResourceMap
}

export type HeatingPaymentResult =
  Pick<HarvestHeatedEvent, 'required' | 'fuelUsed' | 'paymentSources' | 'woodToFuel' | 'sickWorkerIds'>

type HeatingRequirementContext = {
  woodToFuel?: number
  discountTiming?: 'settled' | 'upcoming-harvest'
}

const workerNumber = (worker: Worker): number => Number(worker.id)

const wholeNonNegative = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.floor(value))
    : 0

const wholeNumber = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.floor(value)
    : 0

const sickSet = (player: PlayerState): Set<string> =>
  new Set(player.sickWorkerIds ?? [])

const cardStateHeatingRoomDiscount = (player: PlayerState, cardId: string): number =>
  wholeNumber(player.cardStates?.[cardId]?.extraData?.heatingRoomDiscount)

const hasHeatingMetadata = (player: PlayerState, card: CardDefinition, context: HeatingRequirementContext): boolean =>
  card.heatingRoomDiscount !== undefined ||
  card.heatingFuelCap !== undefined ||
  card.heatingWoodToFuelDiscount !== undefined ||
  cardStateHeatingRoomDiscount(player, card.id) !== 0 ||
  (context.discountTiming === 'upcoming-harvest' && getCardEffect(card.id)?.computeHarvestHeatingRoomDiscount !== undefined)

const playedHeatingCards = (player: PlayerState, context: HeatingRequirementContext): CardDefinition[] =>
  getPlayedCardDefinitions(player).filter((card) => hasHeatingMetadata(player, card, context))

const harvestHeatingRoomDiscount = (
  state: GameState,
  player: PlayerState,
  cardId: string,
  context: HeatingRequirementContext,
): number => {
  if (context.discountTiming !== 'upcoming-harvest') return cardStateHeatingRoomDiscount(player, cardId)
  const query = getCardEffect(cardId)?.computeHarvestHeatingRoomDiscount
  const capturedRound = player.cardStates?.[cardId]?.extraData?.heatingRoomDiscountRound
  const legacySettlement = capturedRound === undefined &&
    (state.roundPhase === 'feeding' || state.roundPhase === 'breeding')
  if (!query || capturedRound === state.round || legacySettlement) {
    return cardStateHeatingRoomDiscount(player, cardId)
  }
  return wholeNumber(query(state, player))
}

const computeHeatingFuel = (
  state: GameState,
  player: PlayerState,
  context: HeatingRequirementContext = {},
): { houseFuel: number; separateFuel: number } => {
  if (state.enableFarmersOfTheMoor !== true) return { houseFuel: 0, separateFuel: 0 }
  const rooms = player.roomTiles?.length ?? player.rooms ?? 0
  let roomDiscount = player.houseType === 'stone' ? 2 : player.houseType === 'clay' ? 1 : 0
  let houseFuelCap = Infinity
  let separateFuel = 0
  const convertingWood = wholeNonNegative(context.woodToFuel) > 0
  for (const card of playedHeatingCards(player, context)) {
    for (const discount of [
      wholeNumber(card.heatingRoomDiscount),
      harvestHeatingRoomDiscount(state, player, card.id, context),
    ]) {
      roomDiscount += Math.max(0, discount)
      separateFuel += Math.max(0, -discount)
    }
    if (convertingWood) roomDiscount += wholeNonNegative(card.heatingWoodToFuelDiscount)
    if (card.heatingFuelCap !== undefined && Number.isFinite(card.heatingFuelCap)) {
      houseFuelCap = Math.min(houseFuelCap, wholeNonNegative(card.heatingFuelCap))
    }
  }
  return { houseFuel: Math.min(Math.max(0, rooms - roomDiscount), houseFuelCap), separateFuel }
}

export const computeHeatingRequirementBeforeSeason = (
  state: GameState,
  player: PlayerState,
  context: HeatingRequirementContext = {},
): number => {
  const { houseFuel, separateFuel } = computeHeatingFuel(state, player, context)
  return houseFuel + separateFuel
}

export const computeHeatingRequirement = (
  state: GameState,
  player: PlayerState,
  context: HeatingRequirementContext = {},
): number => isThroughTheSeasonsSeason(state, 'summer')
  ? 0 : computeHeatingRequirementBeforeSeason(state, player, context)

const collectFuelProviders = (
  state: GameState,
  player: PlayerState,
  actionHooks: ActionHookRegistry,
): CardProvidedPaymentResourceProvider[] =>
  collectFarmChoiceCostAdjustments(actionHooks, state, player, 'heating', {}).paymentResourceProviders
    .filter(({ available, covers }) => available > 0 &&
      covers.some(({ resource, costAmount, paymentAmount }) => resource === 'fuel' && costAmount === 1 && paymentAmount === 1))

export const quoteHeating = (state: GameState, player: PlayerState, actionHooks: ActionHookRegistry) => {
  const { houseFuel, separateFuel } = computeHeatingFuel(state, player)
  return {
    required: computeHeatingRequirement(state, player),
    requiredWithWoodConversion: computeHeatingRequirement(state, player, { woodToFuel: 1 }),
    separateFuel,
    paymentResourceProviders: houseFuel > 0 ? collectFuelProviders(state, player, actionHooks) : [],
  }
}

export const canPayHeating = (
  state: GameState,
  { fuelUsed, providerPayments }: Required<HeatingPaymentPayload>,
  paymentResourceProviders: CardProvidedPaymentResourceProvider[] | undefined,
): boolean =>
  [fuelUsed, ...Object.values(providerPayments)].every((amount = -1) => Number.isSafeInteger(amount) && amount >= 0) &&
  Object.keys(providerPayments).every(isCardProvidedPaymentResourceKey) &&
  PaymentSolver.canConsumePaymentResourceProviders(state, { resourcesPaid: providerPayments, tradesUsed: [] }, paymentResourceProviders)

export const healthyWorkersAtHome = (
  state: GameState,
  player: PlayerState,
): Worker[] => {
  const sick = sickSet(player)
  return availableWorkers(state, player).filter((worker) => !sick.has(worker.id))
}

export const sickWorkersAtHome = (
  state: GameState,
  player: PlayerState,
): Worker[] => {
  const sick = sickSet(player)
  return availableWorkers(state, player).filter((worker) => sick.has(worker.id))
}

export const hasHealthyWorkerAtHome = (
  state: GameState,
  player: PlayerState,
): boolean => healthyWorkersAtHome(state, player).length > 0

export const selectWorkerForMoorAction = (
  state: GameState,
  player: PlayerState,
  spaceId: string,
): Worker | null => {
  if (state.enableFarmersOfTheMoor !== true) return smallestAvailableWorker(state, player)
  if (getMoorWorkerPlacementPolicy(spaceId) === 'sick-preferred') {
    const sick = sickWorkersAtHome(state, player).sort((a, b) => workerNumber(b) - workerNumber(a))
    if (sick.length > 0) return sick[0]!
    const healthy = healthyWorkersAtHome(state, player).sort((a, b) => workerNumber(a) - workerNumber(b))
    return healthy[0] ?? null
  }
  const healthy = healthyWorkersAtHome(state, player).sort((a, b) => workerNumber(a) - workerNumber(b))
  return healthy[0] ?? null
}

export const canMoorWorkerEnterSpace = (
  state: GameState,
  player: PlayerState,
  spaceId: string,
): boolean => selectWorkerForMoorAction(state, player, spaceId) !== null

export const applyHeatingPayment = (
  state: GameState,
  player: PlayerState,
  payload: HeatingPaymentPayload,
  convertedWood: number,
  actionHooks: ActionHookRegistry,
): HeatingPaymentResult => {
  const quote = quoteHeating(state, player, actionHooks)
  const { paymentResourceProviders } = quote
  const { required, fuelUsed, cardPayments, cardFuelUsed, woodToFuel, missing } = projectHeatingPayment({
    ...quote,
    convertedWood, availableFuel: player.resources.fuel ?? 0,
    fuelUsed: wholeNonNegative(payload.fuelUsed),
    providerPayments: Object.fromEntries(paymentResourceProviders.map(({ key }) => [key, wholeNonNegative(payload.providerPayments?.[key])])),
  })
  const resourcesPaid: PaymentResourceMap = { fuel: fuelUsed, ...Object.fromEntries(cardPayments.map(({ key, paid }) => [key, paid])) }
  PaymentSolver.executePaymentSolution(player, { resourcesPaid, tradesUsed: [] }, { state, paymentResourceProviders })

  const sick = sickSet(player)
  const newlySick = workersAtHome(state, player)
    .filter((worker) => !sick.has(worker.id))
    .sort((a, b) => workerNumber(b) - workerNumber(a))
    .slice(0, missing)
    .map((worker) => worker.id)

  if (newlySick.length > 0) {
    player.sickWorkerIds = [...(player.sickWorkerIds ?? []), ...newlySick]
  }

  return {
    required,
    fuelUsed: fuelUsed + cardFuelUsed,
    ...(cardFuelUsed > 0 ? { paymentSources: buildPaymentSources(player, resourcesPaid, paymentResourceProviders) } : {}),
    woodToFuel,
    sickWorkerIds: newlySick,
  }
}

export const recoverInfirmaryWorkers = (state: GameState): void => {
  const infirmary = findActionSpaceById(state, 'moor-infirmary')
  if (!infirmary) return
  for (const player of state.players) {
    const recovering = new Set(
      infirmary.takenBy
        .filter((worker) => worker.playerId === player.id)
        .map((worker) => worker.workerId),
    )
    if (recovering.size === 0) continue
    player.sickWorkerIds = (player.sickWorkerIds ?? []).filter((id) => !recovering.has(id))
  }
}
