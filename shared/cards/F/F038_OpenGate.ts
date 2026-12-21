import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { payGainFlow } from '../helpers/pay-gain-node'

const CARD_ID = 'F038_OpenGate'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onStartHarvestFeedingPhase: () =>
      payGainFlow({ cardId: CARD_ID, cost: { sheep: 1 }, gain: { score: 1 } }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F038_OpenGate = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Open Gate",
    deck: "F",
    number: 38,
    category: "POINTS_PROVIDER",
    desc: ["At the start of the Feeding Phase of each Harvest, you can return 1 <SHEEP> to the general supply to get 1 <SCORE>."],
    cost: { stone: 1 },
    vp: 1,
    extraVp: true,
  },
  impl: cardImpl,
})

export const F038_OpenGate_impl = F038_OpenGate.impl
