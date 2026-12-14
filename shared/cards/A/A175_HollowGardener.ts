import { defineOccupationCard } from '../card-source'
import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import { isHollowSpaceId } from '../helpers/action-space-categories'
import { getAccumulationCollection } from '../helpers/event-provenance'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'A175_HollowGardener'
const listener: CardListenerRegistration = {
  id: 'A175-hollow-gardener-after-hollow-collect',
  cardIds: [CARD_ID],
  actions: ['collect'],
  phases: ['after' as ActionHookPhase],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const collection = getAccumulationCollection(context)
    if (!collection || !isHollowSpaceId(collection.space.id)) return
    const clay = collection.resources.clay ?? 0
    if (clay < 3) return
    return { flow: gainLeaf(CARD_ID, clay >= 6 ? { vegetable: 1 } : { grain: 1 }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const A175_HollowGardener = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Hollow Gardener',
    deck: 'A',
    number: 175,
    category: 'CROP_PROVIDER',
    desc: ['Each time you take at least 3 <CLAY> from the "Hollow" accumulation space, you also get 1 <GRAIN>. If you take at least 6 <CLAY> from it, you also get 1 <VEGETABLE> (instead of <GRAIN>).'],
    cost: {},
    players: '5+',
  },
  impl: cardImpl,
})

export const A175_HollowGardener_impl = A175_HollowGardener.impl
