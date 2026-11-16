import type { FieldCrop } from '../../shared/contract/field-crops'
import type { MarketplaceRequest, MarketplaceTransfer } from '../../shared/contract/marketplace'
import type { ClientInteractionState } from '../../shared/contract/protocol/game'
import { authoritativeCommandKey } from '../../shared/contract/authoritative-command'
import type {
  FarmTilePosition,
  InteractionAnimalReorgZone,
  ActionChoiceOption,
  InteractionFarmSelection,
  InteractionRequest,
  InteractionSelection,
  InteractionState,
  PaymentResourceMap,
  Resource,
  ResourceBatchExchangePayload,
} from '../../shared/contract/types'
import { parsePositionKey } from '../../shared/domain/farm'
import type { PendingChoice } from '../types/ui'
import { buildFenceCommitPayload, buildStableCommitPayload } from './farm-commit-ui'
import { isAnytimeExchangeRequest } from './anytime-exchange-ui'
import {
  buildPendingMoorSpecialActionChoiceMaps,
  type FarmCommitType,
  type PendingMoorSpecialActionChoiceMaps,
} from './game-container-helpers'

type WaitInteraction = Extract<InteractionState, { stateId: 'wait' }>
type FarmSelectionByType<T extends InteractionFarmSelection['farmType']> =
  Extract<InteractionFarmSelection, { farmType: T }>
type FarmPositionSelection = Extract<InteractionSelection, { kind: 'farm-position' }>
type OccupationHandSelection = Extract<InteractionSelection, { kind: 'occupation-hand' }>
type CardDraftRequest = Extract<InteractionRequest, { kind: 'card-draft' }>
type ResourceQuantityRequest = Extract<InteractionRequest, { kind: 'resource-quantity-select' }>
type ResourceBatchExchangeRequest = Extract<InteractionRequest, { kind: 'resource-batch-exchange-select' }>
type SelectionRequest = Extract<InteractionRequest, { kind: 'selection' }>

export type InteractionPresentationPlan =
  | { kind: 'marketplace-select'; request: MarketplaceRequest }
  | { kind: 'none' }
  | {
      kind: 'farm-fence-selection'
      farm: FarmSelectionByType<'fence'>
      pendingChoice: PendingChoice
    }
  | {
      kind: 'farm-canal-selection'
      farm: FarmSelectionByType<'canal'>
      pendingChoice: PendingChoice
    }
  | {
      kind: 'farm-room-selection'
      farm: FarmSelectionByType<'room'>
      pendingChoice: PendingChoice
    }
  | {
      kind: 'farm-stable-selection'
      farm: FarmSelectionByType<'stable'>
      pendingChoice: PendingChoice
    }
  | {
      kind: 'farm-plow-selection'
      farm: FarmSelectionByType<'plow'>
      pendingChoice: PendingChoice
    }
  | {
      kind: 'farm-sow-selection'
      farm: FarmSelectionByType<'sow'>
      pendingChoice: PendingChoice
    }
  | {
      kind: 'position-selection'
      selection: FarmPositionSelection
      pendingChoice: PendingChoice
    }
  | {
      kind: 'occupation-hand-selection'
      selection: OccupationHandSelection
      pendingChoice: PendingChoice
    }
  | {
      kind: 'animal-reorg'
      playerIndex: number
      spaceId: string
    }
  | {
      kind: 'confirm-next-player'
      nextPlayerIndex: number | null
    }
  | {
      kind: 'confirm-player-switch'
      fromPlayerIndex: number
      toPlayerIndex: number
      promptKey: WaitInteraction['promptKey']
    }
  | {
      kind: 'harvest-feed'
      playerIndex: number
      remaining: number
      foodUsed: number
      exchangeCatalog?: Extract<InteractionRequest, { kind: 'feed' }>['exchangeCatalog']
      maxTradeTimesBySourceId?: Record<string, number>
      placedAnimals?: Extract<InteractionRequest, { kind: 'feed' }>['placedAnimals']
    }
  | {
      kind: 'heating'
      playerIndex: number
      playerId: string
      required: number
      requiredWithWoodConversion: number
      separateFuel?: number
      paymentResourceProviders?: Extract<InteractionRequest, { kind: 'heating' }>['paymentResourceProviders']
      maxNewSickWorkers: number
      exchangeCatalog: Extract<InteractionRequest, { kind: 'heating' }>['exchangeCatalog']
      placedAnimals: Extract<InteractionRequest, { kind: 'heating' }>['placedAnimals']
    }
  | {
      kind: 'engine-blocked'
      promptKey: WaitInteraction['promptKey']
      promptParams: WaitInteraction['promptParams']
    }
  | ({
      kind: 'resource-quantity-select'
    } & Pick<ResourceQuantityRequest, 'availableByResource' | 'promptKey' | 'requireAtLeastOne'>)
  | ({
      kind: 'resource-batch-exchange-select'
    } & Pick<ResourceBatchExchangeRequest, 'discardAvailableByResource' | 'receiveResources' | 'maxTotal' | 'promptKey' | 'requireAtLeastOne'>)
  | {
      kind: 'card-draft'
      request: CardDraftRequest
    }
  | {
      kind: 'choice-bar'
      pendingChoice: PendingChoice
      suppressChoiceOptions: boolean
    }
  | {
      kind: 'exchange-center'
      pendingChoice: PendingChoice
    }
  | {
      kind: 'moor-special-action'
      pendingChoice: PendingChoice
      choices: PendingMoorSpecialActionChoiceMaps
      suppressChoiceOptions: true
    }

