import { getPrintedImprovementResourceCost } from '../../../actions/helpers/improvement-helpers'
import { defineOccupationCard } from '../../card-source'
import { gainLeaf } from '../../helpers/pay-gain-node'
import type { CardImpl } from '../../registry'

const CARD_ID = 'CWM017_Engineer'

const cardImpl = {
  listeners: [
    {
      // The first food arrives before the improvement menu, so it can pay for the purchase.
      id: CARD_ID + '-before-improvement',
      cardIds: [CARD_ID],
      actions: ['improvement'],
      phases: ['before'],
      mandatory: true,
      handler: () => ({ flow: gainLeaf(CARD_ID, { food: 1 }), sourceCard: CARD_ID }),
    },
    {
      id: CARD_ID + '-improvement-doable',
      cardIds: [CARD_ID],
      actions: ['improvement'],
      phases: ['isDoable'],
      handler: ({ doable, actionContext }) => {
        if (doable || actionContext?.skipBeforeTriggers === true) return
        return { doable: true }
      },
    },
    {
      // The second food depends on the chosen improvement, so it waits for that improvement's payment.
      id: CARD_ID + '-before-stone-payment',
      cardIds: [CARD_ID],
      actions: ['pay'],
      phases: ['before'],
      mandatory: true,
      handler: ({ actionContext, sourceCard }) => {
        if (actionContext?.improvementKind !== 'major' && actionContext?.improvementKind !== 'minor') return
        if (!sourceCard || getPrintedImprovementResourceCost(sourceCard, 'stone') <= 0) return
        return { flow: gainLeaf(CARD_ID, { food: 1 }), sourceCard: CARD_ID }
      },
    },
  ],
} satisfies CardImpl

export const CWM017_Engineer = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Engineer',
    deck: 'CWM',
    number: 17,
    players: '3+',
    cost: {},
    vp: 0,
    desc: [
      'Whenever you play an improvement, you receive 1 <FOOD> before paying the costs of the improvement. If the improvement has a printed <STONE> cost, you receive 2 <FOOD> instead of 1.',
    ],
    artUrl: '/assets/classic/CWM/CWM017.png',
    implemented: true,
  },
  impl: cardImpl,
})
