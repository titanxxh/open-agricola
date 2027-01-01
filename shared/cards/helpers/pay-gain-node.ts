import type { ChoiceEffectPreview, ComplexCost, PaymentResourceMap } from '../../contract/types'
import type { ActionFlow } from '../../contract/types'
import type { PromptKey } from '../../contract/prompt-keys'
import type { ActionHookResult } from '../../actions/hooks'
import { splitCardGain, type CardGain } from './card-gain'

type SequenceFlow = {
  type: 'seq'
  optional?: boolean
  promptKey?: PromptKey
  children: ActionFlow[]
}

type PayCost = PaymentResourceMap | ComplexCost

type PayGainNodeOptions = {
  cardId: string
  cost: PayCost
  gain?: CardGain
  promptKey?: PromptKey
  choiceLabelKey?: string
  choiceLabelParams?: Record<string, unknown>
  followUp?: ActionFlow[]
}

type PayThenActionFlowOptions = {
  cardId: string
  cost: PaymentResourceMap
  promptKey?: PromptKey
  action: ActionFlow
  choiceLabelKey?: string
  choiceLabelParams?: Record<string, unknown>
}

type ReturnToSpaceOptions = {
  cardId: string
  targetSpaceId: string
  cost: PaymentResourceMap
  choiceLabelKey?: string
}

type ReturnToSpaceThenGainFlowOptions = ReturnToSpaceOptions & {
  gain: CardGain
  promptKey?: PromptKey
}

const buildSequenceNode = (
  promptKey: PromptKey | undefined,
  children: ActionFlow[],
  optional = false,
): SequenceFlow => ({
  type: 'seq',
  optional,
  promptKey,
  children,
})

const resolveChoiceLabelParams = (
  cost: PayCost,
  gain: CardGain | undefined,
  choiceLabelKey?: string,
  choiceLabelParams?: Record<string, unknown>,
) => {
  if (choiceLabelParams) return choiceLabelParams
  if (choiceLabelKey !== 'ui.interactionResourceExchange') return undefined
  if (isComplexPayCost(cost)) return undefined
  const { resources, score } = splitCardGain(gain)
  return {
    resourcesPaid: cost,
    resourcesGained: resources,
    bonusVp: score > 0 ? score : undefined,
  }
}

const isComplexPayCost = (cost: PayCost): cost is ComplexCost =>
  'fee' in cost ||
  'fees' in cost ||
  'trades' in cost ||
  'cards' in cost ||
  'bonuses' in cost ||
  'unitFee' in cost ||
  'paymentResourceProviders' in cost

const resolveChoiceLabelKey = (choiceLabelKey?: string) => choiceLabelKey

const buildEffectPreview = (
  cost: PaymentResourceMap,
  gain: CardGain | undefined,
): ChoiceEffectPreview => {
  const { resources, score } = splitCardGain(gain)
  if (Object.keys(resources).length > 0 || score > 0) {
    return {
      kind: 'resourceExchange',
      resourcesPaid: cost,
      resourcesGained: Object.keys(resources).length > 0 ? resources : undefined,
      bonusVp: score > 0 ? score : undefined,
    }
  }
  return {
    kind: 'payment',
    resourcesPaid: cost,
  }
}

export const gainLeaf = (
  cardId: string,
  gain: CardGain,
  choiceLabelKey?: string,
  choiceLabelParams?: Record<string, unknown>,
): ActionFlow => {
  const { resources } = splitCardGain(gain)
  return {
    type: 'leaf',
    actionId: 'gain',
    params: resources,
    sourceCard: cardId,
    choiceLabelKey,
    choiceLabelParams,
  }
}

export const exchangeLeaf = (cardId: string, from: PaymentResourceMap, to: PaymentResourceMap): ActionFlow => ({
  type: 'leaf',
  actionId: 'exchange',
  sourceCard: cardId,
  actionContext: { directTrade: { from, to, sourceId: cardId } },
})

export const bonusVpLeaf = (cardId: string, amount = 1): ActionFlow => ({
  type: 'leaf',
  actionId: 'bonus-vp',
  sourceCard: cardId,
  ...(amount === 1 ? {} : { params: { amount } }),
})

export const payLeaf = ({
  cardId,
  cost,
  choiceLabelKey,
  choiceLabelParams,
  effectPreview,
}: Pick<PayGainNodeOptions, 'cardId' | 'cost' | 'choiceLabelKey' | 'choiceLabelParams'> & {
  effectPreview?: ChoiceEffectPreview
}): ActionFlow => ({
  type: 'leaf',
  actionId: 'pay',
  params: isComplexPayCost(cost) ? { cost } : cost,
  sourceCard: cardId,
  choiceLabelKey,
  choiceLabelParams,
  effectPreview,
})

