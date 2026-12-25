import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { collectCardsAs } from '../helpers/card-type'
import { countOccupations } from '../helpers/prerequisites'
import { isWoodAccumulationSpace } from '../helpers/action-space-categories'
import { getStoredResource } from '../helpers/card-storage'

const CARD_ID = 'H077_FoldingShovel'

const take = () => ({ type: 'leaf' as const, sourceCard: CARD_ID, actionId: 'take-from-card', params: { clay: 1 } })

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (_, p) => {
      const clay = collectCardsAs(p, 'major').length + countOccupations(p)
      if (!clay) return
      return { type: 'seq', children: [
        { type: 'leaf', actionId: 'store-on-card', sourceCard: CARD_ID, params: { clay } }, take(),
      ] }
    },
  },
  listeners: [{
    id: CARD_ID, cardIds: [CARD_ID], actionSpaces: 'all', phases: ['before'], mandatory: true, beforeAdmission: 'triggerOnly',
    handler: ({ player, space }) => {
      if (isWoodAccumulationSpace(space) && getStoredResource(player, CARD_ID, 'clay')) return { sourceCard: CARD_ID, flow: take() }
    },
  }],
} satisfies CardImpl

export const H077_FoldingShovel = defineMinorCard({
  meta: {
    id: "H077_FoldingShovel",
    name: "Folding Shovel",
    deck: "H",
    number: 77,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Immediately place 1 <CLAY> here per Major Improvement and Occupation that you have. Immediately, and each time you use a <WOOD> accumulation space, you get 1 <CLAY> from here."],
    cost: { wood: 1 },
    implemented: true,
  },
  presentation: { counters: ['clay'] },
  impl: cardImpl,
})

export const H077_FoldingShovel_impl = H077_FoldingShovel.impl
