import { defineMinorCard } from '../card-source'
import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import { getCardDefinitionById } from '../helpers/card-type'
import { createEventQuery } from '../../events/query'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'A041_VegetableSlicer'

const listener: CardListenerRegistration = {
  id: 'A41-vegetable-slicer-after-improvement',
  cardIds: [CARD_ID],
  actions: ['improvement'],
  phases: ['after' as ActionHookPhase],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const events = createEventQuery(context.ownActionEvents ?? context.actionEvents ?? [])
    const upgraded = events.has('card.played', event => {
      const returned = event.payment?.returnedCardId
      if (event.cardType !== 'major' || !returned) return false
      return getCardDefinitionById(returned)?.standardCookery === 'fireplace' &&
        getCardDefinitionById(event.cardId)?.standardCookery === 'cooking-hearth'
    })
    if (!upgraded) return
    return {
      flow: gainLeaf(CARD_ID, { wood: 2, vegetable: 1 }),
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const A041_VegetableSlicer = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Vegetable Slicer',
    deck: 'A',
    number: 41,
    category: 'GOODS_PROVIDER',
    desc: ['Each time you upgrade a Fireplace to a Cooking Hearth, you immediately get 2 <WOOD> and 1 <VEGETABLE> (not retroactively).'],
    cost: { wood: 1 },
  },
  impl: cardImpl,
})

export const A041_VegetableSlicer_impl = A041_VegetableSlicer.impl
