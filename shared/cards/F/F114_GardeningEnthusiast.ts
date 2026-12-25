import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { gainLeaf, payLeaf } from '../helpers/pay-gain-node'
import { readCardExtraData } from '../helpers/card-state'

const CARD_ID = 'F114_GardeningEnthusiast'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => gainLeaf(CARD_ID, { grain: 1, vegetable: 1 }),
    beforeEndGameMandatory: true,
    onBeforeEndGame: (_state, player) => {
      const grain = Math.min(player.resources.grain, 1)
      const vegetable = Math.min(player.resources.vegetable, 1)
      return {
        type: 'seq',
        children: [
          ...(grain || vegetable ? [payLeaf({ cardId: CARD_ID, cost: { grain, vegetable } })] : []),
          {
            type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID,
            params: { kind: 'set-extra-data', key: 'missing', value: 2 - grain - vegetable },
          },
        ],
      }
    },
    computeBonusScore: (_state, player) => -(readCardExtraData<number>(player, CARD_ID, 'missing') ?? 0),
  },
} satisfies CardImpl

export const F114_GardeningEnthusiast = defineOccupationCard({
  meta: {
    id: "F114_GardeningEnthusiast",
    name: "Gardening Enthusiast",
    deck: "F",
    number: 114,
    category: "CROP_PROVIDER",
    desc: ["When you play this card, you immediately get 1 <GRAIN> and 1 <VEGETABLE>. Before scoring, you must return those 2 Crops from your supply or get 1 negative <SCORE> per Crop you cannot return."],
    cost: {},
    extraVp: true,
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})

export const F114_GardeningEnthusiast_impl = F114_GardeningEnthusiast.impl
