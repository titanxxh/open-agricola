import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { returnToSpaceThenGainFlow } from '../helpers/pay-gain-node'

const CARD_ID = 'F160_PearPeeler'

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-buy', cardIds: [CARD_ID], actionSpaces: 'all', phases: ['after'],
    handler: ctx => {
      if (!ctx.space.gainPerRound.wood || !ctx.player.resources.wood) return
      const options = [{ grain: 1 }, { vegetable: 1 }, { grain: 1, vegetable: 1 }]
        .slice(0, ctx.player.resources.wood)
        .map((gain, i) => ({ ...returnToSpaceThenGainFlow({
          cardId: CARD_ID, targetSpaceId: ctx.space.id, cost: { wood: i + 1 }, gain,
        }).flow, optional: false }))
      return { sourceCard: CARD_ID, flow: options.length === 1
        ? { ...options[0]!, optional: true } : { type: 'xor', optional: true, children: options } }
    },
  }],
} satisfies CardImpl

export const F160_PearPeeler = defineOccupationCard({
  meta: {
    id: "F160_PearPeeler",
    name: "Pear Peeler",
    deck: "F",
    number: 160,
    category: "CROP_PROVIDER",
    desc: ["Each time after you use a <WOOD> accumulation space, you can pay 1/2/3 <WOOD> to get 1 <GRAIN>/<VEGETABLE>/both. Place the paid <WOOD> on the accumulation space."],
    cost: {},
    players: "4+",
    implemented: true,
  },
  impl: cardImpl,
})

export const F160_PearPeeler_impl = F160_PearPeeler.impl
