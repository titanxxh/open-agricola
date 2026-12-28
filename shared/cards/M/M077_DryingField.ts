import { defineMinorCard } from '../card-source'
import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import { futureMeeplesNode } from '../../actions/effects/internal/future-meeples'
import type { CardImpl } from '../registry'

const CARD_ID = 'M077_DryingField'

const listener: CardListenerRegistration = {
  id: 'M077-drying-field-before-cut-peat',
  cardIds: [CARD_ID],
  phases: ['before' as ActionHookPhase],
  actions: ['moor-action'],
  mandatory: true,
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (context.moorAction?.actionId !== 'cut-peat') return
    const round = context.state.round + 3
    if (round > 14) return
    return {
      flow: futureMeeplesNode({
        cardId: CARD_ID,
        playerId: context.ownerPlayer?.id ?? context.player.id,
        entries: [{ round, resources: { fuel: 2 } }],
      }),
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const M077_DryingField = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Drying Field",
    deck: "M",
    number: 77,
    category: "GOODS_PROVIDER",
    desc: [
        "Each time you take the __Cut Peat__ special action, add 3 to the current round and place 2 <FUEL> on the corresponding round space. At the start of that round, you get the <FUEL>."
    ],
    cost: {
        "food": 2
    },
    vp: 1,
    implemented: true,
    requiresFarmersOfTheMoor: true,
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const M077_DryingField_impl = M077_DryingField.impl
