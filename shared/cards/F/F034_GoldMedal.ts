import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { readCardExtraData, writeCardExtraData } from '../helpers/card-state'
import { isFourPointCategory, scoringCategoryOptions } from '../helpers/scoring-categories'

const CARD_ID = 'F034_GoldMedal'

const cardImpl = {
  prerequisiteCheck: (_, state) => !!state && state.round <= 7,
  effect: {
    id: CARD_ID,
    onBuy: state => ({ type: 'leaf', actionId: 'emit-choice', sourceCard: CARD_ID, params: {
      options: scoringCategoryOptions(state),
    } }),
    resolveChoice: (state, player, value) => {
      if (isFourPointCategory(state, value)) writeCardExtraData(player, CARD_ID, 'category', value)
    },
    computeSharedPostScore: (_, owner, summaries) => {
      const category = readCardExtraData<string>(owner, CARD_ID, 'category')
      if (!category) return []
      const scores = summaries.map(({ playerId, categories: entries }) => ({
        playerId,
        value: (entries.find(entry => entry.key === category)?.entries ?? [])
          .reduce((sum, entry) => entry.type === 'quantity' ? sum + entry.score : sum, 0),
      }))
      const best = Math.max(...scores.map(({ value }) => value))
      return scores.flatMap(({ playerId, value }) => value === best ? [{ playerId, score: 2 }] : [])
    },
  },
} satisfies CardImpl

export const F034_GoldMedal = defineMinorCard({
  meta: {
    id: "F034_GoldMedal",
    name: "Gold Medal",
    deck: "F",
    number: 34,
    category: "POINTS_PROVIDER",
    desc: ["When you play this card, choose any scoring category where the maximum is 4 <SCORE>. During scoring, each player with the most <SCORE> in that category gets 2 <SCORE>."],
    cost: {},
    extraVp: true,
    prerequisite: "Play in Round 7 or before",
    implemented: true,
  },
  impl: cardImpl,
})
