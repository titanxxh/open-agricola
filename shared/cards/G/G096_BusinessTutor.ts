import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { hasPlayableOccupationChoice } from '../../actions/effects/occupation'
import { improvementAction } from '../../actions/effects/improvement'
import { evaluateWithReservedResources } from '../helpers/reserved-resources'
import { payGainFlow } from '../helpers/pay-gain-node'

const CARD_ID = 'G096_BusinessTutor'

const cardImpl = {
  listeners: [{
    id: CARD_ID, cardIds: [CARD_ID], actions: ['renovate-house'], phases: ['after'],
    handler: ({ player, state, space, actionHooks }) => {
      if (player.houseType === 'clay') {
        const params = { types: ['major', 'minor'] }
        if (!improvementAction.canBeExecutedByPlayer(state, player, { sourceCard: CARD_ID, actionHooks, params })) return
        const buy = { type: 'leaf' as const, sourceCard: CARD_ID, actionId: 'improvement', params, actionContext: { trueAction: false } }
        return { sourceCard: CARD_ID, flow: { type: 'seq', optional: true, children: [buy, { ...buy, optional: true }] } }
      }
      const cost = { food: 1 }
      const params = { exactCost: {} }
      if (player.houseType !== 'stone' || !evaluateWithReservedResources(state, player, cost, (s, p) =>
        hasPlayableOccupationChoice(s, p, space.id, params, actionHooks))) return
      const play = { type: 'leaf' as const, actionId: 'occupation', sourceCard: CARD_ID, params }
      return { sourceCard: CARD_ID, flow: payGainFlow({ cardId: CARD_ID, cost, followUp: [play, { ...play, optional: true }] }) }
    },
  }],
} satisfies CardImpl

export const G096_BusinessTutor = defineOccupationCard({
  meta: {
    id: "G096_BusinessTutor",
    name: "Business Tutor",
    deck: "G",
    number: 96,
    category: "ACTIONS_BOOSTER",
    desc: ["When you renovate to <CLAY>, you can play up to 2 Improvements by paying their costs. When you renovate to <STONE>, you can pay 1 <FOOD> to play up to 2 Occupations."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})

export const G096_BusinessTutor_impl = G096_BusinessTutor.impl
