import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getHeldCropCount } from '../card-rule-contributions'
import { getStoredResource } from '../helpers/card-storage'

const CARD_ID = 'G048_CoarseGrain'

const cardImpl = {
  prerequisiteCheck: p => p.resources.grain + getHeldCropCount(p, 'grain') > 0,
  effect: {
    id: CARD_ID,
    onBuy: (_, _p, payment) => {
      const index = payment?.originalFeeIndex ?? payment?.feeIndex
      const rate = index === 1 ? { clay: 2 } : { wood: 2 }
      return { type: 'leaf', actionId: 'store-on-card', sourceCard: CARD_ID, params: rate }
    },
  },
  listeners: [{
    id: CARD_ID, cardIds: [CARD_ID], phases: ['computeExchanges'], actions: ['compute-exchanges'],
    handler: ({ extraData, player }) => {
      if (extraData?.window !== 'anytime') return
      const material = (['wood', 'clay'] as const).find(key => getStoredResource(player, CARD_ID, key))
      if (material) return { sourceCard: CARD_ID, extraExchanges: [{
        from: { [material]: 2 }, to: { food: 3 }, triggers: ['anytime'], sourceId: CARD_ID,
      }] }
    },
  }],
} satisfies CardImpl

export const G048_CoarseGrain = defineMinorCard({
  meta: {
    id: "G048_CoarseGrain",
    name: "Coarse Grain",
    deck: "G",
    number: 48,
    category: "FOOD_PROVIDER",
    desc: [
      "Place the paid Resources in the box below – this is your conversion rate (so, either 2 <WOOD> for 3 <FOOD> or 2 <CLAY> for 3 <FOOD>).",
      "At any time:",
      "the paid Resources <ARROW> 3 <FOOD>",
    ],
    altCosts: [{ wood: 2 }, { clay: 2 }],
    vp: 1,
    prerequisite: "1 Grain",
    implemented: true,
  },
  presentation: { counters: ['wood', 'clay'] },
  impl: cardImpl,
})

export const G048_CoarseGrain_impl = G048_CoarseGrain.impl
