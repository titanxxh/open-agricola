import type {
  ActionChoiceOption,
  ActionExecutionResult,
  ChoiceDescriptionPreview,
  CardCostCandidateMetadata,
  CardProvidedPaymentResourceProvider,
  ComplexCost,
  CostModifierType,
  GameState,
  InteractionRequest,
  PaymentResourceMap,
  PaymentSolution,
  PlayerState,
  Resource,
  ResourceReserve,
} from '../../../contract/types'
import type { PurchaseOutcomeRule } from '../../../contract/rule-plans'
import { describePurchaseOutcome } from '../../purchase-outcome'
import { refreshChoiceOptions } from '../../helpers/refresh-choice-options'
import { isComplexCost } from './affordability'
import { computeAllBuyableCombinations, sortPaymentSolutions } from './enumerate'

const collectPaymentSolutionSources = (
  solution: PaymentSolution,
  extraSources: readonly string[] = [],
  paymentResourceProviders: readonly CardProvidedPaymentResourceProvider[] = [],
): string[] => {
  const sources: string[] = []
  const seen = new Set<string>()
  const add = (id: string | undefined) => {
    if (!id) return
    const trimmed = id.trim()
    if (!trimmed || seen.has(trimmed)) return
    seen.add(trimmed)
    sources.push(trimmed)
  }
  if (solution.bonusUsed) {
    solution.bonusUsed.split(',').forEach(add)
  }
  add(solution.cardUsedBy)
  solution.tradesUsed.forEach(({ trade }) => {
    if (trade.sourceId) add(trade.sourceId)
  })
  paymentResourceProviders.forEach((provider) => {
    if ((solution.resourcesPaid[provider.key] ?? 0) > 0) add(provider.sourceCard)
  })
  extraSources.forEach(add)
  return sources
}

type PaymentChoiceResultOptions = {
  purchaseOutcome?: { state: GameState; player: PlayerState; cardId: string; paymentPaths: readonly PurchaseOutcomeRule[]; metadata?: Record<number, CardCostCandidateMetadata> }
  extraSourcesForSolution?: (solution: PaymentSolution) => readonly string[]
  paymentResourceProviders?: readonly CardProvidedPaymentResourceProvider[]
}

const describePaymentSolution = (
  solution: PaymentSolution,
  includeReturnedCard: boolean,
  options: PaymentChoiceResultOptions = {},
): Record<string, unknown> => {
  const sourceCards = collectPaymentSolutionSources(
    solution,
    options.extraSourcesForSolution?.(solution) ?? [],
    options.paymentResourceProviders,
  )
  return {
    resourcesPaid: solution.resourcesPaid,
    cardUsed: includeReturnedCard && solution.cardUsed ? solution.cardUsed : undefined,
    sourceCards: sourceCards.length > 0 ? sourceCards : undefined,
  }
}

export const describePaymentEffectPreview = (
  solution: PaymentSolution,
  includeReturnedCard: boolean,
  options: PaymentChoiceResultOptions = {},
) => {
  const sourceCards = collectPaymentSolutionSources(
    solution,
    options.extraSourcesForSolution?.(solution) ?? [],
    options.paymentResourceProviders,
  )
  return {
    kind: 'payment' as const,
    resourcesPaid: solution.resourcesPaid,
    cardUsed: includeReturnedCard && solution.cardUsed ? solution.cardUsed : undefined,
    sourceCards: sourceCards.length > 0 ? sourceCards : undefined,
  }
}

const describePaymentOutcome = (solution: PaymentSolution, includeReturnedCard: boolean, options: PaymentChoiceResultOptions): ChoiceDescriptionPreview | undefined => {
  const context = options.purchaseOutcome
  if (!context) return undefined
  const feeIndex = solution.feeIndex
  const originalIndex = (feeIndex === undefined ? undefined : context.metadata?.[feeIndex]?.originalFeeIndex) ?? feeIndex
  const rule = originalIndex === undefined ? undefined : context.paymentPaths[originalIndex]
  if (!rule) return undefined
  const outcome = describePurchaseOutcome(context.state, context.player, context.cardId, rule)
  if (!outcome) return undefined
  return { kind: 'group', operator: 'sequence', separator: ' → ', parts: [
    { kind: 'action', labelKey: 'actions.pay.name', showLabel: false, effectPreview: describePaymentEffectPreview(solution, includeReturnedCard, options) },
    outcome,
  ] }
}

