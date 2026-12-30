import type {
  ActionChoiceOption,
  ActionDefinition,
  ActionExecutionResult,
  PlayerState,
  Resource,
} from '../../contract/types'
import type { EventSink } from '../../contract/events'
import { affordableBakeCount, getPlayerBakeRates, type BakeRate } from '../../cards/helpers/exchange-registry'
import { addFoodFromConversion, incResourceConverted } from '../../session/stats'
import { refreshChoiceOptions } from '../helpers/refresh-choice-options'

type BakePlanEntry = {
  cardId: string
  count: number
}

type BakeLogSource = {
  sourceActionId?: string
  sourceCard?: string
}

const failInvalidBake = (): ActionExecutionResult => ({ type: 'fail', errorKey: 'log.action',
  recoverable: true,
})

const canBakeBreadDirectly = (player: PlayerState): boolean =>
  getPlayerBakeRates(player).some((rate) => affordableBakeCount(player, rate) > 0)

export const canBakeBread = (player: PlayerState, cardId: string): boolean =>
  getPlayerBakeRates(player).some((rate) => rate.cardId === cardId && affordableBakeCount(player, rate) > 0)

const scalePaid = (paid: Partial<Resource>, times: number): Partial<Resource> =>
  Object.fromEntries(Object.entries(paid).map(([resource, amount]) => [resource, (amount ?? 0) * times]))

export const bakeBread = (
  player: PlayerState,
  cardId: string,
  times = 1,
  source?: BakeLogSource,
  eventSink?: EventSink,
): ActionExecutionResult => {
  const rates = getPlayerBakeRates(player)
  const rate = rates.find((r) => r.cardId === cardId)
  if (!rate) return { type: 'ok' }
  const bakeTimes = Math.max(0, Math.min(affordableBakeCount(player, rate), times))
  if (bakeTimes === 0) return { type: 'ok' }
  const foodGained = rate.rate * bakeTimes
  const paid = scalePaid(rate.paid, bakeTimes)
  for (const [resource, amount] of Object.entries(paid) as [keyof Resource, number][]) {
    player.resources[resource] = (player.resources[resource] ?? 0) - amount
    incResourceConverted(player, resource, amount)
  }
  player.resources.food += foodGained
  addFoodFromConversion(player, 'grain', foodGained)
  eventSink?.emit<'resource.exchanged'>({
    type: 'resource.exchanged',
    paid,
    gained: { food: foodGained },
    paidFrom: { kind: 'player', playerId: player.id },
    paidTo: { kind: 'supply' },
    gainedFrom: { kind: 'supply' },
    gainedTo: { kind: 'player', playerId: player.id },
    exchangeSource: cardId,
    sourceActionId: source?.sourceActionId ?? 'bake-bread',
    ...(source?.sourceCard ? { sourceCardId: source.sourceCard } : {}),
  })
  return { type: 'ok' }
}

const buildBakeBreadOptions = (player: PlayerState) => {
  const rates = getPlayerBakeRates(player)
  return rates
    .filter((r) => affordableBakeCount(player, r) > 0)
    .map((r) => ({
      value: r.cardId,
      labelKey: r.labelKey,
      quantityLimit: affordableBakeCount(player, r),
      effectPreview: { kind: 'resourceExchange' as const, resourcesPaid: r.paid, resourcesGained: { food: r.rate } },
    })) satisfies ActionChoiceOption[]
}

const bakeCountOptions = (cardId: string, maxCount: number): ActionChoiceOption[] =>
  Array.from({ length: maxCount }, (_, index) => ({
    value: `count-${cardId}-${index + 1}`,
    labelKey: 'ui.interactionBakeBreadCountLabel',
    labelParams: { count: index + 1 },
  }))

const currentBakeOptions = (player: PlayerState, issued: readonly ActionChoiceOption[]): ActionChoiceOption[] => {
  const countedCard = /^count-(.+)-\d+$/.exec(issued[0]?.value ?? '')?.[1]
  if (countedCard === undefined) return buildBakeBreadOptions(player)
  const rate = getPlayerBakeRates(player).find((entry) => entry.cardId === countedCard)
  return rate ? bakeCountOptions(countedCard, affordableBakeCount(player, rate)) : []
}

