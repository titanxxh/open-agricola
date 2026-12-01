import { createEventQuery } from '../../../events/query'
import { defineOccupationCard } from '../../card-source'
import { getStoredResource } from '../../helpers/card-storage'
import { gainLeaf } from '../../helpers/pay-gain-node'
import type { CardImpl } from '../../registry'

const CARD_ID = 'CFL052_Scribbler'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onAllWorkersPlaced: (state) => {
      const used = state.events.some(event => event.type === 'actionSpace.useStarted'
        && event.round === state.round && event.spaceId === 'day-laborer')
      if (!used) return { type: 'leaf', actionId: 'store-on-card', sourceCard: CARD_ID, params: { food: 1 } }
    },
    computeBonusScore: (_state, player) => {
      const food = getStoredResource(player, CARD_ID, 'food')
      return [4, 6, 8, 10].filter(threshold => food >= threshold).length
    },
  },
  listeners: [
    {
      id: CARD_ID + '-day-laborer',
      cardIds: [CARD_ID],
      actionSpaces: ['day-laborer'],
      phases: ['before'],
      scope: 'opponent',
      mandatory: true,
      handler: ({ ownerPlayer, player }) => ({
        flow: {
          type: 'seq',
          children: [
            gainLeaf(CARD_ID, { food: 1 }),
            { type: 'leaf', actionId: 'gain', sourceCard: CARD_ID, params: { food: 1, recipientPlayerId: (ownerPlayer ?? player).id } },
          ],
        },
      }),
    },
    {
      id: CARD_ID + '-occupation-cost',
      cardIds: [CARD_ID],
      actions: ['occupation'],
      phases: ['computeCosts'],
      handler: ({ player }) => {
        const food = getStoredResource(player, CARD_ID, 'food')
        if (!food) return
        return {
          bonuses: [{
            choices: Array.from({ length: food + 1 }, (_, amount) => ({ discount: amount ? { food: amount } : {} })),
            choiceAffectsState: true,
            sources: [CARD_ID],
          }],
        }
      },
    },
    {
      id: CARD_ID + '-spend-food',
      cardIds: [CARD_ID],
      actions: ['pay'],
      phases: ['after'],
      mandatory: true,
      handler: ({ ownActionEvents, actionEvents }) => {
        const payment = createEventQuery(ownActionEvents ?? actionEvents ?? []).find('resource.paid',
          event => event.paymentFor === 'occupation' && event.bonusSources?.includes(CARD_ID) === true)
        const spent = payment?.bonusChoiceIndex?.[CARD_ID]
        if (!spent) return
        return { flow: {
          type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID,
          params: { kind: 'increment-counter', key: 'food', amount: -spent },
        } }
      },
    },
  ],
} satisfies CardImpl

export const CFL052_Scribbler = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Scribbler',
    deck: 'CFL',
    number: 52,
    players: '3+',
    extraVp: true,
    implemented: true,
    artUrl: 'assets/classic/CFL/CFL052.png',
    desc: ['Whenever another player uses __space:day-laborer|Day Laborer__, you both receive 1 additional <FOOD>. In each round that __space:day-laborer|Day Laborer__ is not used, add 1 <FOOD> from the general supply to this card. Whenever you play an Occupation, you may pay any costs using <FOOD> from this card. At the end of the game, you receive 1/2/3/4 bonus <SCORE> for 4/6/8/10+ <FOOD> on this card.'],
  },
  presentation: { counters: ['food'] },
  impl: cardImpl,
})
