import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { isCardFlagged } from '../helpers/card-state'
import { gainLeaf, payGainActionFlow } from '../helpers/pay-gain-node'

const CARD_ID = 'G055_Aquavit'

const cardImpl = {
  effect: { id: CARD_ID, onBuy: () => gainLeaf(CARD_ID, { food: 4, begging: 1 }) },
  listeners: [{
    id: CARD_ID, cardIds: [CARD_ID], actions: ['anytime'], phases: ['anytime'],
    handler: ({ player }) => {
      if (isCardFlagged(player, CARD_ID) || player.resources.food < 3 || player.resources.begging < 1) return
      return { sourceCard: CARD_ID, flow: payGainActionFlow({
        cardId: CARD_ID, cost: { food: 3, begging: 1 },
        followUp: [{ type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'set-flag', flag: true } }],
      }) }
    },
  }],
} satisfies CardImpl

export const G055_Aquavit = defineMinorCard({
  meta: {
    id: "G055_Aquavit",
    name: "Aquavit",
    deck: "G",
    number: 55,
    category: "FOOD_PROVIDER",
    desc: ["When you play this card, you immediately get 4 <FOOD> and 1 Begging token. At any time, you can pay 3 <FOOD> to return that Begging token."],
    cost: {},
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
    implemented: true,
  },
  impl: cardImpl,
})
