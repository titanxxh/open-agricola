import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getStoredResource } from '../helpers/card-storage'
import { payGainActionFlow } from '../helpers/pay-gain-node'

const CARD_ID = 'F010_Grotto'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => ({ type: 'leaf', sourceCard: CARD_ID, actionId: 'store-on-card', params: { clay: 3, stone: 2 } }),
    onReturnHome: (_state, player) => {
      if (player.resources.food < 2) return
      const choices = (['clay', 'stone'] as const)
        .filter(key => getStoredResource(player, CARD_ID, key) > 0)
        .map(key => payGainActionFlow({
          cardId: CARD_ID, cost: { food: 2 }, choiceLabelKey: 'resources.' + key,
          followUp: [{ type: 'leaf', sourceCard: CARD_ID, actionId: 'take-from-card', params: { [key]: 1 } }],
        }))
      if (!choices.length) return
      return choices.length === 1 ? { ...choices[0]!, optional: true } : { type: 'xor', optional: true, children: choices }
    },
    computeExtraRoomCapacity: p => getStoredResource(p, CARD_ID, 'clay') || getStoredResource(p, CARD_ID, 'stone') ? 0 : 1,
  },
} satisfies CardImpl

export const F010_Grotto = defineMinorCard({
  meta: {
    id: "F010_Grotto",
    name: "Grotto",
    deck: "F",
    number: 10,
    category: "FARM_PLANNER",
    desc: ["Place 3 <CLAY> and 2 <STONE> from the general supply on this card. Each Returning Home Phase, you can buy one of these for 2 <FOOD>. Once empty, this card provides Room for 1 Person."],
    cost: {},
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
    implemented: true,
  },
  presentation: { counters: ['clay', 'stone'] },
  impl: cardImpl,
})

export const F010_Grotto_impl = F010_Grotto.impl
