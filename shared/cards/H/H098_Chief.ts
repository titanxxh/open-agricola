import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { Resource } from '../../contract/types'
import { collectOccupationActionPaymentOptions } from '../../actions/effects/occupation'
import { payLeaf } from '../helpers/pay-gain-node'
import { getStoneHouseBonusScore } from '../helpers/stone-house-bonus'

const CARD_ID = 'H098_Chief'

const FEE = { food: 2 }

const cardImpl = {
  listeners: [{
    id: CARD_ID, cardIds: [CARD_ID], zones: ['hand'], actions: ['occupation'], phases: ['isDoable'],
    handler: ctx => {
      if (ctx.choice !== CARD_ID) return
      const payable = collectOccupationActionPaymentOptions(
        ctx.state, ctx.player, CARD_ID, (ctx.extraData?.occupationBaseCost ?? {}) as Partial<Resource>,
        ctx.actionCardId, undefined, ctx.actionHooks,
      ).some(option => ctx.player.resources.food - (option.resourcesPaid.food ?? 0) >= FEE.food)
      return payable ? { reserveResources: FEE } : { doable: false }
    },
  }],
  effect: {
    id: CARD_ID,
    onBuy: () => payLeaf({ cardId: CARD_ID, cost: FEE }),
    computeBonusScore: (_, player) => getStoneHouseBonusScore(player, CARD_ID),
  },
} satisfies CardImpl

export const H098_Chief = defineOccupationCard({
  meta: {
    id: "H098_Chief",
    name: "Chief",
    deck: "H",
    number: 98,
    category: "POINTS_PROVIDER",
    desc: ["Immediately pay 2 <FOOD>. During scoring, you get 1 <SCORE> for each <STONE> Room that you have. You can only use one card to get <SCORE> for your Stone House."],
    cost: {},
    extraVp: true,
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})
