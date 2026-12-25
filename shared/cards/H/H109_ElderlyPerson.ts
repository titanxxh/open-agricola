import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { isActionDoableInFlowContext } from '../../actions/flow'
import { getActionDefinition } from '../../actions/index'
import { emptyResources } from '../../contract/state-constants'
import type { ActionFlow } from '../../contract/types'
import { cardResourceWithdrawal } from '../helpers/card-resource-withdrawal'
import { getStoredResource } from '../helpers/card-storage'
import { jumpLeaf } from '../helpers/jump-leaf'

const CARD_ID = 'H109_ElderlyPerson'

const cardImpl = {
  listeners: [cardResourceWithdrawal(CARD_ID, 'food')],
  effect: {
    id: CARD_ID,
    onBuy: () => ({ type: 'leaf', actionId: 'store-on-card', sourceCard: CARD_ID, params: { food: 2 } }),
    onAfterReturnHome: (state, player, context) => {
      if (getStoredResource(player, CARD_ID, 'food') < 1) return
      const fishing = state.actionSpaces.find(space => space.id === 'fishing')
      const bake = getActionDefinition('bake-bread')
      const options: ActionFlow[] = []
      const doable = { state, player, sourceCard: CARD_ID, actionHooks: context?.actionHooks, resolveAction: getActionDefinition }
      if (fishing && isActionDoableInFlowContext({
        ...doable, actionId: fishing.id, action: fishing, space: fishing,
        actionSpaceUse: { newPlacement: false },
        actionContext: { viaCardJump: true, targetSpaceId: fishing.id, sourceCard: CARD_ID },
      })) {
        options.push({ ...jumpLeaf({ sourceCard: CARD_ID, targetSpaceId: fishing.id }), optionId: fishing.id, choiceLabelKey: fishing.nameKey })
      }
      if (bake && isActionDoableInFlowContext({
        ...doable, actionId: bake.id, action: bake, space: { ...bake, resources: { ...emptyResources }, takenBy: [] },
      })) {
        options.push({ type: 'leaf', actionId: bake.id, sourceCard: CARD_ID, optionId: bake.id, choiceLabelKey: bake.nameKey })
      }
      if (!options.length) return
      return {
        type: 'xor', optional: true, children: options.map(action => ({
          type: 'seq', choiceLabelKey: action.choiceLabelKey, optionId: action.optionId, children: [
            { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'increment-counter', key: 'food', amount: -1 } },
            action,
          ],
        })),
      }
    },
  },
} satisfies CardImpl

export const H109_ElderlyPerson = defineOccupationCard({
  meta: {
    id: "H109_ElderlyPerson",
    name: "Elderly Person",
    deck: "H",
    number: 109,
    category: "FOOD_PROVIDER",
    desc: ["Immediately place 2 <FOOD> here. You can take it at any time. After each Returning Home Phase, you can spend 1 <FOOD> from here to take a __Fishing__ or __Bake Bread__ action."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  presentation: { counters: ['food'] },
  impl: cardImpl,
})
