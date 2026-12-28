import { defineOccupationCard } from '../card-source'

import { futureMeeplesNode } from '../../actions/effects/internal/future-meeples'
import type { ActionFlow } from '../../contract/types'
import type { CardImpl } from '../registry'

const CARD_ID = 'E139_BunnyBreeder'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => {
      const turnsLeft = 14 - state.round
      if (turnsLeft <= 0) return

      const children: ActionFlow[] = []
      for (let i = 1; i <= turnsLeft; i += 1) {
        children.push(
          futureMeeplesNode({
            cardId: CARD_ID,
            playerId: player.id,
            entries: [{ round: state.round + i, resources: { food: i } }],
          }),
        )
      }
      return {
        type: 'xor',
        optional: true,
        children,
      }
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const E139_BunnyBreeder = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Bunny Breeder',
    deck: 'E',
    number: 139,
    category: 'FOOD_PROVIDER',
    desc: ['Select a future round space, subtract the number of the current round from it, and place this many <FOOD> on that space. At the start of that round, you get the <FOOD>.'],
    players: '3+',
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const E139_BunnyBreeder_impl = E139_BunnyBreeder.impl