const bonusVpLeaves = (cardId: string, gain?: CardGain): ActionFlow[] => {
  const { score } = splitCardGain(gain)
  return score > 0 ? [bonusVpLeaf(cardId, score)] : []
}

export const payGainActionFlow = ({
  cardId,
  cost,
  gain,
  choiceLabelKey,
  choiceLabelParams,
  followUp,
}: PayGainNodeOptions): SequenceFlow => {
  const { resources } = splitCardGain(gain)
  const resolvedChoiceLabelKey = resolveChoiceLabelKey(choiceLabelKey)
  return buildSequenceNode(undefined, [
    payLeaf({
      cardId,
      cost,
      choiceLabelKey: resolvedChoiceLabelKey,
      choiceLabelParams: resolveChoiceLabelParams(cost, gain, resolvedChoiceLabelKey, choiceLabelParams),
    }),
    ...bonusVpLeaves(cardId, gain),
    ...(Object.keys(resources).length > 0 && gain ? [gainLeaf(cardId, gain)] : []),
    ...(followUp ?? []),
  ])
}

export const payGainFlow = ({
  cardId,
  cost,
  gain,
  promptKey,
  choiceLabelKey,
  choiceLabelParams,
  followUp,
}: PayGainNodeOptions): ActionFlow =>
  buildSequenceNode(promptKey, payGainActionFlow({
    cardId,
    cost,
    gain,
    choiceLabelKey,
    choiceLabelParams,
    followUp,
  }).children, true)

export const payGainNode = (options: PayGainNodeOptions): ActionHookResult =>
  ({ flow: payGainFlow(options) })

export const payThenGainActionFlow = ({
  cardId,
  cost,
  gain,
  choiceLabelKey,
  choiceLabelParams,
  followUp,
}: PayGainNodeOptions): SequenceFlow => {
  const resolvedGain = gain ?? {}
  const { resources } = splitCardGain(resolvedGain)
  const resolvedChoiceLabelKey = resolveChoiceLabelKey(choiceLabelKey)
  return buildSequenceNode(undefined, [
    payLeaf({
      cardId,
      cost,
      choiceLabelKey: resolvedChoiceLabelKey,
      choiceLabelParams: resolveChoiceLabelParams(cost, gain, resolvedChoiceLabelKey, choiceLabelParams),
    }),
    ...(Object.keys(resources).length > 0 ? [gainLeaf(cardId, resolvedGain)] : []),
    ...(followUp ?? []),
  ])
}

const payThenActionActionFlow = ({
  cardId,
  cost,
  action,
  choiceLabelKey,
  choiceLabelParams,
}: PayThenActionFlowOptions): SequenceFlow =>
  buildSequenceNode(undefined, [
    payLeaf({
      cardId,
      cost,
      choiceLabelKey,
      choiceLabelParams,
      effectPreview: buildEffectPreview(cost, undefined),
    }),
    action,
  ])

export const payThenActionFlow = ({
  cardId,
  cost,
  promptKey,
  action,
  choiceLabelKey,
  choiceLabelParams,
}: PayThenActionFlowOptions): ActionHookResult =>
  ({
    flow: buildSequenceNode(promptKey, payThenActionActionFlow({
      cardId,
      cost,
      action,
      choiceLabelKey,
      choiceLabelParams,
    }).children, true),
  })

export const returnToSpaceLeaf = ({
  cardId,
  targetSpaceId,
  cost,
  choiceLabelKey,
}: ReturnToSpaceOptions): ActionFlow => ({
  type: 'leaf',
  actionId: 'return-to-space',
  sourceCard: cardId,
  params: cost,
  actionContext: { targetSpaceId },
  choiceLabelKey,
})

const returnToSpaceThenGainActionFlow = ({
  cardId,
  targetSpaceId,
  cost,
  gain,
  choiceLabelKey,
}: ReturnToSpaceThenGainFlowOptions): SequenceFlow => {
  const { resources } = splitCardGain(gain)
  return buildSequenceNode(undefined, [
    returnToSpaceLeaf({ cardId, targetSpaceId, cost, choiceLabelKey }),
    ...bonusVpLeaves(cardId, gain),
    ...(Object.keys(resources).length > 0 ? [gainLeaf(cardId, gain)] : []),
  ])
}

export const returnToSpaceThenGainFlow = ({
  cardId,
  targetSpaceId,
  cost,
  gain,
  promptKey,
  choiceLabelKey,
}: ReturnToSpaceThenGainFlowOptions) =>
  ({
    flow: buildSequenceNode(promptKey, returnToSpaceThenGainActionFlow({
      cardId,
      targetSpaceId,
      cost,
      gain,
      choiceLabelKey,
    }).children, true),
  })
