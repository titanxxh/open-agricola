import { defineMinorCard } from '../card-source'
import { gainLeaf } from '../helpers/pay-gain-node'
import { isCardFlagged } from '../helpers/card-state'

const CARD_ID = 'G053_IceCooler'

export const G053_IceCooler = defineMinorCard({
  meta: {
    id: "G053_IceCooler",
    name: "Ice Cooler",
    deck: "G",
    number: 53,
    category: "FOOD_PROVIDER",
    desc: ["When you play this card, you immediately get 3 <FOOD>. The next player to renovate to <STONE> that has not yet done so gets 2 <SCORE>."],
    cost: { clay: 1 },
    extraVp: true,
    prerequisite: "Wooden House",
    implemented: true,
  },
  impl: {
    prerequisiteCheck: player => player.houseType === 'wood',
    effect: { id: CARD_ID, onBuy: () => gainLeaf(CARD_ID, { food: 3 }) },
    listeners: [
      {
        id: CARD_ID,
        cardIds: [CARD_ID],
        scope: 'any',
        actions: ['renovate-house'],
        phases: ['after'],
        mandatory: true,
        handler: ({ ownerPlayer, player, triggerPlayer }) => {
          const actor = triggerPlayer ?? player
          if (actor.houseType !== 'stone' || isCardFlagged(ownerPlayer ?? player, CARD_ID)) return
          return {
            flow: {
              type: 'seq',
              children: [
                {
                  type: 'leaf',
                  actionId: 'special-effect',
                  sourceCard: CARD_ID,
                  params: { kind: 'set-flag', flag: true },
                },
                {
                  type: 'leaf',
                  actionId: 'bonus-vp',
                  actionContext: { targetPlayerId: actor.id },
                  sourceCard: CARD_ID,
                  params: { amount: 2 },
                },
              ],
            },
          }
        },
      },
    ],
  },
})
