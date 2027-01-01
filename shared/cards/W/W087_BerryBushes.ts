import { defineMinorCard } from '../card-source'
import { isSowExtraClosed, unconditionalSowExtra } from '../helpers/unconditional-sow-extra'
import type { CardImpl } from '../registry'

const CARD_ID = 'W087_BerryBushes'

const cardImpl = {
  effect: {
    id: CARD_ID,
    getRuleContributions: player => isSowExtraClosed(player, CARD_ID) ? undefined : { cropsSownLikeVegetable: ['fruit'] },
  },
  listeners: unconditionalSowExtra(CARD_ID),
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W087_BerryBushes = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Berry Bushes",
    deck: "W",
    number: 87,
    category: "CROP_PROVIDER",
    desc: ["Each time you take an unconditional __Sow__ action, you can plant <FRUIT> as you would <VEGETABLE>."],
    cost: { wood: 1 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W087_BerryBushes_impl = W087_BerryBushes.impl