export type InteractionSubmitDraft = {
  value: string
  animalReorgZones?: readonly InteractionAnimalReorgZone[]
  reserveCookingExchanges?: readonly InteractionFeedSelection[]
  feedSelections?: readonly InteractionFeedSelection[]
  heatingPayment?: HeatingPayment
  occupationCardIds?: readonly string[]
  resourceCounts?: Partial<Record<keyof Resource, number>>
  resourceBatchExchange?: ResourceBatchExchangePayload
  marketplaceTransfers?: MarketplaceTransfer[]
  positionSelectionKeys?: readonly string[]
  fenceEdges?: readonly string[]
  palisadeEdges?: readonly string[]
  fenceSources?: Record<string, string>
  canalEdges?: readonly string[]
  roomTiles?: readonly FarmTilePosition[]
  stableTiles?: readonly FarmTilePosition[]
  specialStable?: FarmTilePosition | null
  plowTile?: FarmTilePosition | null
  sowSelections?: Record<string, FieldCrop>
}

export type InteractionFeedSelection = {
  count: number
  sourceName?: string
  sourceId: string
  exchangeIndex: number
}

export type HeatingPayment = {
  fuelUsed: number
  providerPayments: PaymentResourceMap
  selections: readonly InteractionFeedSelection[]
}

export type InteractionSubmitCommand =
  | { kind: 'none' }
  | { kind: 'rejected' }
  | { kind: 'undoStep' }
  | { kind: 'confirmNextPlayer' }
  | { kind: 'confirmPlayerSwitch' }
  | {
      kind: 'confirmFeed'
      playerIndex: number
      selections: InteractionFeedSelection[]
    }
  | {
      kind: 'resolveChoice'
      playerIndex: number
      value: string
      payload?: Record<string, unknown>
    }
  | {
      kind: 'localFarmError'
      farmType: FarmCommitType
      error: string | { code: string; edges: string[]; newEdges: string[] }
    }
  | {
      kind: 'commitSelection'
      playerIndex: number
      payload: Record<string, unknown>
    }

const interactionSubmitCommandKey = (
  interaction: Extract<ClientInteractionState, { stateId: 'wait' }>,
  command: InteractionSubmitCommand,
): string | null => {
  if (command.kind === 'resolveChoice') {
    return authoritativeCommandKey('choice', command.playerIndex, {
      value: command.value,
      payload: command.payload,
    })
  }
  if (command.kind === 'commitSelection') {
    return authoritativeCommandKey('commitSelection', command.playerIndex, command.payload)
  }
  if (command.kind === 'confirmFeed') {
    return authoritativeCommandKey('choice', command.playerIndex, {
      value: 'confirm',
      payload: { selections: command.selections },
    })
  }
  if (command.kind === 'confirmNextPlayer' || command.kind === 'confirmPlayerSwitch') {
    return authoritativeCommandKey('choice', interaction.playerIndex, { value: 'confirm' })
  }
  if (command.kind === 'undoStep') return authoritativeCommandKey('undoStep', null, {})
  return null
}