const parseBulkBakePlan = (
  player: PlayerState,
  payload: string,
  rateMap: Map<string, BakeRate>,
): BakePlanEntry[] | null => {
  if (!payload.trim()) return null

  const countByCard = new Map<string, number>()
  for (const rawEntry of payload.split(',')) {
    const [cardId, countText, ...extra] = rawEntry.split('=')
    if (!cardId || countText === undefined || extra.length > 0) return null
    const count = Number(countText)
    if (!Number.isInteger(count) || count <= 0) return null
    countByCard.set(cardId, (countByCard.get(cardId) ?? 0) + count)
  }

  const plan: BakePlanEntry[] = []
  const totalPaid: Partial<Record<keyof Resource, number>> = {}
  for (const [cardId, count] of countByCard) {
    const rate = rateMap.get(cardId)
    if (!rate) return null
    if (count > rate.max) return null
    for (const [resource, amount] of Object.entries(scalePaid(rate.paid, count)) as [keyof Resource, number][]) {
      totalPaid[resource] = (totalPaid[resource] ?? 0) + amount
    }
    plan.push({ cardId, count })
  }

  if (plan.length === 0) return null
  if (Object.entries(totalPaid).some(([resource, amount]) => amount > (player.resources[resource as keyof Resource] ?? 0))) return null
  return plan
}

const applyBakePlan = (
  player: PlayerState,
  plan: BakePlanEntry[],
  source?: BakeLogSource,
  eventSink?: EventSink,
): ActionExecutionResult => {
  for (const entry of plan) {
    const result = bakeBread(player, entry.cardId, entry.count, source, eventSink)
    if (result.type !== 'ok') return failInvalidBake()
  }
  return { type: 'ok' }
}

const resolveBakeBreadChoice = (
  player: PlayerState,
  choice: string,
  source?: BakeLogSource,
  eventSink?: EventSink,
): ActionExecutionResult => {
  if (choice === 'cancel') return failInvalidBake()
  const rates = getPlayerBakeRates(player)
  const rateMap = new Map(rates.map((r) => [r.cardId, r]))

  if (choice.startsWith('bulk:')) {
    const payload = choice.replace('bulk:', '').trim()
    const plan = parseBulkBakePlan(player, payload, rateMap)
    if (!plan) return failInvalidBake()
    return applyBakePlan(player, plan, source, eventSink)
  }

  if (choice.startsWith('count-')) {
    const [, cardId, countText] = choice.split('-')
    const rate = rateMap.get(cardId!)
    const count = Number(countText)
    if (!rate || !Number.isInteger(count) || count <= 0) return failInvalidBake()
    if (count > affordableBakeCount(player, rate)) return failInvalidBake()
    return bakeBread(player, cardId!, count, source, eventSink)
  }

  const rate = rateMap.get(choice)
  if (rate) {
    const maxCount = Math.max(0, affordableBakeCount(player, rate))
    if (maxCount <= 0) return failInvalidBake()
    if (maxCount <= 1) {
      return bakeBread(player, choice, maxCount, source, eventSink)
    }
    return {
      type: 'request',
      request: {
        kind: 'choice',
        structuredChoicePrefixes: ['bulk:'],
        anytimeWindow: { allowed: true, blockedIds: ['exchange', 'discard-goods'] },
        blockedAnytimeIds: ['discard-goods'],
        options: bakeCountOptions(choice, maxCount),
      },
      promptKey: 'ui.interactionBakeBreadCount',
    }
  }
  return failInvalidBake()
}

export const bakeBreadAction: ActionDefinition = {
  id: 'bake-bread',
  nameKey: 'actions.bake-bread.name',
  descriptionKey: 'actions.bake-bread.description',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: (_state, player) => canBakeBreadDirectly(player),
  previewEffect: ({ player }) => ({ kind: 'bakeRecipes', recipes: buildBakeBreadOptions(player).map(option => ({ sourceCard: option.value, exchange: option.effectPreview, quantityLimit: option.quantityLimit })) }),
  projectInteractionRequest: ({ player, afterAnytime }, request) =>
    afterAnytime && request.kind === 'choice'
      ? { request: { ...request, options: refreshChoiceOptions(request.options, currentBakeOptions(player, request.options)) } }
      : { request },
  execute: ({ player, actionContext }) => {
    const options = buildBakeBreadOptions(player)
    if (options.length === 0) return { type: 'ok' }
    return {
      type: 'request',
      request: {
        kind: 'choice',
        options,
        structuredChoicePrefixes: ['bulk:'],
        anytimeWindow: { allowed: true, blockedIds: ['exchange', 'discard-goods'] },
        blockedAnytimeIds: ['discard-goods'],
        ...(actionContext?.requiresExplicitChoice === true ? { requiresExplicitChoice: true } : {}),
      },
      promptKey: 'ui.interactionBakeBreadChoice',
    }
  },
  resolveChoice: ({ player, space, sourceCard, eventSink }, choice) =>
    resolveBakeBreadChoice(player, choice, {
      sourceActionId: space.id,
      sourceCard,
    }, eventSink),
}
