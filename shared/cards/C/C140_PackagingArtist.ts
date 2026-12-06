import { defineOccupationCard } from '../card-source'
import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'C140_PackagingArtist'
const computeReplaceListener: CardListenerRegistration = {
  id: 'C140-packaging-artist-replace-minor-improvement',
  cardIds: [CARD_ID],
  phases: ['computeReplace' as ActionHookPhase],
  actions: ['improvement'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (context.trueAction === false) return
    if (context.actionContext?.checkedReplaceAction) return
    return {
      decline: true,
      alternativeFlow: {
        type: 'leaf',
        actionId: 'bake-bread',
        sourceCard: CARD_ID,
      },
      sourceCard: CARD_ID,
    }
  },
}

const isDoableListener: CardListenerRegistration = {
  id: 'C140-packaging-artist-isdoable-minor-improvement',
  cardIds: [CARD_ID],
  phases: ['isDoable' as ActionHookPhase],
  actions: ['improvement'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (context.trueAction === false) return
    if (context.actionContext?.checkedReplaceAction) return
    if (context.doable) return
    return { doable: true }
  },
}

const cardImpl = {
  listeners: [computeReplaceListener, isDoableListener],
  effect: {
    id: CARD_ID,
    onBuy: () => gainLeaf(CARD_ID, { grain: 1 }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const C140_PackagingArtist = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Packaging Artist',
    deck: 'C',
    number: 140,
    category: 'FOOD_PROVIDER',
    desc: [
        'When you play this card, you immediately get 1 <GRAIN>. Each time you get a __Minor Improvement__ action, you can take a __Bake Bread__ action instead.',
      ],
    cost: {},
    players: '3+',
    evenMoreSet: true,
  },
  impl: cardImpl,
})

export const C140_PackagingArtist_impl = C140_PackagingArtist.impl
