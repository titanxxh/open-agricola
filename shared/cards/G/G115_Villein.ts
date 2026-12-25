import { isActionDoableInFlowContext } from '../../actions/flow'
import { getActionDefinition } from '../../actions/index'
import { createSyntheticActionSpace } from '../../domain/space'
import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { sowAction } from '../../actions/effects/sow'
import { bakeBreadAction } from '../../actions/effects/bake-bread'
import type { ActionFlow } from '../../contract/types'

const CARD_ID = 'G115_Villein'

const offer = (actionId: string): ActionFlow => ({ type: 'leaf', actionId, sourceCard: CARD_ID, optional: true })

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => offer('sow'),
  },
  listeners: [{
    id: CARD_ID + '-cards', cardIds: [CARD_ID], phases: ['after'], actions: ['occupation', 'improvement'],
    handler: ({ actionId, state, player, actionHooks, choice }) => {
      if (!choice) return
      const action = actionId === 'occupation' ? sowAction : bakeBreadAction
      if (isActionDoableInFlowContext({
        state, player, actionHooks, sourceCard: CARD_ID, space: createSyntheticActionSpace(CARD_ID),
        actionId: action.id, action, resolveAction: getActionDefinition,
      })) return { sourceCard: CARD_ID, flow: offer(action.id) }
    },
  }],
} satisfies CardImpl

export const G115_Villein = defineOccupationCard({
  meta: {
    id: "G115_Villein",
    name: "Villein",
    deck: "G",
    number: 115,
    category: "CROP_PROVIDER",
    desc: ["Each time after you play an Improvement/Occupation (including this one), you can take a __Bake Bread__/__Sow__ action."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})

export const G115_Villein_impl = G115_Villein.impl
