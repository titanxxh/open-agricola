import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { bonusVpLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'G134_Jeweler'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onHarvestFieldPhase: (_state, player) => player.resources.stone < 2 ? undefined : {
      type: 'seq', optional: true,
      children: [
        {
          type: 'leaf', actionId: 'exchange', sourceCard: CARD_ID,
          actionContext: { directTrade: { from: { stone: 2 }, to: { food: 3 }, sourceId: CARD_ID } },
        },
        bonusVpLeaf(CARD_ID),
      ],
    },
  },
} satisfies CardImpl

export const G134_Jeweler = defineOccupationCard({
  meta: {
    id: "G134_Jeweler",
    name: "Jeweler",
    deck: "G",
    number: 134,
    category: "POINTS_PROVIDER",
    desc: ["In the Field Phase of each Harvest, you can use this card to exchange exactly 2 <STONE> for 1 <SCORE> and 3 <FOOD>."],
    cost: {},
    extraVp: true,
    players: "3+",
    implemented: true,
  },
  impl: cardImpl,
})

export const G134_Jeweler_impl = G134_Jeweler.impl
