import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'F080_MountainCave'

const cardImpl = {} satisfies CardImpl

export const F080_MountainCave = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Mountain Cave",
    deck: "F",
    number: 80,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each Harvest, you can use this card to exchange exactly 1 <WOOD> for 1 <STONE>."],
    cost: { food: 1 },
    vp: 1,
    exchanges: [{ from: { wood: 1 }, to: { stone: 1 }, max: 1, triggers: ['harvest'] }],
  },
  impl: cardImpl,
})

export const F080_MountainCave_impl = F080_MountainCave.impl
