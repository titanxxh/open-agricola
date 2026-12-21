import { defineOccupationCard } from '../card-source'
import { getRenovation } from '../../actions/effects/renovation'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'H128_NewlyRich'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (_state, player) => {
      if (player.rooms !== 2 || !getRenovation(player)) return
      return {
        type: 'seq',
        children: [
          {
            type: 'leaf',
            actionId: 'renovate-house',
            sourceCard: CARD_ID,
            actionContext: { exactCost: {} },
          },
          gainLeaf(CARD_ID, { vegetable: 1 }),
        ],
      }
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H128_NewlyRich = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Newly Rich",
    deck: "H",
    number: 128,
    category: "FARM_PLANNER",
    desc: ["If your House has exactly 2 Rooms, immediately renovate it without paying any Building Resources and get 1 <VEGETABLE>."],
    cost: {},
    players: "3+",
  },
  impl: cardImpl,
})

export const H128_NewlyRich_impl = H128_NewlyRich.impl
