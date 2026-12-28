import { defineMinorCard } from '../card-source'
import { getLogicalFields } from '../helpers/card-field'
import type { CardImpl } from '../registry'
import { getHeldCropCount } from '../card-rule-contributions'

const CARD_ID = 'D031_Storeroom'

const cardImpl = {
  effect: {
  id: CARD_ID,
  computeBonusScore: (_state, player) => {
    const inFields = (crop: 'grain' | 'vegetable') =>
      getLogicalFields(player)
        .flatMap((field) => field.stacks)
        .filter((stack) => stack.kind === crop)
        .reduce((sum, stack) => sum + stack.remaining, 0)
    const grain = player.resources.grain + inFields('grain') + getHeldCropCount(player, 'grain')
    const veg = player.resources.vegetable + inFields('vegetable') + getHeldCropCount(player, 'vegetable')
    const pairs = Math.min(grain, veg)
    return Math.ceil(pairs / 2)
  },
},
  reaches: [] as readonly string[],
} satisfies CardImpl

export const D031_Storeroom = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Storeroom",
    deck: "D",
    number: 31,
    category: "POINTS_PROVIDER",
    desc: [
        'During scoring, you get ½ bonus <SCORE> for each pair of <GRAIN> plus <VEGETABLE> you have (considering all crops in your supply and <FIELD>), rounded up.',
      ],
    cost: { wood: 1, stone: 2 },
    vp: 1,
    extraVp: true,
  },
  impl: cardImpl,
})

export const D031_Storeroom_impl = D031_Storeroom.impl
