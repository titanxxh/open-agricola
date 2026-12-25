import { defineMinorCard } from '../card-source'
import { evaluateWithReservedResources } from '../helpers/reserved-resources'
import { plowAction } from '../../actions/effects/plow'
import { payLeaf } from '../helpers/pay-gain-node'
import type { ActionFlow } from '../../contract/types'

const CARD_ID = 'G017_PlowFeast'

export const G017_PlowFeast = defineMinorCard({
  meta: {
    id: "G017_PlowFeast",
    name: "Plow Feast",
    deck: "G",
    number: 17,
    category: "FARM_PLANNER",
    desc: ["When you play this card, each player can immediately pay 2 <FOOD> to plow 1 <FIELD>, placing one of the <FOOD> paid on the __Grain Seeds__ action space."],
    cost: {},
    vp: 1,
    prerequisite: "3 Occupations",
    occupationPrerequisites: { min: 3 },
    implemented: true,
  },
  impl: {
    effect: {
      id: CARD_ID,
      onBuy: (state, player, _payment, ctx) => {
        const i = state.players.indexOf(player)
        const children = [...state.players.slice(i), ...state.players.slice(0, i)]
          .filter(x =>
            evaluateWithReservedResources(state, x, { food: 2 }, (a, b) =>
              plowAction.canBeExecutedByPlayer(a, b, { actionHooks: ctx?.actionHooks }),
            ),
          )
          .map((x): ActionFlow => ({
            type: 'seq',
            optional: true,
            targetPlayerId: x.id,
            children: [
              payLeaf({ cardId: CARD_ID, cost: { food: 2 } }),
              {
                type: 'leaf',
                actionId: 'special-effect',
                sourceCard: CARD_ID,
                params: { kind: 'add-resource-to-space', spaceId: 'grain-seeds', resource: 'food', amount: 1 },
              },
              { type: 'leaf', actionId: 'plow', sourceCard: CARD_ID },
            ],
          }))
        if (children.length) return { type: 'seq', children }
      },
    },
  },
})
