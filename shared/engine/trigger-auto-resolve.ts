import type { GameState } from '../contract/types'
import { playerPreferences } from '../domain/player-preferences'
import { isActivateCardActionNode } from './activation-action'
import { ActionNode } from './nodes/action-node'
import type { ParallelNode } from './nodes'
import type { EngineNode } from './types'
import type { TriggerOptionState } from './trigger-select'

const isCardActivation = (node: EngineNode): boolean =>
  isActivateCardActionNode(node) || (node instanceof ActionNode && node.actionId === 'activate-card-effect')

const chooserIdOf = (node: ParallelNode, fallbackChooserId: string): string =>
  node.triggerOwnerPlayerId ?? node.ownerPlayerId ?? fallbackChooserId

const isMandatoryIndependent = (entry: TriggerOptionState): boolean =>
  isCardActivation(entry.child) && entry.mandatory && entry.doable && entry.independent

export const handRecordChild = (
  node: ParallelNode,
  optionStates: readonly TriggerOptionState[],
  state: GameState,
  fallbackChooserId: string,
): EngineNode | undefined => {
  const chooser = state.players.find(player => player.id === chooserIdOf(node, fallbackChooserId))
  const hand = [...(chooser?.minorHand ?? []), ...(chooser?.occupationHand ?? [])]
  return optionStates.find(entry => isMandatoryIndependent(entry) && hand.includes(entry.cardId))?.child
}

export const autoResolvedTriggerChild = (
  node: ParallelNode,
  optionStates: readonly TriggerOptionState[],
  state: GameState,
  fallbackChooserId: string,
): TriggerOptionState | undefined => {
  if (!optionStates.some(entry => isCardActivation(entry.child))) return undefined
  const chooserId = chooserIdOf(node, fallbackChooserId)
  node.autoResolveIndependent ??= playerPreferences(state.players.find(player => player.id === chooserId))
    .autoResolveIndependentReactions
  const applicable = optionStates.filter(entry => entry.applicable)
  if (!applicable.some(entry => isCardActivation(entry.child))) return undefined
  if (node.anytimeWindow?.allowed && applicable.length < optionStates.length) return undefined
  if (node.autoResolveIndependent) {
    const independent = applicable.find(isMandatoryIndependent)
    if (independent) return independent
  }
  const sole = applicable.length === 1 ? applicable[0] : undefined
  return sole?.doable && sole.mandatory && isCardActivation(sole.child) ? sole : undefined
}
