import type { ActionFlow } from '../contract/types'
import type { ActionHookResult } from '../actions/hooks'

const ANIMAL_KEYS = new Set(['sheep', 'boar', 'cattle', 'horse'])

const BOOKKEEPING_SPECIAL_EFFECTS = new Set([
  'increment-extra-data',
  'set-extra-data',
  'increment-counter',
  'set-counter',
  'set-flag',
  'set-infobox',
  'set-private-data',
])

const hasNoAnimals = (params: Record<string, unknown> | undefined): boolean =>
  !params || Object.entries(params).every(([key, amount]) => !ANIMAL_KEYS.has(key) || !amount)

type LeafFlow = Extract<ActionFlow, { type: 'leaf' }>

const isRecordLeaf = (flow: LeafFlow): boolean =>
  flow.actionId === 'special-effect' && typeof flow.params?.kind === 'string' && BOOKKEEPING_SPECIAL_EFFECTS.has(flow.params.kind)

const isIndependentLeaf = (flow: LeafFlow): boolean => {
  switch (flow.actionId) {
    case 'store-on-card':
      return flow.params?.fromPlayerSupply !== true && hasNoAnimals(flow.params)
    case 'gain':
    case 'take-from-card':
      return hasNoAnimals(flow.params)
    case 'bonus-vp':
      return true
    default:
      return isRecordLeaf(flow)
  }
}

const everyLeaf = (flow: ActionFlow, accepts: (leaf: LeafFlow) => boolean): boolean => {
  if (flow.optional) return false
  if (flow.type === 'leaf') return accepts(flow)
  if (flow.type !== 'seq' && flow.type !== 'parallel') return false
  if (flow.type === 'parallel' && flow.mode === 'trigger-select') return false
  return flow.children.every(child => everyLeaf(child, accepts))
}

export const isIndependentReactionFlow = (flow: ActionFlow): boolean => everyLeaf(flow, isIndependentLeaf)

export const isRecordReactionFlow = (flow: ActionFlow): boolean => everyLeaf(flow, isRecordLeaf)

export const isIndependentReactionResult = (result: ActionHookResult | undefined, stageEffect: boolean): boolean => {
  if (!result) return false
  if ((result.followUpActions?.length ?? 0) > 0) return false
  if (result.flow) return isIndependentReactionFlow(result.flow)
  return stageEffect && result.doable === true
}
