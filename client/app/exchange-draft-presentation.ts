import { useCallback, useMemo, useState } from 'react'
import type { ActionSpace, CardProvidedPaymentResourceProvider, PaymentResourceMap, PlayerState, Resource } from '../../shared/contract/types'
import { emptyResources } from '../../shared/contract/state-constants'
import type { Locale } from '../../shared/i18n'
import type { CardMeta } from '../services/card-meta'
import {
  buildAnytimeExchangeBulkChoice,
  buildAnytimeExchangeOptions,
  type AnytimeExchangeOption,
} from './anytime-exchange-ui'
import {
  bakeCountLimit,
  bakePaidTotals,
  buildBakeBulkChoice,
  buildBakeExchangeInfo,
  hasSelectedBakeGrain,
} from './bake-exchange-ui'
import {
  buildHarvestFeedOptions,
  type HarvestFeedOption,
} from './hooks/use-harvest-flow'
import {
  canApplyHarvestFeedCounts,
  computeHarvestFeedCounterMax,
} from './hooks/use-harvest-feed-counter'
import type { InteractionFeedSelection, InteractionPresentationPlan } from './interaction-presentation'
import { projectHeatingPayment } from '../../shared/domain/heating-payment'
import { BASIC_CONVERSION_SOURCE_ID, WOOD_TO_FUEL_EXCHANGE_INDEX } from '../../shared/cards/basic-conversion'
import { translateCardText } from '../components/common/cardText'
import type { PendingChoice } from '../types/ui'

type ExchangeDraftState = {
  players: PlayerState[]
  actionSpaces?: readonly Pick<ActionSpace, 'id' | 'nameKey'>[]
} | null | undefined

type ExchangeDraftInput = {
  state: ExchangeDraftState
  pendingChoice: PendingChoice | null
  interactionPresentationPlan: InteractionPresentationPlan
  locale: Locale
  cardLabel: (id: string) => string
  getCardMeta: (id: string) => Pick<CardMeta, 'exchanges'> | undefined
}

const activeCountsFor = (
  ids: readonly string[],
  counts: Record<string, number>,
): Record<string, number> => {
  const active: Record<string, number> = {}
  ids.forEach((id) => {
    active[id] = counts[id] ?? 0
  })
  return active
}

export const hasAnyResource = (resources: Resource): boolean =>
  Object.values(resources).some((value) => value > 0)

export const projectResourcesAfterExchanges = (
  current: Partial<Resource> | undefined,
  selections: readonly { count: number; from: Partial<Resource>; to: Partial<Resource> }[],
): Resource => {
  const resources: Resource = { ...emptyResources, ...current }
  selections.forEach((entry) => {
    Object.entries(entry.from ?? {}).forEach(([k, v]) => {
      const key = k as keyof Resource
      resources[key] = (resources[key] ?? 0) - entry.count * ((v as number) ?? 0)
    })
    Object.entries(entry.to ?? {}).forEach(([k, v]) => {
      const key = k as keyof Resource
      resources[key] = (resources[key] ?? 0) + entry.count * ((v as number) ?? 0)
    })
  })
  return resources
}

const buildHarvestFeedSummary = ({
  selections,
  foodUsed,
  convertedFood,
  begging,
}: {
  selections: readonly { count: number; from: Partial<Resource> }[]
  foodUsed: number
  convertedFood: number
  begging: number
}): Resource => {
  const resources = { ...emptyResources }
  resources.food = foodUsed + convertedFood
  selections.forEach((entry) => {
    Object.entries(entry.from ?? {}).forEach(([k, v]) => {
      const key = k as keyof Resource
      resources[key] = (resources[key] ?? 0) + entry.count * ((v as number) ?? 0)
    })
  })
  resources.begging = begging
  return resources
}

