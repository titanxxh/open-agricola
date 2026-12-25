import { defineMinorCard } from '../card-source'
import { ONE_SPACE_FREE_FENCE_POLICY, canFenceOneNewSpace } from '../helpers/one-space-fence'
import type { CardImpl } from '../registry'

const CARD_ID = 'F015_EncirclingWall'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => {
      if (!canFenceOneNewSpace(state, player)) return
      return {
        type: 'leaf',
        actionId: 'fence',
        sourceCard: CARD_ID,
        optional: true,
        actionContext: { trueAction: false, fencePolicy: ONE_SPACE_FREE_FENCE_POLICY },
      }
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F015_EncirclingWall = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Encircling Wall",
    deck: "F",
    number: 15,
    category: "FARM_PLANNER",
    desc: ["When you play this card, you can immediately <FENCE> 1 space on your Farmyard board without paying <WOOD> for the <FENCE>."],
    cost: { stone: 4 },
    vp: 2,
  },
  impl: cardImpl,
})

export const F015_EncirclingWall_impl = F015_EncirclingWall.impl
