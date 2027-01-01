import { defineMinorCard } from '../card-source'
import { firstCanalNextToReward } from '../helpers/canal-events'

const CARD_ID = 'W067_FloatingHarvest'

const cardImpl = firstCanalNextToReward(CARD_ID, ({ fruitTrees = [] }) => fruitTrees, { fruit: 1 })

export const W067_FloatingHarvest = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Floating Harvest",
    deck: "W",
    number: 67,
    category: "CROP_PROVIDER",
    desc: ["Once per Round, when you build a Canal next to a Fruit Tree, you immediately get 1 <FRUIT>."],
    cost: { wood: 1 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W067_FloatingHarvest_impl = W067_FloatingHarvest.impl