export const useExchangeDraftPresentation = ({
  state,
  pendingChoice,
  interactionPresentationPlan,
  locale,
  cardLabel,
  getCardMeta,
}: ExchangeDraftInput) => {
  const [bakeExchangeCounts, setBakeExchangeCounts] = useState<Record<string, number>>({})
  const [harvestExchangeCounts, setHarvestExchangeCounts] = useState<Record<string, number>>({})
  const [harvestExchangeSelectionOrder, setHarvestExchangeSelectionOrder] = useState<string[]>([])
  const [heatingChoice, setHeatingChoice] = useState<{ fuelUsed?: number; providerPayments?: PaymentResourceMap }>({})
  const [anytimeExchangeCounts, setAnytimeExchangeCounts] = useState<Record<string, number>>({})

  const isBakeExchange = pendingChoice?.promptKey === 'ui.interactionBakeBreadChoice'
  const bakeExchangeInfo = useMemo(
    () => buildBakeExchangeInfo(isBakeExchange ? pendingChoice?.options ?? [] : []),
    [isBakeExchange, pendingChoice?.options],
  )
  const bakeExchangePlayer =
    isBakeExchange && pendingChoice && state
      ? state.players[pendingChoice.playerIndex]
      : null
  const bakeExchangeOptions = useMemo(
    () =>
      isBakeExchange
        ? (pendingChoice?.options ?? []).filter(
            (option) => !!bakeExchangeInfo[option.value],
          )
        : [],
    [bakeExchangeInfo, isBakeExchange, pendingChoice?.options],
  )
  const bakeExchangeOptionIds = useMemo(
    () => bakeExchangeOptions.map((option) => option.value),
    [bakeExchangeOptions],
  )
  const activeBakeExchangeCounts = useMemo(
    () => activeCountsFor(bakeExchangeOptionIds, bakeExchangeCounts),
    [bakeExchangeCounts, bakeExchangeOptionIds],
  )
  const bakeTotalPaid = useMemo(
    () => bakePaidTotals(bakeExchangeInfo, activeBakeExchangeCounts),
    [activeBakeExchangeCounts, bakeExchangeInfo],
  )
  const bakeTotalFood = Object.entries(activeBakeExchangeCounts).reduce(
    (sum, [id, count]) =>
      sum + (bakeExchangeInfo[id]?.food ?? 0) * count,
    0,
  )
  const bakeBaseFood = bakeExchangePlayer?.resources.food ?? 0
  const bakePaidResources = new Set<keyof Resource>(['grain'])
  for (const option of bakeExchangeOptions) {
    for (const resource of Object.keys(bakeExchangeInfo[option.value]?.paid ?? {}) as (keyof Resource)[]) {
      bakePaidResources.add(resource)
    }
  }
  const bakeSummary = {
    ...emptyResources,
    food: bakeBaseFood + bakeTotalFood,
    ...Object.fromEntries([...bakePaidResources].map((resource) => [
      resource,
      Math.max(0, (bakeExchangePlayer?.resources[resource] ?? 0) - (bakeTotalPaid[resource] ?? 0)),
    ])),
  }
  const bakeLimitById = useMemo(() => {
    const limits: Record<string, number> = {}
    bakeExchangeOptions.forEach((option) => {
      limits[option.value] = bakeCountLimit(
        bakeExchangeInfo[option.value],
        activeBakeExchangeCounts[option.value] ?? 0,
        bakeExchangePlayer?.resources ?? {},
        bakeTotalPaid,
      )
    })
    return limits
  }, [activeBakeExchangeCounts, bakeExchangeInfo, bakeExchangeOptions, bakeExchangePlayer?.resources, bakeTotalPaid])
  const updateBakeExchangeCount = useCallback((id: string, delta: number) => {
    if (!bakeExchangePlayer) return
    setBakeExchangeCounts((prev) => {
      const current = prev[id] ?? 0
      const selected = Object.fromEntries(bakeExchangeOptionIds.map((optionId) => [optionId, prev[optionId] ?? 0]))
      const limit = bakeCountLimit(
        bakeExchangeInfo[id],
        current,
        bakeExchangePlayer.resources,
        bakePaidTotals(bakeExchangeInfo, selected),
      )
      const nextValue = Math.max(0, Math.min(current + delta, limit))
      if (nextValue === current) return prev
      return { ...prev, [id]: nextValue }
    })
  }, [bakeExchangeInfo, bakeExchangeOptionIds, bakeExchangePlayer])
  const resetBakeExchangeCounts = useCallback(() => {
    const nextCounts: Record<string, number> = {}
    bakeExchangeOptionIds.forEach((id) => {
      nextCounts[id] = 0
    })
    setBakeExchangeCounts(nextCounts)
  }, [bakeExchangeOptionIds])

  const anytimePendingChoice = interactionPresentationPlan.kind === 'exchange-center'
    ? interactionPresentationPlan.pendingChoice
    : null
  const isAnytimeExchange = anytimePendingChoice !== null
  const anytimeExchangePlayer =
    anytimePendingChoice && state
      ? state.players[anytimePendingChoice.playerIndex] ?? null
      : null
  const anytimeExchangeOptions = useMemo(
    () =>
      anytimePendingChoice && anytimeExchangePlayer
        ? buildAnytimeExchangeOptions(
            anytimeExchangePlayer,
            anytimePendingChoice.options,
            cardLabel,
            getCardMeta,
          )
        : [],
    [anytimeExchangePlayer, cardLabel, getCardMeta, anytimePendingChoice],
  )
  const anytimeExchangeOptionIds = useMemo(
    () => anytimeExchangeOptions.map((option) => option.id),
    [anytimeExchangeOptions],
  )
  const activeAnytimeExchangeCounts = useMemo(
    () => activeCountsFor(anytimeExchangeOptionIds, anytimeExchangeCounts),
    [anytimeExchangeCounts, anytimeExchangeOptionIds],
  )
  const anytimeLimitById = useMemo(() => {
    const limits: Record<string, number> = {}
    anytimeExchangeOptions.forEach((option) => {
      limits[option.id] = option.tradeIndex === undefined || !anytimeExchangePlayer
        ? 0
        : Math.min(
            option.maxTimes,
            computeHarvestFeedCounterMax(
              option,
              anytimeExchangeOptions,
              activeAnytimeExchangeCounts,
              anytimeExchangePlayer.resources,
            ),
          )
    })
    return limits
  }, [activeAnytimeExchangeCounts, anytimeExchangeOptions, anytimeExchangePlayer])
  const updateAnytimeExchangeCount = useCallback((id: string, delta: number) => {
    setAnytimeExchangeCounts((prev) => {
      const currentCounts = activeCountsFor(anytimeExchangeOptionIds, prev)
      const current = currentCounts[id] ?? 0
      const option = anytimeExchangeOptions.find((entry) => entry.id === id)
      if (!option || !anytimeExchangePlayer || option.tradeIndex === undefined) return prev
      const max = Math.min(
        option.maxTimes,
        computeHarvestFeedCounterMax(
          option,
          anytimeExchangeOptions,
          currentCounts,
          anytimeExchangePlayer.resources,
        ),
      )
      const nextValue = Math.max(0, Math.min(current + delta, max))
      if (nextValue === current) return prev
      return { ...prev, [id]: nextValue }
    })
  }, [anytimeExchangeOptionIds, anytimeExchangeOptions, anytimeExchangePlayer])
  const anytimeExchangeSelections = useMemo(
    () =>
      anytimeExchangeOptions
        .map((option) => ({
          count: activeAnytimeExchangeCounts[option.id] ?? 0,
          from: option.from,
          to: option.to,
        }))
        .filter((entry) => entry.count > 0),
    [activeAnytimeExchangeCounts, anytimeExchangeOptions],
  )
  const anytimeExchangeSummary = useMemo(
    () => projectResourcesAfterExchanges(anytimeExchangePlayer?.resources, anytimeExchangeSelections),
    [anytimeExchangePlayer?.resources, anytimeExchangeSelections],
  )

  const isHarvestSettlement = interactionPresentationPlan.kind === 'harvest-feed' || interactionPresentationPlan.kind === 'heating'
  const harvestFeedPlacedAnimals = isHarvestSettlement
    ? interactionPresentationPlan.placedAnimals
    : undefined
  const harvestFeedPlayer =
    isHarvestSettlement && state
      ? state.players[interactionPresentationPlan.playerIndex] ?? null
      : null
  const harvestFeedOptions = useMemo(
    () =>
      harvestFeedPlayer
        ? buildHarvestFeedOptions(
            harvestFeedPlayer,
            locale,
            cardLabel,
            interactionPresentationPlan.kind === 'harvest-feed'
              ? interactionPresentationPlan.maxTradeTimesBySourceId
              : undefined,
            isHarvestSettlement
              ? interactionPresentationPlan.exchangeCatalog
              : undefined,
          )
        : [],
    [harvestFeedPlayer, locale, cardLabel, interactionPresentationPlan, isHarvestSettlement],
  )
  const harvestFeedOptionIds = useMemo(
    () => harvestFeedOptions.map((option) => option.id),
    [harvestFeedOptions],
  )
  const activeHarvestFeedCounts = useMemo(
    () => activeCountsFor(harvestFeedOptionIds, harvestExchangeCounts),
    [harvestExchangeCounts, harvestFeedOptionIds],
  )
  const orderedHarvestFeedOptions = useMemo(() => {
    const order = new Map(harvestExchangeSelectionOrder.map((id, index) => [id, index]))
    return [...harvestFeedOptions].sort(
      (a, b) => (order.get(a.id) ?? Number.POSITIVE_INFINITY)
        - (order.get(b.id) ?? Number.POSITIVE_INFINITY),
    )
  }, [harvestFeedOptions, harvestExchangeSelectionOrder])
  const harvestFeedLimitById = useMemo(() => {
    const limits: Record<string, number> = {}
    orderedHarvestFeedOptions.forEach((option) => {
      limits[option.id] = harvestFeedPlayer
        ? computeHarvestFeedCounterMax(
            option,
            orderedHarvestFeedOptions,
            activeHarvestFeedCounts,
            harvestFeedPlayer.resources,
            harvestFeedPlacedAnimals,
          )
        : 0
    })
    return limits
  }, [activeHarvestFeedCounts, harvestFeedPlayer, harvestFeedPlacedAnimals, orderedHarvestFeedOptions])
  const updateHarvestFeedCount = useCallback((id: string, delta: number) => {
    const current = activeHarvestFeedCounts[id] ?? 0
    const option = harvestFeedOptions.find((entry) => entry.id === id)
    if (!option || !harvestFeedPlayer) return
    const max = computeHarvestFeedCounterMax(
      option,
      orderedHarvestFeedOptions,
      activeHarvestFeedCounts,
      harvestFeedPlayer.resources,
      harvestFeedPlacedAnimals,
    )
    const nextValue = Math.max(0, Math.min(current + delta, max))
    if (nextValue === current) return
    const nextCounts = { ...activeHarvestFeedCounts, [id]: nextValue }
    if (!canApplyHarvestFeedCounts(
      orderedHarvestFeedOptions,
      nextCounts,
      harvestFeedPlayer.resources,
      harvestFeedPlacedAnimals,
    )) return
    setHarvestExchangeCounts(nextCounts)
    setHeatingChoice({})
    setHarvestExchangeSelectionOrder((prev) => current === 0
      ? [...prev, id]
      : nextValue === 0
        ? prev.filter((entry) => entry !== id)
        : prev)
  }, [activeHarvestFeedCounts, harvestFeedOptions, harvestFeedPlayer, harvestFeedPlacedAnimals, orderedHarvestFeedOptions])
  const resetHarvestExchangeCounts = useCallback(() => {
    const nextCounts: Record<string, number> = {}
    harvestFeedOptionIds.forEach((id) => {
      nextCounts[id] = 0
    })
    setHarvestExchangeCounts(nextCounts)
    setHeatingChoice({})
    setHarvestExchangeSelectionOrder([])
  }, [harvestFeedOptionIds])
  const harvestFeedSelections = useMemo(
    () =>
      orderedHarvestFeedOptions
        .map((option) => ({
          count: activeHarvestFeedCounts[option.id] ?? 0,
          sourceName: option.sourceName,
          sourceId: option.sourceId,
          exchangeIndex: option.exchangeIndex,
          from: option.from,
          to: option.to,
        }))
        .filter((entry) => entry.count > 0),
    [activeHarvestFeedCounts, orderedHarvestFeedOptions],
  )
  const harvestFeedNetFood = useMemo(
    () =>
      harvestFeedSelections.reduce(
        (sum, entry) =>
          sum + entry.count * (((entry.to.food as number) ?? 0) - ((entry.from.food as number) ?? 0)),
        0,
      ),
    [harvestFeedSelections],
  )
  const harvestPending = interactionPresentationPlan.kind === 'harvest-feed'
    ? interactionPresentationPlan
    : null
  const availableFeedFood = Math.max(0, (harvestFeedPlayer?.resources.food ?? 0) + harvestFeedNetFood)
  const harvestFeedConvertedFood = Math.min(harvestPending?.remaining ?? 0, availableFeedFood)
  const harvestFeedBegging = Math.max(0, (harvestPending?.remaining ?? 0) - availableFeedFood)
  const harvestFeedSummary = useMemo(
    () => buildHarvestFeedSummary({
      selections: harvestFeedSelections,
      foodUsed: harvestPending?.foodUsed ?? 0,
      convertedFood: harvestFeedConvertedFood,
      begging: harvestFeedBegging,
    }),
    [harvestFeedBegging, harvestFeedConvertedFood, harvestFeedSelections, harvestPending?.foodUsed],
  )

  const heatingPlan = interactionPresentationPlan.kind === 'heating' ? interactionPresentationPlan : null
  const convertedWood = harvestFeedSelections.reduce((sum, entry) => sum + (
    entry.sourceId === BASIC_CONVERSION_SOURCE_ID && entry.exchangeIndex === WOOD_TO_FUEL_EXCHANGE_INDEX ? entry.count : 0
  ), 0)
  const availableFuel = Math.max(0, (harvestFeedPlayer?.resources.fuel ?? 0) + harvestFeedSelections.reduce(
    (sum, entry) => sum + entry.count * ((entry.to.fuel ?? 0) - (entry.from.fuel ?? 0)), 0,
  ))
  const paymentSourceName = (consume: CardProvidedPaymentResourceProvider['consume']) => consume.type === 'cardCounter'
    ? cardLabel(consume.cardId)
    : translateCardText(locale, state?.actionSpaces?.find(({ id }) => id === consume.spaceId)?.nameKey ?? consume.spaceId)
  const projectHeating = (plan: NonNullable<typeof heatingPlan>, choice: typeof heatingChoice) => {
    const { required, requiredWithWoodConversion, separateFuel, paymentResourceProviders } = plan
    const projected = projectHeatingPayment({ required, requiredWithWoodConversion, separateFuel, paymentResourceProviders,
      convertedWood, availableFuel, ...choice })
    return {
      ...projected,
      cardPayments: projected.cardPayments.map(({ key, consume, paid, maximum }) =>
        ({ key, resource: consume.resource, source: paymentSourceName(consume), paid, maximum })),
      sickWorkers: Math.min(plan.maxNewSickWorkers, projected.missing),
      payment: { fuelUsed: projected.fuelUsed, providerPayments: Object.fromEntries(projected.cardPayments.map(({ key, paid }) => [key, paid])) },
    }
  }
  const heating = heatingPlan ? {
    ...projectHeating(heatingPlan, heatingChoice),
    updatePayment: (delta: number) => setHeatingChoice(previous => {
      const { minimum, maximum, fuelUsed } = projectHeating(heatingPlan, previous)
      return { ...previous, fuelUsed: Math.max(minimum, Math.min(maximum, fuelUsed + delta)) }
    }),
    updateCardPayment: (key: string, delta: number) => setHeatingChoice(previous => {
      const { paid, maximum } = projectHeating(heatingPlan, previous).cardPayments.find(payment => payment.key === key)!
      return { ...previous, providerPayments: { ...previous.providerPayments, [key]: Math.max(0, Math.min(maximum, paid + delta)) } }
    }),
  } : null
  const settlementSummary = heating ? projectResourcesAfterExchanges(harvestFeedPlayer?.resources, harvestFeedSelections) : harvestFeedSummary

  const reset = useCallback(() => {
    setBakeExchangeCounts({})
    setAnytimeExchangeCounts({})
    setHarvestExchangeCounts({})
    setHeatingChoice({})
    setHarvestExchangeSelectionOrder([])
  }, [])

  return {
    reset,
    bake: {
      isActive: isBakeExchange,
      player: bakeExchangePlayer,
      info: bakeExchangeInfo,
      options: bakeExchangeOptions,
      counts: activeBakeExchangeCounts,
      limitById: bakeLimitById,
      summary: bakeSummary,
      hasSelection: hasSelectedBakeGrain(activeBakeExchangeCounts),
      hasSummary: bakeSummary.food > 0 || bakeSummary.grain > 0,
      choice: buildBakeBulkChoice(activeBakeExchangeCounts),
      updateCount: updateBakeExchangeCount,
      reset: resetBakeExchangeCounts,
    },
    anytime: {
      isActive: isAnytimeExchange,
      player: anytimeExchangePlayer,
      options: anytimeExchangeOptions as AnytimeExchangeOption[],
      counts: activeAnytimeExchangeCounts,
      limitById: anytimeLimitById,
      selections: anytimeExchangeSelections,
      summary: anytimeExchangeSummary,
      hasSelection: Object.values(activeAnytimeExchangeCounts).some((value) => value > 0),
      hasSummary: hasAnyResource(anytimeExchangeSummary),
      choice: buildAnytimeExchangeBulkChoice(activeAnytimeExchangeCounts, anytimeExchangeOptions),
      updateCount: updateAnytimeExchangeCount,
    },
    harvest: {
      isActive: isHarvestSettlement,
      player: harvestFeedPlayer,
      options: harvestFeedOptions as HarvestFeedOption[],
      counts: activeHarvestFeedCounts,
      limitById: harvestFeedLimitById,
      selections: harvestFeedSelections as InteractionFeedSelection[],
      heating,
      convertedFood: harvestFeedConvertedFood,
      begging: harvestFeedBegging,
      summary: settlementSummary,
      hasSummary: hasAnyResource(settlementSummary),
      updateCount: updateHarvestFeedCount,
      reset: resetHarvestExchangeCounts,
    },
  }
}
