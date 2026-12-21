import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'F035_AppleGarden'

const cardImpl = {
  effect: {
    id: CARD_ID,
    computeBonusScore: (_state, _player, ctx) => {
      const quantity = (key: string) => ctx.categories?.find((category) => category.key === key)?.quantity
      return quantity('grains') === 0 || quantity('vegetables') === 0 ? 2 : 0
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F035_AppleGarden = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Apple Garden",
    deck: "F",
    number: 35,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, if you then have no <GRAIN> or no <VEGETABLE>, you get 2 <SCORE>. (You still get the negative <SCORE> for the missing Good.)"],
    cost: {},
    extraVp: true,
  },
  impl: cardImpl,
})

export const F035_AppleGarden_impl = F035_AppleGarden.impl
