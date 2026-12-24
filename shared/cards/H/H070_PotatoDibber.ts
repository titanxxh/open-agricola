import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'H070_PotatoDibber'

const cardImpl = {
  effect: {
    id: CARD_ID,
    modifySowAmount: ({ crop, target }) =>
      crop === 'vegetable' && (target.kind !== 'extra' || target.isField) ? { delta: 1 } : undefined,
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H070_PotatoDibber = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Potato Dibber",
    deck: "H",
    number: 70,
    category: "CROP_PROVIDER",
    desc: ["Each time you sow, place 1 additional <VEGETABLE> in each <VEGETABLE> <FIELD> that you sow."],
    cost: { wood: 1 },
  },
  impl: cardImpl,
})

export const H070_PotatoDibber_impl = H070_PotatoDibber.impl
