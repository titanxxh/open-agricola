import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { gainLeaf } from '../helpers/pay-gain-node'
import { readCardExtraData, writeCardExtraData } from '../helpers/card-state'
import { isFourPointCategory, scoringCategoryOptions } from '../helpers/scoring-categories'

const CARD_ID = 'G135_Capitalist'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: s => {
      const wood = [1, 3, 6, 9].filter(n => 14 - s.round >= n).length
      const choose = { type: 'leaf' as const, actionId: 'emit-choice', sourceCard: CARD_ID, params: {
        options: scoringCategoryOptions(s),
      } }
      return wood ? { type: 'seq', children: [gainLeaf(CARD_ID, { wood }), choose] } : choose
    },
    resolveChoice: (s, p, value) => {
      if (isFourPointCategory(s, value)) writeCardExtraData(p, CARD_ID, 'category', value)
    },
    computeSharedPostScore: (_, owner, summaries) => {
      const category = readCardExtraData<string>(owner, CARD_ID, 'category')
      if (!category) return []
      return summaries.map(s => ({ playerId: s.playerId, score: s.categories.find(c => c.key === category)?.total ?? 0 }))
    },
  },
} satisfies CardImpl

export const G135_Capitalist = defineOccupationCard({
  meta: {
    id: "G135_Capitalist",
    name: "Capitalist",
    deck: "G",
    number: 135,
    category: "POINTS_PROVIDER",
    desc: ["If there are 1/3/6/9 complete Rounds left to play, you immediately get 1/2/3/4 <WOOD>. Immediately choose a 4 <SCORE> scoring category in which all players will score double."],
    cost: {},
    extraVp: true,
    players: "3+",
    implemented: true,
  },
  impl: cardImpl,
})

export const G135_Capitalist_impl = G135_Capitalist.impl
