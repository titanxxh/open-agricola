import { defineOccupationCard } from '../card-source'
import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import { gainLeaf } from '../helpers/pay-gain-node'
import { getMinorImprovementCard } from '../catalog'
import { getMajorCard } from '../major'
import { isMajorCardId } from '../helpers/card-type'
import type { CardImpl } from '../registry'

const CARD_ID = 'C137_CharcoalBurner'

const hasBakeCapability = (cardId: string): boolean => {
  if (isMajorCardId(cardId)) return getMajorCard(cardId)?.isBaking ?? false
  return getMinorImprovementCard(cardId)?.isBaking ?? false
}

const getBuiltCardId = (choice: string | undefined): string | undefined => {
  if (!choice) return undefined
  return choice.replace(/^major:/, '').replace(/^minor:/, '')
}

const listener: CardListenerRegistration = {
  id: 'C137-charcoal-burner-any-bake-improvement',
  cardIds: [CARD_ID],
  actions: ['improvement'],
  phases: ['after' as ActionHookPhase],
  scope: 'any',
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const builtCardId = getBuiltCardId(context.choice)
    if (!builtCardId) return
    if (!hasBakeCapability(builtCardId)) return
    return { flow: gainLeaf(CARD_ID, { wood: 1, food: 1 }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const C137_CharcoalBurner = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Charcoal Burner',
    deck: 'C',
    number: 137,
    category: 'GOODS_PROVIDER',
    desc: [
        'Each time any player (including you) plays or builds a <BAKE>-improvement, you get 1 <WOOD> and 1 <FOOD>.',
      ],
    cost: {},
    players: '3+',
  },
  impl: cardImpl,
})

export const C137_CharcoalBurner_impl = C137_CharcoalBurner.impl
