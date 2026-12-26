import type { CardImpl } from '../registry'
import { incCounter, readPrivateCardData, writePrivateCardData } from './card-state'
import { playerHasCardCapability } from './card-type'

export const villageFoolImpl = (cardId: string): CardImpl => ({
  effect: {
    id: cardId,
    onRoundStart: (_state, player) => {
      if (playerHasCardCapability(player, 'preventsHandDiscard')) return
      const hand = [...player.occupationHand, ...player.minorHand].filter(
        (id) => id !== '__test_placeholder__',
      )
      if (!hand.length) return
      writePrivateCardData(player, cardId, 'choices', hand)
      return {
        type: 'leaf',
        actionId: 'emit-choice',
        sourceCard: cardId,
        optional: true,
        params: {
          options: hand.map((id, i) => ({ value: 'store:' + i, labelKey: `cards.${id}.name` })),
        },
      }
    },
    resolveChoice: (_state, player, choice, context) => {
      if (!choice.startsWith('store:') || playerHasCardCapability(player, 'preventsHandDiscard'))
        return
      const id = readPrivateCardData<string[]>(player, cardId, 'choices')?.[
        Number(choice.slice(6))
      ]
      if (!id || (!player.occupationHand.includes(id) && !player.minorHand.includes(id))) return
      const stored = readPrivateCardData<string[]>(player, cardId, 'stored') ?? []
      writePrivateCardData(player, cardId, 'stored', [...stored, id])
      player.occupationHand = player.occupationHand.filter((card) => card !== id)
      player.minorHand = player.minorHand.filter((card) => card !== id)
      incCounter(player, cardId, 'cards', 1)
      context?.emitPrivateEvent?.({
        schemaVersion: 1,
        type: 'private.handChanged',
        recipientPlayerId: player.id,
        cardIds: [id],
        cardType: 'mixed',
        reason: 'card-effect',
        sourceCard: cardId,
      })
    },
    computeBonusScore: (_state, player) => {
      const count = player.cardStates[cardId]?.counters?.cards ?? 0
      return count - [3, 5, 7, 9].filter((n) => n <= count).length
    },
    getStatePresentation: (player) => ({
      counters: { cards: player.cardStates[cardId]?.counters?.cards ?? 0 },
    }),
  },
})
