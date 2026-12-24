import { defineMinorCard } from '../card-source'
import type { ActionFlow } from '../../contract/types'
import type { CardImpl } from '../registry'

const CARD_ID = 'F064_FestivalHall'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onEndHarvestFieldPhase: () => ({
      type: 'xor',
      optional: true,
      children: ['wood', 'clay', 'reed', 'stone'].map((resource): ActionFlow => ({
        type: 'leaf',
        actionId: 'exchange',
        sourceCard: CARD_ID,
        actionContext: {
          directTrade: { from: { grain: 1 }, to: { food: 2, [resource]: 1 }, sourceId: CARD_ID },
        },
      })),
    }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F064_FestivalHall = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Festival Hall",
    deck: "F",
    number: 64,
    category: "FOOD_PROVIDER",
    desc: ["At the end of the Field Phase of each Harvest, you can use this card to exchange exactly 1 <GRAIN> for 1 Building Resource of your choice and 2 <FOOD>."],
    cost: { wood: 1, clay: 1 },
    vp: 1,
    prerequisite: "2 Grain Fields",
  },
  impl: cardImpl,
})

export const F064_FestivalHall_impl = F064_FestivalHall.impl
