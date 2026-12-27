import { definePlayerActionCard } from '../card-source'
import { createPlayerActionSpaces, definePlayerActionSpaceFlow, registerPlayerActionSpace } from '../player-action-space'
import { hasPlayableOccupationChoice } from '../../actions/effects/occupation'
import { registerOccupationFees } from '../../actions/helpers/occupation-fees'
import { sumActualPaidResource } from '../helpers/event-provenance'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'F023_PrivateSchool'
const PAYABLE = ['food', 'wood', 'clay', 'reed', 'stone'] as const

registerOccupationFees(CARD_ID, player => [player.minorPlayed.includes(CARD_ID) ? 0 : 1])

registerPlayerActionSpace({
  cardId: CARD_ID,
  access: 'all',
  createDefinition: ownerId => definePlayerActionSpaceFlow({
    id: CARD_ID,
    nameKey: `cards.${CARD_ID}.name`,
    descriptionKey: `cardFaces.${CARD_ID}.description`,
    canBeExecutedByPlayer: (state, player, context) =>
      hasPlayableOccupationChoice(state, player, CARD_ID, undefined, context?.actionHooks),
    flowFactory: ({ player }) => ({
      type: 'leaf', actionId: 'occupation', sourceCard: CARD_ID,
      ...(player.id !== ownerId ? { actionContext: { feeRecipientId: ownerId } } : {}),
    }),
  }),
})

const cardImpl = {
  listeners: [{
    id: `${CARD_ID}-fee`, cardIds: [CARD_ID], actions: ['pay'], phases: ['after'], scope: 'opponent', mandatory: true,
    handler: ({ actionContext, actionEvents, ownerPlayer }) => {
      if (!ownerPlayer || actionContext?.feeRecipientId !== ownerPlayer.id) return
      const fee = Object.fromEntries(PAYABLE.flatMap(resource => {
        const amount = sumActualPaidResource(actionEvents, resource, event => event.paymentFor === 'occupation')
        return amount > 0 ? [[resource, amount]] : []
      }))
      if (Object.keys(fee).length > 0) return { sourceCard: CARD_ID, flow: gainLeaf(CARD_ID, fee) }
    },
  }],
  effect: {
    id: CARD_ID,
    onBuy: state => {
      const space = createPlayerActionSpaces(state).find(entry => entry.id === CARD_ID)
      if (space && !state.actionSpaces.some(entry => entry.id === CARD_ID)) state.actionSpaces.push(space)
    },
  },
} satisfies CardImpl

export const F023_PrivateSchool = definePlayerActionCard({
  meta: {
    id: CARD_ID,
    name: "Private School",
    deck: "F",
    number: 23,
    playerActionCardType: 'minor',
    category: "ACTIONS_BOOSTER",
    desc: ["This card is a __Lessons__ action space for all. A player who uses it must pay you 1 <FOOD> as the Occupation cost. You pay nothing to use it."],
    altCosts: [{ wood: 3 }, { clay: 3 }],
    vp: 1,
  },
  impl: cardImpl,
})

export const F023_PrivateSchool_impl = F023_PrivateSchool.impl
