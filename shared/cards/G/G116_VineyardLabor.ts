import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { GameState, PlayerState } from '../../contract/types'
import { gainLeaf } from '../helpers/pay-gain-node'
import { evaluateWithGrantedResources } from '../helpers/reserved-resources'
import { sowAction } from '../../actions/effects/sow'

const CARD_ID = 'G116_VineyardLabor'
const GAIN = { wood: 1, food: 1 }

const canSowAfterGain = (state: GameState, player: PlayerState, context: Parameters<typeof sowAction.canBeExecutedByPlayer>[2]) =>
  evaluateWithGrantedResources(state, player, GAIN, (nextState, nextPlayer) =>
    sowAction.canBeExecutedByPlayer(nextState, nextPlayer, context))

const cardImpl = {
  effect: {
    id: CARD_ID,
    getRuleContributions: () => ({ farmyardFieldCrops: ['wood', 'food'] }),
  },
  listeners: [{
    id: CARD_ID + '-sow', cardIds: [CARD_ID], actions: ['sow'], phases: ['before'],
    mandatory: true, requiresTrueAction: true,
    handler: ({ state, player, actionContext, actionHooks }) => canSowAfterGain(state, player, { actionContext, actionHooks })
      ? { sourceCard: CARD_ID, flow: gainLeaf(CARD_ID, GAIN) }
      : undefined,
  }],
} satisfies CardImpl

export const G116_VineyardLabor = defineOccupationCard({
  meta: {
    id: "G116_VineyardLabor",
    name: "Vineyard Labor",
    deck: "G",
    number: 116,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time before you take a __Sow__ action, you get 1 <WOOD> and 1 <FOOD>. You can sow and harvest <WOOD> and <FOOD> as if they were <GRAIN>."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})

export const G116_VineyardLabor_impl = G116_VineyardLabor.impl
