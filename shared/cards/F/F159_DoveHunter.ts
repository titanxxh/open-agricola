import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'F159_DoveHunter'

const cardImpl = {} satisfies CardImpl

export const F159_DoveHunter = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Dove Hunter",
    deck: "F",
    number: 159,
    category: "FOOD_PROVIDER",
    desc: ["In the Feeding Phase of each Harvest, you can use this card to turn either exactly 1 <SHEEP> into 4 <FOOD> or exactly 1 <CATTLE> into 6 <FOOD>."],
    cost: {},
    players: "4+",
    exchanges: [
      { from: { sheep: 1 }, to: { food: 4 }, max: 1, sourceId: CARD_ID, triggers: ['harvest'] },
      { from: { cattle: 1 }, to: { food: 6 }, max: 1, sourceId: CARD_ID, triggers: ['harvest'] },
    ],
  },
  impl: cardImpl,
})

export const F159_DoveHunter_impl = F159_DoveHunter.impl
