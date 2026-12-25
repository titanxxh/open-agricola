import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getReapedCropAmount } from '../../actions/helpers/reap-listener'
import { bonusVpLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'G034_CarrotHarvest'

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-vegetables', cardIds: [CARD_ID], actions: ['reap'], phases: ['after'], mandatory: true,
    handler: ctx => getReapedCropAmount(ctx, 'vegetable') >= 2
      ? { sourceCard: CARD_ID, flow: bonusVpLeaf(CARD_ID) } : undefined,
  }],
} satisfies CardImpl

export const G034_CarrotHarvest = defineMinorCard({
  meta: {
    id: "G034_CarrotHarvest",
    name: "Carrot Harvest",
    deck: "G",
    number: 34,
    category: "POINTS_PROVIDER",
    desc: ["Each time you harvest at least 2 <VEGETABLE>, you also get 1 <SCORE>."],
    cost: { stone: 1, clay: 1 },
    vp: 1,
    extraVp: true,
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
    implemented: true,
  },
  presentation: { counters: ['bonusVp'] },
  impl: cardImpl,
})

export const G034_CarrotHarvest_impl = G034_CarrotHarvest.impl
