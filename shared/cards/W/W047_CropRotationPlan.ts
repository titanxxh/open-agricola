import { defineMinorCard } from '../card-source'
import { isFullGrown } from '../../domain/fruit-trees'
import { getLogicalFields } from '../helpers/card-field'
import { bonusVpLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W047_CropRotationPlan'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onStartHarvest: (_state, player) => {
      const grows = (crop: 'grain' | 'vegetable') => getLogicalFields(player).some(({ stacks }) => stacks.some(({ kind }) => kind === crop))
      return (player.fruitTrees ?? []).some(tree => isFullGrown(player, tree)) && grows('grain') && grows('vegetable')
        ? bonusVpLeaf(CARD_ID)
        : undefined
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W047_CropRotationPlan = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Crop Rotation Plan",
    deck: "W",
    number: 47,
    category: "POINTS_PROVIDER",
    desc: ["At the start of each Harvest, if you have a level-4 Fruit Tree, a <VEGETABLE> <FIELD>, and a <GRAIN> <FIELD>, you get 1 <SCORE>."],
    cost: { food: 1 },
    extraVp: true,
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W047_CropRotationPlan_impl = W047_CropRotationPlan.impl