export const describePaymentChoicePreview = (
  solution: PaymentSolution,
  includeReturnedCard: boolean,
  options: PaymentChoiceResultOptions = {},
) => ({
  effectPreview: describePaymentEffectPreview(solution, includeReturnedCard, options),
  descriptionPreview: describePaymentOutcome(solution, includeReturnedCard, options),
})

export const preservesResourceReserve = (
  resources: Partial<Resource>,
  resourcesPaid: Partial<Resource>,
  reserveResources: Partial<Resource> | undefined,
) => {
  if (!reserveResources) return true
  return Object.entries(reserveResources).every(([rawKey, rawMinimum]) => {
    if (typeof rawMinimum !== 'number' || rawMinimum <= 0) return true
    const key = rawKey as keyof Resource
    return (resources[key] ?? 0) - (resourcesPaid[key] ?? 0) >= rawMinimum
  })
}

export const filterPaymentSolutionsByReserve = (
  player: PlayerState,
  solutions: PaymentSolution[],
  reserveResources: Partial<Resource> | undefined,
  resourceReserve?: ResourceReserve,
) =>
  solutions.filter((solution) =>
    preservesResourceReserve(
      player.resources,
      solution.resourcesPaid,
      reserveResources,
    ) && (
      !resourceReserve || resourceReserve.resources.reduce(
        (total, resource) => total
          + (player.resources[resource] ?? 0)
          - (solution.resourcesPaid[resource] ?? 0),
        0,
      ) >= resourceReserve.minimum
    ),
  )

const canonicalPaymentData = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(canonicalPaymentData)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, child]) => [key, canonicalPaymentData(child)]))
  }
  return value
}

const fnv1a = (text: string, seed: number): string => {
  let hash = seed
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(36)
}

const paymentSolutionIdentity = (solution: PaymentSolution): string => {
  const resourcesPaid = Object.fromEntries(Object.entries(solution.resourcesPaid)
    .filter(([, amount]) => amount !== undefined && amount !== 0))
  const text = JSON.stringify(canonicalPaymentData({ ...solution, resourcesPaid }))
  return `${fnv1a(text, 0x811c9dc5)}${fnv1a(text, 0x050c5d1f)}`
}

const PAYMENT_IDENTITY_SEPARATOR = '~'

const paymentChoiceOptions = (
  solutions: PaymentSolution[],
  optionValuePrefix: string,
  includeReturnedCard: boolean,
  choiceOptions: PaymentChoiceResultOptions,
): ActionChoiceOption[] => sortPaymentSolutions(solutions).map((solution, idx) => ({
  value: `${optionValuePrefix}:${idx}${PAYMENT_IDENTITY_SEPARATOR}${paymentSolutionIdentity(solution)}`,
  labelKey: 'prompt.selectPaymentOption',
  labelParams: describePaymentSolution(
    solution,
    includeReturnedCard,
    choiceOptions,
  ) as unknown as Record<string, string | number>,
  ...describePaymentChoicePreview(solution, includeReturnedCard, choiceOptions),
}))

export const buildPaymentChoiceResult = (
  solutions: PaymentSolution[],
  optionValuePrefix: string,
  includeReturnedCard = false,
  choiceOptions: PaymentChoiceResultOptions = {},
): ActionExecutionResult => ({
  type: 'request',
  request: {
    kind: 'choice',
    options: paymentChoiceOptions(solutions, optionValuePrefix, includeReturnedCard, choiceOptions),
    blockedAnytimeIds: ['discard-goods'],
  },
  promptKey: 'prompt.selectPayment',
})

const paymentIdentityOf = ({ value }: ActionChoiceOption): string => value.split(PAYMENT_IDENTITY_SEPARATOR)[1] ?? value

export const refreshPaymentChoice = (
  request: InteractionRequest,
  solutions: PaymentSolution[],
  optionValuePrefix: string,
  includeReturnedCard = false,
  choiceOptions: PaymentChoiceResultOptions = {},
): InteractionRequest => {
  if (request.kind !== 'choice') return request
  const issued = new Map(request.options.map((option) => [paymentIdentityOf(option), option.value]))
  const current = paymentChoiceOptions(solutions, optionValuePrefix, includeReturnedCard, choiceOptions)
    .map((option) => ({ ...option, value: issued.get(paymentIdentityOf(option)) ?? option.value }))
  return { ...request, options: refreshChoiceOptions(request.options, current) }
}