export const isInteractionSubmitCommandRejected = (
  interaction: ClientInteractionState,
  command: InteractionSubmitCommand,
): boolean => {
  if (interaction.stateId !== 'wait' || !interaction.rejectedCommandKeys?.length) return false
  const key = interactionSubmitCommandKey(interaction, command)
  return key !== null && interaction.rejectedCommandKeys.includes(key)
}

export const interactionChoiceOptions = (interaction: WaitInteraction): ActionChoiceOption[] => {
  const options = interaction.request.kind === 'choice' || interaction.request.kind === 'select-trigger'
    ? interaction.request.options
    : interaction.request.kind === 'farm-select' || interaction.request.kind === 'selection'
      ? interaction.request.options ?? []
      : []
  return options.map((option) =>
    isInteractionSubmitCommandRejected(interaction, {
      kind: 'resolveChoice',
      playerIndex: interaction.playerIndex,
      value: option.value,
    })
      ? { ...option, disabled: true }
      : option)
}

const selectionFromRequest = (request: SelectionRequest): InteractionSelection => request.selection

const pendingChoiceFromInteraction = (interaction: WaitInteraction): PendingChoice => {
  return {
    promptKey: interaction.promptKey,
    promptParams: interaction.promptParams,
    options: interactionChoiceOptions(interaction),
    multiSelect: interaction.request.kind === 'choice' ? interaction.request.multiSelect : undefined,
    defaultValue: interaction.request.kind === 'choice' ? interaction.request.defaultValue : undefined,
    confirmLabelKey: interaction.request.kind === 'choice' ? interaction.request.confirmLabelKey : undefined,
    playerIndex: interaction.playerIndex,
    spaceId: interaction.spaceId ?? '',
    sourceCard: interaction.sourceCard,
  }
}

const isChoiceSurfaceInteraction = (
  interaction: ClientInteractionState,
): interaction is WaitInteraction => (
  isDomainWaitInteraction(interaction) &&
  (interaction.request.kind === 'choice' || interaction.request.kind === 'select-trigger')
)

export const isDomainWaitInteraction = (
  interaction: ClientInteractionState,
): interaction is WaitInteraction => (
  interaction.stateId === 'wait' &&
  interaction.request.kind !== 'private-prompt'
)

