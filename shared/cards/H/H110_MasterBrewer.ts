import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'H110_MasterBrewer'

const cardImpl = {} satisfies CardImpl

export const H110_MasterBrewer = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Master Brewer",
    deck: "H",
    number: 110,
    category: "FOOD_PROVIDER",
    desc: ["In the Feeding Phase of each Harvest, you can use this card to turn either exactly 1 <WOOD> into 2 <FOOD> or exactly 1 <GRAIN> into 3 <FOOD>."],
    cost: {},
    players: "1+",
    exchanges: [
      { from: { wood: 1 }, to: { food: 2 }, max: 1, sourceId: CARD_ID, triggers: ['harvest'] },
      { from: { grain: 1 }, to: { food: 3 }, max: 1, sourceId: CARD_ID, triggers: ['harvest'] },
    ],
  },
  impl: cardImpl,
})

export const H110_MasterBrewer_impl = H110_MasterBrewer.impl