export const resolvePaymentSolutionSelection = (
  solutions: PaymentSolution[],
  paymentChoice: string | undefined,
  optionValuePrefix: string,
  includeReturnedCard: boolean,
  failure: ActionExecutionResult,
  options: PaymentChoiceResultOptions = {},
):
  | ActionExecutionResult
  | { type: 'selected'; solution: PaymentSolution } => {
  const orderedSolutions = sortPaymentSolutions(solutions)
  if (paymentChoice !== undefined) {
    const [indexPart, identity] = paymentChoice.split(PAYMENT_IDENTITY_SEPARATOR)
    const atIndex = orderedSolutions[parseInt(indexPart!, 10)]
    const solution = identity === undefined || (atIndex && paymentSolutionIdentity(atIndex) === identity)
      ? atIndex
      : orderedSolutions.find((candidate) => paymentSolutionIdentity(candidate) === identity)
    if (!solution) {
      return failure.type === 'fail' ? { ...failure, recoverable: true } : failure
    }
    return { type: 'selected', solution }
  }

  if (orderedSolutions.length === 0) {
    return failure
  }

  if (orderedSolutions.length === 1) {
    return { type: 'selected', solution: orderedSolutions[0] }
  }

  return buildPaymentChoiceResult(
    orderedSolutions,
    optionValuePrefix,
    includeReturnedCard,
    options,
  )
}

const normalizePaymentChoiceValue = (
  paymentChoice: string | undefined,
  optionValuePrefix: string,
) => {
  if (!paymentChoice) return undefined
  const prefix = `${optionValuePrefix}:`
  return paymentChoice.startsWith(prefix)
    ? paymentChoice.slice(prefix.length)
    : paymentChoice
}

type ResolveCostPaymentSelectionOptions = {
  costType?: CostModifierType
  includeReturnedCard?: boolean
  playedCards?: string[]
  state?: GameState
  reserveResources?: Partial<Resource>
  extraSourcesForSolution?: (solution: PaymentSolution) => readonly string[]
  paymentResourceProviders?: readonly CardProvidedPaymentResourceProvider[]
}

const costPayments = (
  player: PlayerState,
  cost: PaymentResourceMap | ComplexCost,
  options: ResolveCostPaymentSelectionOptions,
): { solutions: PaymentSolution[]; choiceOptions: PaymentChoiceResultOptions } => {
  const normalizedCost: ComplexCost = isComplexCost(cost)
    ? cost
    : { fee: cost }
  return {
    solutions: filterPaymentSolutionsByReserve(
      player,
      computeAllBuyableCombinations(
        player,
        normalizedCost,
        options.playedCards,
        options.costType,
        options.state,
      ),
      options.reserveResources,
      normalizedCost.resourceReserve,
    ),
    choiceOptions: {
      extraSourcesForSolution: options.extraSourcesForSolution,
      paymentResourceProviders: options.paymentResourceProviders ?? normalizedCost.paymentResourceProviders,
    },
  }
}

export const resolveCostPaymentSelection = (
  player: PlayerState,
  cost: PaymentResourceMap | ComplexCost,
  optionValuePrefix: string,
  paymentChoice: string | undefined,
  failure: ActionExecutionResult,
  options: ResolveCostPaymentSelectionOptions = {},
):
  | ActionExecutionResult
  | {
      type: 'selected'
      solution: PaymentSolution
    } => {
  const { solutions, choiceOptions } = costPayments(player, cost, options)
  return resolvePaymentSolutionSelection(
    solutions,
    normalizePaymentChoiceValue(paymentChoice, optionValuePrefix),
    optionValuePrefix,
    options.includeReturnedCard ?? false,
    failure,
    choiceOptions,
  )
}

export const refreshCostPaymentChoice = (
  request: InteractionRequest,
  player: PlayerState,
  cost: PaymentResourceMap | ComplexCost,
  optionValuePrefix: string,
  options: ResolveCostPaymentSelectionOptions = {},
): InteractionRequest => {
  const { solutions, choiceOptions } = costPayments(player, cost, options)
  return refreshPaymentChoice(request, solutions, optionValuePrefix, options.includeReturnedCard, choiceOptions)
}
