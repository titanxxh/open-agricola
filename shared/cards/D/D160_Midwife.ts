import { defineOccupationCard } from '../card-source'
import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import { WISH_CHILDREN_SPACE_IDS } from '../helpers/action-space-categories'
import { gainLeaf } from '../helpers/pay-gain-node'
import { getRoundPersonPlacementOrder } from '../helpers/round-placement'
import type { CardImpl } from '../registry'

const CARD_ID = 'D160_Midwife'
const FAMILY_GROWTH_SPACES = new Set<string>(WISH_CHILDREN_SPACE_IDS)

const listener: CardListenerRegistration = {
  id: 'D160-midwife-opponent-family-growth',
  cardIds: [CARD_ID],
  actions: ['place-farmer'],
  phases: ['after' as ActionHookPhase],
  scope: 'opponent',
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (!FAMILY_GROWTH_SPACES.has(context.space?.id ?? '')) return
    const placements = getRoundPersonPlacementOrder(context.player)
    if (placements.length !== 1) return
    return { flow: gainLeaf(CARD_ID, { grain: 1 }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const D160_Midwife = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Midwife',
    deck: 'D',
    number: 160,
    category: 'CROP_PROVIDER',
    desc: [
        'Each time another player uses the first person they place in a round to take a __Family Growth__ action, you get 1 <GRAIN> from the general supply.',
      ],
    cost: {},
    players: '4+',
  },
  impl: cardImpl,
})

export const D160_Midwife_impl = D160_Midwife.impl
