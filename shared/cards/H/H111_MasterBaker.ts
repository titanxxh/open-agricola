import { isActionDoableInFlowContext } from '../../actions/flow'
import { getActionDefinition } from '../../actions/index'
import { createSyntheticActionSpace } from '../../domain/space'
import { evaluateWithGrantedResources } from '../helpers/reserved-resources'
import { sowAction } from '../../actions/effects/sow'
import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { gainLeaf } from '../helpers/pay-gain-node'
import { bakeBreadAction } from '../../actions/effects/bake-bread'

const CARD_ID = 'H111_MasterBaker'

const cardImpl = {
  listeners: [
    {
      id: CARD_ID + '-grain', cardIds: [CARD_ID], actionSpaces: ['grain-utilization'], phases: ['before'], mandatory: true,
      handler: ({ state, player, actionHooks }) => {
        const gain = { grain: 1 }
        if (!evaluateWithGrantedResources(state, player, gain, (s, p) =>
          sowAction.canBeExecutedByPlayer(s, p, { actionHooks }) || bakeBreadAction.canBeExecutedByPlayer(s, p, { actionHooks }))) return
        return { sourceCard: CARD_ID, flow: gainLeaf(CARD_ID, gain) }
      },
    },
    {
      id: CARD_ID + '-also', cardIds: [CARD_ID], actions: ['bake-bread'], phases: ['after'], scope: 'opponent',
      handler: ({ state, ownerPlayer, actionHooks }) => {
        if (!ownerPlayer || !isActionDoableInFlowContext({
          state, player: ownerPlayer, actionHooks, sourceCard: CARD_ID, space: createSyntheticActionSpace(CARD_ID),
          actionId: bakeBreadAction.id, action: bakeBreadAction, resolveAction: getActionDefinition,
        })) return
        return {
          sourceCard: CARD_ID,
          flow: { type: 'leaf', actionId: 'bake-bread', sourceCard: CARD_ID, targetPlayerId: ownerPlayer.id, optional: true },
        }
      },
    },
  ],
} satisfies CardImpl

export const H111_MasterBaker = defineOccupationCard({
  meta: {
    id: "H111_MasterBaker",
    name: "Master Baker",
    deck: "H",
    number: 111,
    category: "FOOD_PROVIDER",
    desc: ["Each time before you use the __Grain Utilization__ action space, you get 1 <GRAIN>. Each time another player bakes Bread, you can also take a __Bake Bread__ action."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})

export const H111_MasterBaker_impl = H111_MasterBaker.impl
