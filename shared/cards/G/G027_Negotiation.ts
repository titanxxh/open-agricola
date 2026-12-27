import { defineMinorCard } from '../card-source'
import { createEventQuery } from '../../events/query'
import { collectCardsAs, isMajorCardId } from '../helpers/card-type'
import { isCardFlagged } from '../helpers/card-state'
import { isImprovementPledged } from '../../domain/pledged-improvement'
import type { CardImpl } from '../registry'

const CARD_ID = 'G027_Negotiation'

const cardImpl = {
  listeners: [
    {
      id: CARD_ID, cardIds: [CARD_ID], actions: ['improvement'], phases: ['computeCosts'],
      handler: ({ player, cardId }) => {
        if (!cardId || !isMajorCardId(cardId) || isCardFlagged(player, CARD_ID)) return
        const cardIds = collectCardsAs(player, 'major').filter(id => !isImprovementPledged(player, id))
        if (cardIds.length) return { returnInstead: { sourceCard: CARD_ID, cardIds } }
      },
    },
    {
      id: `${CARD_ID}-used`, cardIds: [CARD_ID], actions: ['pay'], phases: ['immediatelyAfter'], mandatory: true,
      handler: ({ actionEvents }) => createEventQuery(actionEvents ?? []).filter('resource.paid')
        .some(event => event.returnedCardId && event.bonusSources?.includes(CARD_ID))
        ? { sourceCard: CARD_ID, flow: { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'set-flag', flag: true } } }
        : undefined,
    },
  ],
} satisfies CardImpl

export const G027_Negotiation = defineMinorCard({
  meta: {
    id: "G027_Negotiation",
    name: "Negotiation",
    deck: "G",
    number: 27,
    category: "ACTIONS_BOOSTER",
    desc: ["Once this game, when you build a Major Improvement, you can return any Major Improvement that you have instead of paying the cost of the new Improvement."],
    cost: { stone: 1 },
    implemented: true,
  },
  impl: cardImpl,
})
