import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { ActionFlow } from '../../contract/types'
import { returnableCopies, returnCopyChoices, WELL_IDS } from '../helpers/major-copies'

const CARD_ID = 'G015_UndergroundShed'

const cardImpl = {
  prerequisiteCheck: p => returnableCopies(p, WELL_IDS).length > 0,
  effect: {
    id: CARD_ID,
    onBuy: (_s, p) => {
      const wells = returnableCopies(p, WELL_IDS)
      const options = returnCopyChoices(CARD_ID, wells).map((leaf, i): ActionFlow => ({
        type: 'seq', choiceLabelKey: leaf.choiceLabelKey, choiceLabelParams: leaf.choiceLabelParams,
        children: [
          leaf,
          { type: 'leaf', sourceCard: wells[i]!, actionId: 'special-effect', params: { kind: 'remove-future-meeples' } },
        ],
      }))
      return {
        type: 'seq', children: [
          options.length === 1 ? options[0]! : { type: 'xor', children: options },
          { type: 'leaf', actionId: 'stables', sourceCard: CARD_ID, optional: true, actionContext: { trueAction: false, max: 4, exactCost: { wood: 0, max: 4 } } },
        ],
      }
    },
  },
  reaches: WELL_IDS,
} satisfies CardImpl

export const G015_UndergroundShed = defineMinorCard({
  meta: {
    id: "G015_UndergroundShed",
    name: "Underground Shed",
    deck: "G",
    number: 15,
    category: "FARM_PLANNER",
    desc: ["Immediately return the Well Major Improvement (and any remaining <FOOD> from it). If you do, you can build up to 4 <STABLE> at no cost."],
    cost: { wood: 1 },
    implemented: true,
  },
  impl: cardImpl,
})

export const G015_UndergroundShed_impl = G015_UndergroundShed.impl
