import { defineOccupationCard } from '../../card-source'
import { getStoredResource } from '../../helpers/card-storage'
import { gainLeaf } from '../../helpers/pay-gain-node'
import { readRoundRecord, spaceUseRecordListener } from '../../helpers/round-record'
import type { CardImpl } from '../../registry'

const CARD_ID = 'CFL052_Scribbler'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onRoundEnd: (state) => {
      if (!readRoundRecord(state, CARD_ID)) return { type: 'leaf', actionId: 'store-on-card', sourceCard: CARD_ID, params: { food: 1 } }
    },
    computeBonusScore: (_state, player) => {
      const food = getStoredResource(player, CARD_ID, 'food')
      return [4, 6, 8, 10].filter(threshold => food >= threshold).length
    },
  },
  listeners: [
    spaceUseRecordListener<true>({
      cardId: CARD_ID,
      actionSpaces: ['day-laborer'],
      record: used => used ? undefined : true,
    }),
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
          paymentResourceProviders: [{
            key: `${CARD_ID}:food`,
            sourceCard: CARD_ID,
            available: food,
            covers: [{ resource: 'food', costAmount: 1, paymentAmount: 1 }],
            consume: { type: 'cardCounter', playerId: player.id, cardId: CARD_ID, resource: 'food' },
          }],
        }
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
