import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'G051_Dray'

const materials = ['wood', 'clay', 'reed', 'stone'] as const

const cardImpl = {
  listeners: [{
    id: CARD_ID, cardIds: [CARD_ID], actionSpaces: 'all', phases: ['before'], requiresNewPlacement: true,
    mandatory: true, beforeAdmission: 'triggerOnly',
    handler: ({ space }) => {
      if (!materials.some(key => (space.gainPerRound[key] ?? 0) > 0)) return
      if (Object.values(space.resources).reduce((n, v) => n + v, 0) !== 1) return
      return { sourceCard: CARD_ID, flow: {
        type: 'xor', children: materials.map(key => gainLeaf(CARD_ID, { [key]: 1, food: 1 })),
      } }
    },
  }],
} satisfies CardImpl

export const G051_Dray = defineMinorCard({
  meta: {
    id: "G051_Dray",
    name: "Dray",
    deck: "G",
    number: 51,
    category: "FOOD_PROVIDER",
    desc: ["Each time you place a Person on a Building Resource accumulation space containing only 1 Resource, you get 1 additional Building Resource of your choice and 1 <FOOD>."],
    cost: {},
    vp: 1,
    prerequisite: "3 Occupations",
    occupationPrerequisites: { min: 3 },
    implemented: true,
  },
  impl: cardImpl,
})

export const G051_Dray_impl = G051_Dray.impl
