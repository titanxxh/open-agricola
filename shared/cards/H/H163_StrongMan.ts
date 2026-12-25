import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { sumActionSpaceMovedToTriggerPlayerFromSpace } from '../helpers/event-provenance'
import { gainLeaf, payGainActionFlow } from '../helpers/pay-gain-node'
import { TRAVELING_PLAYERS_SPACE_IDS } from '../helpers/action-space-categories'

const CARD_ID = 'H163_StrongMan'

const materials = ['wood', 'clay', 'reed', 'stone']
const cardImpl = {
  listeners: [{
    id: CARD_ID + '-buy', cardIds: [CARD_ID], actionSpaces: [...TRAVELING_PLAYERS_SPACE_IDS], phases: ['after'],
    handler: ctx => {
      const food = Math.min(ctx.player.resources.food, sumActionSpaceMovedToTriggerPlayerFromSpace(ctx, 'food'))
      const children = materials.map(key => gainLeaf(CARD_ID, { [key]: 1 }))
      const pairs = food < 1 ? [] : materials.flatMap((key, i) => materials.slice(i + 1).map(other =>
        payGainActionFlow({ cardId: CARD_ID, cost: { food: 1 }, gain: { [key]: 1, [other]: 1 }, choiceLabelKey: 'ui.interactionResourceExchange' })))
      const four = food < 2 ? [] : [payGainActionFlow({
        cardId: CARD_ID, cost: { food: 2 }, gain: { wood: 1, clay: 1, stone: 1, reed: 1 }, choiceLabelKey: 'ui.interactionResourceExchange',
      })]
      return { sourceCard: CARD_ID, flow: { type: 'xor', optional: true, children: [...children, ...pairs, ...four] } }
    },
  }],
} satisfies CardImpl

export const H163_StrongMan = defineOccupationCard({
  meta: {
    id: "H163_StrongMan",
    name: "Strong Man",
    deck: "H",
    number: 163,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you use the __Traveling Players__ accumulation space, you can spend 0/1/2 <FOOD> from that space to buy 1/2/4 different Building Resources."],
    cost: {},
    players: "4+",
    implemented: true,
  },
  impl: cardImpl,
})

export const H163_StrongMan_impl = H163_StrongMan.impl
