import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'H062_RamMill'

const cardImpl = {} satisfies CardImpl

export const H062_RamMill = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Ram Mill",
    deck: "H",
    number: 62,
    category: "FOOD_PROVIDER",
    desc: ["At any time, you can turn <GRAIN> into 2 <FOOD> each."],
    cost: { wood: 1, stone: 1 },
    vp: 2,
    exchanges: [
      { from: { grain: 1 }, to: { food: 2 }, triggers: ['anytime'] },
    ],
  },
  impl: cardImpl,
})

export const H062_RamMill_impl = H062_RamMill.impl