export const buildInteractionPresentationPlan = (
  interaction: ClientInteractionState,
): InteractionPresentationPlan => {
  if (!isDomainWaitInteraction(interaction)) return { kind: 'none' }

  const pendingChoice = pendingChoiceFromInteraction(interaction)
  if (interaction.request.kind === 'farm-select') {
    const farm = interaction.request.farm
    if (farm.farmType === 'fence') return { kind: 'farm-fence-selection', farm, pendingChoice }
    if (farm.farmType === 'canal') return { kind: 'farm-canal-selection', farm, pendingChoice }
    if (farm.farmType === 'room') return { kind: 'farm-room-selection', farm, pendingChoice }
    if (farm.farmType === 'stable') return { kind: 'farm-stable-selection', farm, pendingChoice }
    if (farm.farmType === 'plow') return { kind: 'farm-plow-selection', farm, pendingChoice }
    return { kind: 'farm-sow-selection', farm, pendingChoice }
  }
  if (interaction.request.kind === 'selection') {
    const selection = selectionFromRequest(interaction.request)
    if (selection.kind === 'farm-position') {
      return { kind: 'position-selection', selection, pendingChoice }
    }
    return { kind: 'occupation-hand-selection', selection, pendingChoice }
  }
  if (interaction.request.kind === 'animal-reorg') {
    return {
      kind: 'animal-reorg',
      playerIndex: interaction.playerIndex,
      spaceId: interaction.spaceId ?? '',
    }
  }
  if (interaction.request.kind === 'confirm-next-player') {
    return {
      kind: 'confirm-next-player',
      nextPlayerIndex: interaction.request.nextPlayerIndex ?? null,
    }
  }
  if (interaction.request.kind === 'confirm-player-switch') {
    return {
      kind: 'confirm-player-switch',
      fromPlayerIndex: interaction.request.fromPlayerIndex,
      toPlayerIndex: interaction.request.toPlayerIndex,
      promptKey: interaction.promptKey,
    }
  }
  if (interaction.request.kind === 'feed') {
    return {
      kind: 'harvest-feed',
      playerIndex: interaction.playerIndex,
      remaining: interaction.request.remaining,
      foodUsed: interaction.request.foodUsed,
      exchangeCatalog: interaction.request.exchangeCatalog,
      maxTradeTimesBySourceId: interaction.request.maxTradeTimesBySourceId,
      placedAnimals: interaction.request.placedAnimals,
    }
  }
  if (interaction.request.kind === 'heating') {
    return {
      kind: 'heating',
      playerIndex: interaction.playerIndex,
      playerId: interaction.request.playerId,
      required: interaction.request.required,
      requiredWithWoodConversion: interaction.request.requiredWithWoodConversion,
      separateFuel: interaction.request.separateFuel,
      paymentResourceProviders: interaction.request.paymentResourceProviders,
      maxNewSickWorkers: interaction.request.maxNewSickWorkers,
      exchangeCatalog: interaction.request.exchangeCatalog,
      placedAnimals: interaction.request.placedAnimals,
    }
  }
  if (interaction.request.kind === 'engine-blocked') {
    return {
      kind: 'engine-blocked',
      promptKey: interaction.promptKey,
      promptParams: interaction.promptParams,
    }
  }
  if (interaction.request.kind === 'marketplace-select') return { kind: 'marketplace-select', request: interaction.request }
  if (interaction.request.kind === 'resource-quantity-select') {
    return {
      kind: 'resource-quantity-select',
      availableByResource: interaction.request.availableByResource,
      promptKey: interaction.request.promptKey,
      requireAtLeastOne: interaction.request.requireAtLeastOne,
    }
  }
  if (interaction.request.kind === 'resource-batch-exchange-select') {
    return {
      kind: 'resource-batch-exchange-select',
      discardAvailableByResource: interaction.request.discardAvailableByResource,
      receiveResources: interaction.request.receiveResources,
      maxTotal: interaction.request.maxTotal,
      promptKey: interaction.request.promptKey,
      requireAtLeastOne: interaction.request.requireAtLeastOne,
    }
  }
  if (interaction.request.kind === 'card-draft') {
    return { kind: 'card-draft', request: interaction.request }
  }
  if (!isChoiceSurfaceInteraction(interaction)) return { kind: 'none' }

  const moorChoices = buildPendingMoorSpecialActionChoiceMaps(pendingChoice.options)
  if (moorChoices.isActive && !pendingChoice.options.some(option => option.target)) {
    return {
      kind: 'moor-special-action',
      pendingChoice,
      choices: moorChoices,
      suppressChoiceOptions: true,
    }
  }
  if (isAnytimeExchangeRequest(interaction.request)) {
    return { kind: 'exchange-center', pendingChoice }
  }
  return {
    kind: 'choice-bar',
    pendingChoice,
    suppressChoiceOptions: false,
  }
}

const positionsFromKeys = (keys: readonly string[] | undefined): FarmTilePosition[] =>
  (keys ?? [])
    .map((key) => parsePositionKey(key))
    .filter((tile): tile is FarmTilePosition => !!tile)

const cropsFromSowSelections = (
  selections: InteractionSubmitDraft['sowSelections'],
): Array<{ row: number; col: number; crop: FieldCrop }> =>
  Object.entries(selections ?? {})
    .map(([key, crop]) => {
      const tile = parsePositionKey(key)
      return tile ? { row: tile.row, col: tile.col, crop } : null
    })
    .filter((entry): entry is { row: number; col: number; crop: FieldCrop } => !!entry)

