import type { ActionHookRegistry } from '../../actions/hooks'
import { defineOccupationCard } from '../card-source'
import { canStartFencing } from '../../actions/effects/fencing'
import type { ActionFlow, ActionFlowPlanningContext, GameState, PlayerState } from '../../contract/types'
import { createPlayerActionSpaces, registerPlayerActionSpace, definePlayerActionSpaceFlow } from '../player-action-space'
import { wrapOptional } from '../../actions/flow'
import type { CardImpl } from '../registry'
import { canStartGrantedAction } from '../helpers/granted-action'

const CARD_ID = 'B171_GreenhouseBuilder'

const revealedActionIds = (state: GameState): Set<string> =>
  new Set(state.roundActionOrder.slice(0, state.round).filter((id): id is string => typeof id === 'string'))

const canRenovate = (actionHooks: ActionHookRegistry | undefined, state: GameState, player: PlayerState) =>
  canStartGrantedAction({ cardId: CARD_ID, actionId: 'renovate-house' }, state, player, actionHooks)

const greenhouseBranches = (actionHooks: ActionHookRegistry | undefined, state: GameState, player: PlayerState, previewMode?: ActionFlowPlanningContext['previewMode']): ActionFlow[] => {
  const base = previewMode === 'base'
  const revealed = revealedActionIds(state)
  const branches: ActionFlow[] = []
  if (base || (revealed.has('fencing') && canStartFencing(actionHooks, state, player))) {
    branches.push({ type: 'leaf', actionId: 'fence', sourceCard: CARD_ID, choiceLabelKey: 'actions.fencing.name' })
  }
  if (base || (revealed.has('house-redevelopment') && canRenovate(actionHooks, state, player))) {
    branches.push({
      type: 'seq',
      sourceCard: CARD_ID,
      choiceLabelKey: 'actions.house-redevelopment.name',
      children: [
        { type: 'leaf', actionId: 'renovate-house', sourceCard: CARD_ID },
        wrapOptional({ type: 'leaf', actionId: 'improvement', sourceCard: CARD_ID, actionContext: { types: ['major', 'minor'] } }),
      ],
    })
  }
  if (base || revealed.has('vegetable-seeds')) {
    branches.push({
      type: 'leaf',
      actionId: 'gain',
      params: { vegetable: 1 },
      sourceCard: CARD_ID,
      choiceLabelKey: 'actions.vegetable-seeds.name',
    })
  }
  return branches
}

registerPlayerActionSpace({
  cardId: CARD_ID,
  access: 'owner',
  createDefinition: (ownerId) => definePlayerActionSpaceFlow({
    id: CARD_ID,
    nameKey: `cards.${CARD_ID}.name`,
    descriptionKey: `cards.${CARD_ID}.desc`,
    strictCanExecute: true,
    canBeExecutedByPlayer: (state, player, context) =>
      player.id === ownerId && greenhouseBranches(context?.actionHooks, state, player).length > 0,
    flowFactory: ({ state, player, actionHooks, previewMode }) => ({ type: 'xor', children: greenhouseBranches(actionHooks, state, player, previewMode) }),
  }),
})

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state) => {
      const newSpaces = createPlayerActionSpaces(state)
      for (const space of newSpaces) {
        if (!state.actionSpaces.some((entry) => entry.id === space.id)) {
          state.actionSpaces.push(space)
        }
      }
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const B171_GreenhouseBuilder = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Greenhouse Builder',
    deck: 'B',
    number: 171,
    category: 'ACTIONS_BOOSTER',
    desc: ['This is an action space for you only. It provides a choice of __Fencing__, __House Redevelopment__, or __Vegetable Seeds__ if the corresponding action space is already in play.'],
    cost: {},
    players: '5+',
  },
  impl: cardImpl,
})

export const B171_GreenhouseBuilder_impl = B171_GreenhouseBuilder.impl
