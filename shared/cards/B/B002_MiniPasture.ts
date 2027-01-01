import { defineMinorCard } from '../card-source'
import { ONE_SPACE_FREE_FENCE_POLICY, canFenceOneNewSpace } from '../helpers/one-space-fence'
import type { CardImpl } from '../registry'

const CARD_ID = 'B002_MiniPasture'

const cardImpl = {
  prerequisiteCheck: (player, state) => state !== undefined && canFenceOneNewSpace(state, player),
  effect: {
    id: CARD_ID,
    purchaseFence: (player) => ({ player, actionContext: { fencePolicy: ONE_SPACE_FREE_FENCE_POLICY } }),
    onBuy: (_state, _player, _payment, ctx) => ({
      type: 'leaf' as const,
      actionId: 'fence',
      sourceCard: CARD_ID,
      actionContext: { fencePolicy: ONE_SPACE_FREE_FENCE_POLICY, preparedFence: ctx?.preparedFence },
    }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const B002_MiniPasture = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Mini Pasture",
    deck: "B",
    number: 2,
    category: "FARM_PLANNER",
    desc: ["Immediately <FENCE> a farmyard space, without paying <WOOD> for the <FENCE>. (If you already have pastures, the new one must be adjacent to an existing one.)"],
    cost: { food: 2 },
    passing: true,
  },
  impl: cardImpl,
})

export const B002_MiniPasture_impl = B002_MiniPasture.impl
