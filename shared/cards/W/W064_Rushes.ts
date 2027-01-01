import { defineMinorCard } from '../card-source'
import { firstCanalNextToReward } from '../helpers/canal-events'
import { getFarmyardFields } from '../helpers/card-field'

const CARD_ID = 'W064_Rushes'

const cardImpl = firstCanalNextToReward(CARD_ID, getFarmyardFields, { reed: 1 })

export const W064_Rushes = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Rushes",
    deck: "W",
    number: 64,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Once per Round, when you build a Canal next to a <FIELD> tile, you immediately get 1 <REED>."],
    cost: { wood: 1 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W064_Rushes_impl = W064_Rushes.impl
