import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { gainLeaf } from '../helpers/pay-gain-node'
import { getPastureSize } from '../../domain/pasture'
import type { ActionFlow } from '../../contract/types'

const CARD_ID = 'H089_StableProvider'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (_s, p) => {
      const children = p.pastures.filter(pasture => getPastureSize(pasture) === 1).map((): ActionFlow => ({
        type: 'xor', children: [
          { type: 'leaf', actionId: 'stables', sourceCard: CARD_ID, actionContext: { trueAction: false, max: 1, exactCost: { wood: 0, max: 1 } } },
          gainLeaf(CARD_ID, { grain: 1 }),
        ],
      }))
      if (children.length) return { type: 'seq', children }
    },
  },
} satisfies CardImpl

export const H089_StableProvider = defineOccupationCard({
  meta: {
    id: "H089_StableProvider",
    name: "Stable Provider",
    deck: "H",
    number: 89,
    category: "FARM_PLANNER",
    desc: ["When you play this card, for each 1-space Pasture that you have, you immediately get your choice of 1 <GRAIN> or 1 <STABLE> that you must build immediately without paying <WOOD>."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})

export const H089_StableProvider_impl = H089_StableProvider.impl
