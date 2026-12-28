import { defineMinorCard } from '../card-source'
import { affordableBakeCount, getPlayerBakeRates } from '../helpers/exchange-registry'
import type { ActionFlow } from '../../contract/types'
import type { CardImpl } from '../registry'

const CARD_ID = 'A061_WinnowingFan'

const cardImpl = {
  effect: {
  id: CARD_ID,
  preHarvestGoodsWanted: ['grain'],
  onEndHarvestFieldPhase: (_state, player) => {
    if (player.resources.grain < 1) return

    const bakeRates = getPlayerBakeRates(player)
      .filter(rate => rate.paid.grain === 1 && affordableBakeCount(player, rate) > 0)
      .sort((left, right) => Object.keys(left.paid).length - Object.keys(right.paid).length)
    if (bakeRates.length === 0) return

    const children: ActionFlow[] = []
    const seenFood = new Set<number>()
    for (const rate of bakeRates) {
      const food = Math.floor(rate.rate)
      if (food > 0 && !seenFood.has(food)) {
        seenFood.add(food)
        children.push({
          type: 'seq',
          children: [
            { type: 'leaf', actionId: 'pay', params: rate.paid, sourceCard: CARD_ID },
            { type: 'leaf', actionId: 'gain', params: { food }, sourceCard: CARD_ID },
          ],
        })
      }
    }

    if (children.length === 0) return

    return {
      type: 'xor',
      optional: true,
      children,
    }
  },
},
  reaches: [] as readonly string[],
} satisfies CardImpl

export const A061_WinnowingFan = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Winnowing Fan",
    deck: "A",
    number: 61,
    category: "FOOD_PROVIDER",
    desc: ["After the field phase of each harvest, you can use a <BAKE>-improvement but only to turn exactly 1 <GRAIN> into <FOOD>. (This is not considered a __Bake Bread__ action.)"],
    cost: { reed: 1 },
    prerequisite: "Baking Improvement",
  },
  impl: cardImpl,
})

export const A061_WinnowingFan_impl = A061_WinnowingFan.impl
