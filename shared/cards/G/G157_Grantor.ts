import { defineOccupationCard } from '../card-source'
import { gainLeaf } from '../helpers/pay-gain-node'
import { collectCardsAs } from '../helpers/card-type'
import type { CardImpl } from '../registry'

const CARD_ID = 'G157_Grantor'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (_state, player) => {
      const others = collectCardsAs(player, 'occupation').filter(cardId => cardId !== CARD_ID).length
        + player.extraOccupationsFromCards.length
      const counted = Math.min(4, others)
      if (counted <= 0) return
      return gainLeaf(CARD_ID, { food: 2 * counted })
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G157_Grantor = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Grantor",
    deck: "G",
    number: 157,
    category: "FOOD_PROVIDER",
    desc: ["When you play this card, you immediately get 2 <FOOD> for each of your other Occupations in play, up to 4 Occupations."],
    cost: {},
    players: "4+",
  },
  impl: cardImpl,
})

export const G157_Grantor_impl = G157_Grantor.impl
