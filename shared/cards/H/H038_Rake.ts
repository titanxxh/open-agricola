import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getLogicalFields } from '../helpers/card-field'
import { getPlayedCardDefinitions } from '../helpers/card-type'

const CARD_ID = 'H038_Rake'

const cardImpl = {
  effect: {
    id: CARD_ID,
    computeBonusScore: (_state, player) => {
      const hasFieldCard = getPlayedCardDefinitions(player).some(card => card.isField === true || card.providesField === true)
      return getLogicalFields(player).length >= (hasFieldCard ? 6 : 5) ? 2 : 0
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H038_Rake = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Rake",
    deck: "H",
    number: 38,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, if you have at least 5 <FIELD> tiles, you get 2 <SCORE>. If you have a card in play that provides <FIELD> tiles, you need at least 6 <FIELD> tiles for this."],
    cost: { wood: 1 },
    extraVp: true,
  },
  impl: cardImpl,
})

export const H038_Rake_impl = H038_Rake.impl
