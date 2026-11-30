import type { ActionFlow, PlayerState } from '../../../contract/types'
import { isImprovementPledged } from '../../../domain/pledged-improvement'
import { defineOccupationCard } from '../../card-source'
import { getCardDefinitionById, getPrintedImprovementVp } from '../../helpers/card-type'
import { gainLeaf } from '../../helpers/pay-gain-node'
import type { CardImpl } from '../../registry'

const CARD_ID = 'CWM039_Pawnbroker'
const FOOD_PER_POINT = 3

const pledgeableImprovements = (player: PlayerState) =>
  [...new Set([...player.improvements, ...player.minorPlayed])].flatMap((cardId) => {
    const vp = getPrintedImprovementVp(cardId)
    // A card that passes itself on by its own text cannot stay in front of the player.
    if (getCardDefinitionById(cardId)?.passesOnFromPlay === true) return []
    return vp > 0 && !isImprovementPledged(player, cardId) ? [{ cardId, vp }] : []
  })

const pledgeFlow = ({ cardId, vp }: { cardId: string; vp: number }): ActionFlow => ({
  type: 'seq',
  children: [
    {
      type: 'leaf',
      actionId: 'special-effect',
      sourceCard: CARD_ID,
      // The option takes its label from the first leaf of the sequence.
      choiceLabelKey: 'ui.pledgeImprovementOption',
      choiceLabelParams: { card: `{card:${cardId}}`, vp, food: vp * FOOD_PER_POINT },
      params: { kind: 'pledge-improvement', cardId },
    },
    gainLeaf(CARD_ID, { food: vp * FOOD_PER_POINT }),
  ],
})

const cardImpl = {
  listeners: [
    {
      id: CARD_ID + '-pledge',
      cardIds: [CARD_ID],
      actions: ['anytime'],
      phases: ['anytime'],
      preScoring: true,
      handler: ({ player }) => {
        const children = pledgeableImprovements(player).map(pledgeFlow)
        if (children.length === 0) return
        return { flow: children.length === 1 ? children[0]! : { type: 'xor', children }, sourceCard: CARD_ID }
      },
    },
  ],
} satisfies CardImpl

export const CWM039_Pawnbroker = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Pawnbroker',
    deck: 'CWM',
    number: 39,
    players: '1+',
    cost: {},
    vp: 0,
    desc: [
      'At any time, you may convert all the printed <SCORE> (if any) of an improvement in front of you to 3 <FOOD> per point. Afterward, you may not return or remove the improvement and you no longer receive its <SCORE>. If the Pawnbroker gets turned face down or discarded, you still lose the points.',
    ],
    artUrl: '/assets/classic/CWM/CWM039.png',
    implemented: true,
  },
  impl: cardImpl,
})
