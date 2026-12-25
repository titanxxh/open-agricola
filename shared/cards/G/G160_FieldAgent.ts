import { isActionDoableInFlowContext } from '../../actions/flow'
import { getActionDefinition } from '../../actions/index'
import { createSyntheticActionSpace } from '../../domain/space'
import { getActionNewlyUsedTiles } from '../helpers/farmyard-events'
import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { evaluateWithReservedResources } from '../helpers/reserved-resources'
import { gainLeaf, payLeaf } from '../helpers/pay-gain-node'
import { sowAction } from '../../actions/effects/sow'
import type { ActionFlow } from '../../contract/types'

const CARD_ID = 'G160_FieldAgent'

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-plow', cardIds: [CARD_ID], actions: ['plow'], phases: ['after'],
    handler: ctx => {
      if (!getActionNewlyUsedTiles(ctx).length) return
      const { state, player, actionHooks } = ctx
      const cost = { food: 2 }
      if (player.resources.food < 2) return
      const choices: ActionFlow[] = [gainLeaf(CARD_ID, { grain: 1 }), gainLeaf(CARD_ID, { vegetable: 1 })]
      if (evaluateWithReservedResources(state, player, cost, (s, p) =>
        isActionDoableInFlowContext({
          state: s, player: p, actionHooks, sourceCard: CARD_ID, space: createSyntheticActionSpace(CARD_ID),
          actionId: sowAction.id, action: sowAction, resolveAction: getActionDefinition,
        })))
        choices.push({ type: 'leaf', actionId: 'sow', sourceCard: CARD_ID })
      return {
        sourceCard: CARD_ID,
        flow: {
          type: 'seq', optional: true,
          children: [payLeaf({ cardId: CARD_ID, cost }), { type: 'xor', children: choices }],
        },
      }
    },
  }],
} satisfies CardImpl

export const G160_FieldAgent = defineOccupationCard({
  meta: {
    id: "G160_FieldAgent",
    name: "Field Agent",
    deck: "G",
    number: 160,
    category: "CROP_PROVIDER",
    desc: ["Each time after you plow at least 1 <FIELD>, you can pay 2 <FOOD>. If you do, you get your choice of 1 <GRAIN>, 1 <VEGETABLE>, or a __Sow__ action."],
    cost: {},
    players: "4+",
    implemented: true,
  },
  impl: cardImpl,
})

export const G160_FieldAgent_impl = G160_FieldAgent.impl
