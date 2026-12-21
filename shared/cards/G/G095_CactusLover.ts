import { defineOccupationCard } from '../card-source'
import type { ActionFlow } from '../../contract/types'
import { getStableCountForCards } from '../../domain/stables'
import type { CardImpl } from '../registry'

const CARD_ID = 'G095_CactusLover'

const improvementLeaf = (): ActionFlow => ({
  type: 'leaf',
  actionId: 'improvement',
  optional: true,
  sourceCard: CARD_ID,
  actionContext: { trueAction: false },
  params: { types: ['major', 'minor'] },
})

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (_state, player) => {
      const stables = getStableCountForCards(player)
      if (stables <= 0) return
      if (stables === 1) return improvementLeaf()
      return { type: 'seq', children: Array.from({ length: stables }, improvementLeaf) }
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G095_CactusLover = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Cactus Lover",
    deck: "G",
    number: 95,
    category: "ACTIONS_BOOSTER",
    desc: ["When you play this card, for each <STABLE> on your Farmyard board, you can immediately build 1 Major or 1 Minor Improvement by paying its cost."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const G095_CactusLover_impl = G095_CactusLover.impl
