import { defineOccupationCard } from '../card-source'
import { registerHarvestFeedingRequirementModifier } from '../../actions/helpers/harvest-feeding-requirement'
import type { CardImpl } from '../registry'

const CARD_ID = 'H106_Cook'
registerHarvestFeedingRequirementModifier(CARD_ID, ({ state, familySize, newbornCount }) => {
  const foodPerAdult = state.players.length === 1 ? 3 : 2
  return -Math.max(0, familySize - newbornCount - 2) * (foodPerAdult - 1)
})

const cardImpl = {
  effect: {
    id: CARD_ID,
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H106_Cook = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Cook",
    deck: "H",
    number: 106,
    category: "FOOD_PROVIDER",
    desc: ["In the Feeding Phase of each Harvest, only two of your People require 2 <FOOD> each; each other Person only requires 1 <FOOD>."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const H106_Cook_impl = H106_Cook.impl
