import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { payGainNode } from '../helpers/pay-gain-node'
import { getCardDefinitionById } from '../helpers/card-type'
import { parseImprovementChoice } from '../../actions/helpers/improvement-helpers'

const CARD_ID = 'G068_Bounty'

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-bonus', cardIds: [CARD_ID], actions: ['occupation', 'improvement'], phases: ['after'],
    handler: ({ choice, actionId, player }) => {
      if (!choice || !player.resources.food) return
      const card = actionId === 'occupation' ? choice : parseImprovementChoice(choice).id
      if (getCardDefinitionById(card)?.extraVp)
        return payGainNode({ cardId: CARD_ID, cost: { food: 1 }, gain: { vegetable: 1 } })
    },
  }],
} satisfies CardImpl

export const G068_Bounty = defineMinorCard({
  meta: {
    id: "G068_Bounty",
    name: "Bounty",
    deck: "G",
    number: 68,
    category: "CROP_PROVIDER",
    desc: ["Each time you play a card with a bonus <SCORE> symbol, you can buy 1 <VEGETABLE> for 1 <FOOD>."],
    cost: { wood: 2 },
    vp: 1,
    implemented: true,
  },
  impl: cardImpl,
})

export const G068_Bounty_impl = G068_Bounty.impl
