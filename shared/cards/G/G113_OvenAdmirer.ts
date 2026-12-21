import { defineOccupationCard } from '../card-source'
import { animalKeysForState } from '../../contract/animals'
import { STONE_OVEN_IDS } from '../helpers/major-copies'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'G113_OvenAdmirer'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => {
      if (!STONE_OVEN_IDS.some(cardId => player.improvements.includes(cardId))) return
      return {
        type: 'seq',
        children: [
          gainLeaf(CARD_ID, { vegetable: 2 }),
          {
            type: 'xor',
            children: animalKeysForState(state).map(animal => ({
              ...gainLeaf(CARD_ID, { [animal]: 1 }),
              choiceLabelKey: `resources.${animal}`,
            })),
          },
        ],
      }
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G113_OvenAdmirer = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Oven Admirer",
    deck: "G",
    number: 113,
    category: "CROP_PROVIDER",
    desc: ["When you play this card, if you have the Stone Oven Major Improvement, you get 2 <VEGETABLE> and 1 Animal of your choice."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const G113_OvenAdmirer_impl = G113_OvenAdmirer.impl
