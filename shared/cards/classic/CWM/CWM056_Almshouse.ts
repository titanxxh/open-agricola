import { defineMinorCard } from '../../card-source'
import type { CardImpl } from '../../registry'
import { beggingSourceListeners, returnableBegging } from '../../helpers/begging-sources'
import { payGainFlow } from '../../helpers/pay-gain-node'

const CARD_ID = 'CWM056_Almshouse'

const cardImpl = {
  listeners: beggingSourceListeners(CARD_ID),
  effect: {
    id: CARD_ID,
    onEndHarvestFeedingPhase: (state, player) =>
      returnableBegging(state, player, CARD_ID) > 0
        ? payGainFlow({ cardId: CARD_ID, cost: { begging: 1 } })
        : undefined,
  },
} satisfies CardImpl

export const CWM056_Almshouse = defineMinorCard({
  meta: {
    id: 'CWM056_Almshouse',
    name: "Almshouse",
    deck: 'CWM',
    number: 56,
    desc: ["After each harvest feeding phase, you may discard 1 begging card received in any harvest for failing to feed your family."],
    cost: {
      reed: 1,
    },
    vp: 0,
    prerequisite: "",
    passing: false,
    extraVp: false,
    implemented: true,
    artUrl: '/assets/classic/CWM/CWM056.png',
  },
  impl: cardImpl,
})

export const CWM056_Almshouse_impl = CWM056_Almshouse.impl