export const areRequiredEmptyAnimalZoneGroupsSatisfied = (
  requestZones: readonly InteractionAnimalReorgZone[],
  assignedZones: readonly InteractionAnimalReorgZone[],
): boolean => {
  const assignmentsById = new Map(assignedZones.map((zone) => [zone.id, zone]))
  const groupIds = new Set(requestZones.flatMap((zone) => zone.requiredEmptyZoneGroupIds ?? []))
  const animalCount = (zone: InteractionAnimalReorgZone | undefined) => {
    if (!zone) return 0
    const countFromMap = Object.values(zone.animalCounts ?? {})
      .reduce((sum, count) => sum + (count ?? 0), 0)
    return Math.max(countFromMap, zone.animalCount)
  }
  return [...groupIds].every((groupId) => requestZones.some((zone) =>
    zone.requiredEmptyZoneGroupIds?.includes(groupId)
    && animalCount(assignmentsById.get(zone.id)) === 0,
  ))
}

const buildInteractionSubmitCommandUnchecked = (
  interaction: ClientInteractionState,
  draft: InteractionSubmitDraft,
): InteractionSubmitCommand => {
  if (interaction.stateId !== 'wait') return { kind: 'none' }
  if (interaction.request.kind === 'confirm-next-player') {
    return { kind: 'confirmNextPlayer' }
  }
  if (interaction.request.kind === 'confirm-player-switch') {
    return { kind: 'confirmPlayerSwitch' }
  }
  if (interaction.request.kind === 'animal-reorg') {
    const zones = [...(draft.animalReorgZones ?? interaction.request.zones)]
    if (
      (draft.value === 'confirm' || draft.value === 'cook-reserve')
      && !areRequiredEmptyAnimalZoneGroupsSatisfied(interaction.request.zones, zones)
    ) {
      return { kind: 'rejected' }
    }
    if (draft.value === 'cook-reserve') {
      if (!interaction.request.reserveCooking || !interaction.requestKey || !draft.reserveCookingExchanges?.length) {
        return { kind: 'rejected' }
      }
      return {
        kind: 'resolveChoice',
        playerIndex: interaction.playerIndex,
        value: draft.value,
        payload: { zones, exchanges: draft.reserveCookingExchanges, requestKey: interaction.requestKey },
      }
    }
    return {
      kind: 'resolveChoice',
      playerIndex: interaction.playerIndex,
      value: draft.value,
      ...(draft.value === 'confirm' ? { payload: { zones } } : {}),
    }
  }
  if (interaction.request.kind === 'feed') {
    if (draft.value === 'confirm') {
      return {
        kind: 'confirmFeed',
        playerIndex: interaction.playerIndex,
        selections: [...(draft.feedSelections ?? [])],
      }
    }
    return {
      kind: 'resolveChoice',
      playerIndex: interaction.playerIndex,
      value: draft.value,
    }
  }
  if (interaction.request.kind === 'heating') {
    return {
      kind: 'resolveChoice',
      playerIndex: interaction.playerIndex,
      value: draft.value,
      ...(draft.heatingPayment ? { payload: draft.heatingPayment } : {}),
    }
  }
  if (interaction.request.kind === 'selection') {
    if (interaction.request.selection.kind === 'occupation-hand') {
      return {
        kind: 'commitSelection',
        playerIndex: interaction.playerIndex,
        payload: { cardIds: [...(draft.occupationCardIds ?? [])] },
      }
    }
    if (draft.value === 'cancel') {
      return {
        kind: 'commitSelection',
        playerIndex: interaction.playerIndex,
        payload: { cancel: true },
      }
    }
    return {
      kind: 'commitSelection',
      playerIndex: interaction.playerIndex,
      payload: { positions: positionsFromKeys(draft.positionSelectionKeys) },
    }
  }
  if (interaction.request.kind === 'marketplace-select') {
    if (draft.value === 'cancel') return { kind: 'undoStep' }
    return { kind: 'commitSelection', playerIndex: interaction.playerIndex, payload: { marketplaceTransfers: draft.marketplaceTransfers } }
  }
  if (interaction.request.kind === 'resource-quantity-select') {
    if (draft.value === 'cancel') return { kind: 'undoStep' }
    return {
      kind: 'commitSelection',
      playerIndex: interaction.playerIndex,
      payload: { resourceCounts: draft.resourceCounts ?? {} },
    }
  }
  if (interaction.request.kind === 'resource-batch-exchange-select') {
    if (draft.value === 'cancel') return { kind: 'undoStep' }
    return {
      kind: 'commitSelection',
      playerIndex: interaction.playerIndex,
      payload: { resourceBatchExchange: draft.resourceBatchExchange },
    }
  }
  if (interaction.request.kind === 'farm-select') {
    if (draft.value === 'cancel') {
      return {
        kind: 'commitSelection',
        playerIndex: interaction.playerIndex,
        payload: { cancel: true },
      }
    }
    const farm = interaction.request.farm
    if (farm.farmType === 'fence') {
      const fenceEdges = [...(draft.fenceEdges ?? [])]
      const fenceSources = draft.fenceSources ?? {}
      if (
        farm.fenceSource?.kind === 'borrowed' &&
        fenceEdges.some((edgeId) => !fenceSources[edgeId])
      ) {
        return {
          kind: 'localFarmError',
          farmType: 'fence',
          error: {
            code: 'BORROWED_FENCE_SOURCE_REQUIRED',
            edges: fenceEdges,
            newEdges: fenceEdges,
          },
        }
      }
      return {
        kind: 'commitSelection',
        playerIndex: interaction.playerIndex,
        payload: buildFenceCommitPayload(
          fenceEdges,
          [...(draft.palisadeEdges ?? [])],
          farm.fenceSource,
          fenceSources,
        ),
      }
    }
    if (farm.farmType === 'canal') {
      return {
        kind: 'commitSelection',
        playerIndex: interaction.playerIndex,
        payload: { edges: [...(draft.canalEdges ?? [])] },
      }
    }
    if (farm.farmType === 'room') {
      return {
        kind: 'commitSelection',
        playerIndex: interaction.playerIndex,
        payload: { rooms: [...(draft.roomTiles ?? [])] },
      }
    }
    if (farm.farmType === 'stable') {
      const payload = buildStableCommitPayload([...(draft.stableTiles ?? [])], draft.specialStable ?? null)
      if (!payload) return { kind: 'localFarmError', farmType: 'stable', error: 'NO_SELECTION' }
      return {
        kind: 'commitSelection',
        playerIndex: interaction.playerIndex,
        payload,
      }
    }
    if (farm.farmType === 'plow') {
      if (!draft.plowTile) return { kind: 'localFarmError', farmType: 'plow', error: 'NO_SELECTION' }
      return {
        kind: 'commitSelection',
        playerIndex: interaction.playerIndex,
        payload: { tile: draft.plowTile },
      }
    }
    if (farm.farmType === 'sow') {
      const crops = cropsFromSowSelections(draft.sowSelections)
      if (crops.length === 0 && (farm.minSelections ?? 1) > 0) {
        return { kind: 'localFarmError', farmType: 'sow', error: 'NO_SELECTION' }
      }
      return {
        kind: 'commitSelection',
        playerIndex: interaction.playerIndex,
        payload: { crops },
      }
    }
  }
  if (interaction.request.kind === 'choice' || interaction.request.kind === 'select-trigger') {
    return {
      kind: 'resolveChoice',
      playerIndex: interaction.playerIndex,
      value: draft.value,
    }
  }
  return { kind: 'none' }
}

export const buildInteractionSubmitCommand = (
  interaction: ClientInteractionState,
  draft: InteractionSubmitDraft,
): InteractionSubmitCommand => {
  const command = buildInteractionSubmitCommandUnchecked(interaction, draft)
  return isInteractionSubmitCommandRejected(interaction, command)
    ? { kind: 'rejected' }
    : command
}
