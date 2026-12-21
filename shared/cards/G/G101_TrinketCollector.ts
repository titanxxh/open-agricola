import { defineOccupationCard } from '../card-source'
import { collectCardsAs, getPrintedImprovementVp } from '../helpers/card-type'
import type { CardImpl } from '../registry'

const CARD_ID = 'G101_TrinketCollector'

const cardImpl = {
  effect: {
    id: CARD_ID,
    computeBonusScore: (_state, player) => [
      ...new Set([...collectCardsAs(player, 'major'), ...collectCardsAs(player, 'minor')]),
    ].filter(cardId => getPrintedImprovementVp(cardId) === 0).length,
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G101_TrinketCollector = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Trinket Collector",
    deck: "G",
    number: 101,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, you get 1 <SCORE> for each of your Improvements in play without the <SCORE> symbol."],
    cost: {},
    extraVp: true,
    players: "1+",
  },
  impl: cardImpl,
})

export const G101_TrinketCollector_impl = G101_TrinketCollector.impl
