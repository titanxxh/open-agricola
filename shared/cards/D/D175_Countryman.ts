import { defineOccupationCard } from '../card-source'
import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import { buildSowFarmInteraction, getPermittedExtraSowableFields } from '../../domain/farmyard-interaction'
import { getLogicalFields } from '../helpers/card-field'
import { isActionSpaceRenovation } from '../helpers/renovation-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'D175_Countryman'

const listener: CardListenerRegistration = {
  id: 'D175-countryman-after-action-space-renovation',
  cardIds: [CARD_ID],
  actions: ['renovate-house'],
  phases: ['after' as ActionHookPhase],
  scope: 'any',
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const owner = context.ownerPlayer
    if (!owner || !isActionSpaceRenovation(context)) return
    const fieldCards = new Set(getLogicalFields(owner).filter(f => f.kind === 'card').map(f => f.sourceCard))
    const excludedFields = getPermittedExtraSowableFields(owner)
      .filter(extra => !extra.isField && !fieldCards.has(extra.sourceCard))
      .map(extra => extra.tile)
    const actionContext = { minSelections: 1, maxSelections: 1, trueAction: false, excludedFields, autoResolveSingleSelection: true }
    const farm = buildSowFarmInteraction(owner, actionContext)
    if (farm.farmType !== 'sow' || farm.selectableFields.length === 0) return
    return {
      flow: {
        type: 'leaf',
        actionId: 'sow',
        sourceCard: CARD_ID,
        optional: true,
        targetPlayerId: owner.id,
        actionContext,
      },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const D175_Countryman = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Countryman',
    deck: 'D',
    number: 175,
    category: 'CROP_PROVIDER',
    desc: ['Each time any player (including you) takes a __Renovation__ action on an action space, you can sow crops in exactly 1 <FIELD>.'],
    cost: {},
    players: '5+',
  },
  impl: cardImpl,
})

export const D175_Countryman_impl = D175_Countryman.impl
