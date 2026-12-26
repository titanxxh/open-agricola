import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'H158_Basketmaker'

const cardImpl = {} satisfies CardImpl

export const H158_Basketmaker = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Basketmaker",
    deck: "H",
    number: 158,
    category: "FOOD_PROVIDER",
    desc: ["Each Harvest, you can use this card to turn exactly 1 <REED> into 3 <FOOD>. For other cards, it is considered a Basketmaker's Workshop Major Improvement."],
    cost: {},
    players: "4+",
    basketmakerIdentity: true,
    alsoCountsAs: ['major'],
    exchanges: [{ from: { reed: 1 }, to: { food: 3 }, max: 1, triggers: ['harvest'] }],
  },
  impl: cardImpl,
})

export const H158_Basketmaker_impl = H158_Basketmaker.impl
