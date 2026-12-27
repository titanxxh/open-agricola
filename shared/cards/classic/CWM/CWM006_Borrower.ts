import { defineOccupationCard } from '../../card-source'
import type { CardImpl } from '../../registry'
import { beggingSourceListeners, returnableBegging } from '../../helpers/begging-sources'
import { gainLeaf, payGainActionFlow } from '../../helpers/pay-gain-node'

const CARD_ID = 'CWM006_Borrower'

const cardImpl = {
  effect: { id: CARD_ID, onBuy: () => gainLeaf(CARD_ID, { food: 7, begging: 2 }) },
  listeners: [
    ...beggingSourceListeners(CARD_ID),
    {
      id: CARD_ID + '-repay',
      cardIds: [CARD_ID],
      actions: ['anytime'],
      phases: ['anytime'],
      handler: ({ state, player }) => {
        if (player.resources.food < 3 || returnableBegging(state, player, CARD_ID) < 1) return
        return {
          sourceCard: CARD_ID,
          flow: payGainActionFlow({ cardId: CARD_ID, cost: { food: 3, begging: 1 } }),
        }
      },
    },
  ],
} satisfies CardImpl

export const CWM006_Borrower = defineOccupationCard({
  meta: {
    id: 'CWM006_Borrower',
    name: "Borrower",
    deck: 'CWM',
    number: 6,
    desc: ["Immediately get 7 <FOOD> and 2 begging cards. At any time, you may pay 3 <FOOD> to discard one begging card received from this card or from failing to feed your family."],
    cost: {},
    vp: 0,
    prerequisite: "",
    players: '1+',
    passing: false,
    extraVp: false,
    implemented: true,
    artUrl: '/assets/classic/CWM/CWM006.png',
  },
  impl: cardImpl,
})

export const CWM006_Borrower_impl = CWM006_Borrower.impl
