import { defineMinorCard } from '../card-source'
import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import { offerSowAction } from './moor-sow'
import type { CardImpl } from '../registry'
import { getLogicalFields } from '../helpers/card-field'

const CARD_ID = 'M058_PeatFertilizer'

const listener: CardListenerRegistration = {
  id: 'M058-peat-fertilizer-after-cut-peat',
  cardIds: [CARD_ID],
  phases: ['after' as ActionHookPhase],
  actions: ['moor-action'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (context.moorAction?.actionId !== 'cut-peat') return
    return offerSowAction(context, CARD_ID)
  },
}

const cardImpl = {
  prerequisiteCheck: (player) => getLogicalFields(player).length >= 2,
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const M058_PeatFertilizer = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Peat Fertilizer",
    deck: "M",
    number: 58,
    category: "ACTIONS_BOOSTER",
    desc: [
        "Each time after you take the __Cut Peat__ special action, you can also take a __Sow__ action."
    ],
    cost: {},
    prerequisite: "2 Fields",
    implemented: true,
    requiresFarmersOfTheMoor: true,
  },
  impl: cardImpl,
})

export const M058_PeatFertilizer_impl = M058_PeatFertilizer.impl
