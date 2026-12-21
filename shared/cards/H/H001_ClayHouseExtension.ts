import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { buildRoomFarmInteraction } from '../../domain/farmyard-interaction'

const CARD_ID = 'H001_ClayHouseExtension'

const cardImpl = {
  prerequisiteCheck: (player) =>
    player.houseType === 'clay' && buildRoomFarmInteraction(player, 1).maxSelections > 0,
  effect: {
    id: CARD_ID,
    onBuy: () => ({
      type: 'leaf' as const,
      actionId: 'construct',
      sourceCard: CARD_ID,
      actionContext: { maxRooms: 1, exactCost: {}, trueAction: false },
    }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H001_ClayHouseExtension = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Clay House Extension",
    deck: "H",
    number: 1,
    category: "FARM_PLANNER",
    desc: ["Immediately extend your Clay House by 1 Room. (The Room costs you nothing, but you must pay the cost shown on this card.)"],
    cost: { clay: 4, reed: 1 },
    prerequisite: "Clay House",
    passing: true,
  },
  impl: cardImpl,
})

export const H001_ClayHouseExtension_impl = H001_ClayHouseExtension.impl
