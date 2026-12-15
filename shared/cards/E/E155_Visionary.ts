import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import { familySize } from '../../domain/player'

const CARD_ID = 'E155_Visionary'
const isDoableListener: CardListenerRegistration = {
  id: 'E155-visionary-isdoable-family-growth',
  cardIds: [CARD_ID],
  phases: ['isDoable' as ActionHookPhase],
  actions: ['family-growth'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (context.state.round >= 11) return
    const others = context.state.players.filter((p) => p.id !== context.player.id)
    const someoneNotGrown = others.some((p) => familySize(p) === 2)
    if (someoneNotGrown) return { doable: false }
  },
}

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state) => {
      if (state.round <= 4) {
        return {
          type: 'leaf' as const,
          actionId: 'gain',
          sourceCard: CARD_ID,
          params: { stone: 1, vegetable: 1, boar: 2 },
        }
      }
    },
  },
  listeners: [isDoableListener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const E155_Visionary = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Visionary',
    deck: 'E',
    number: 155,
    category: 'GOODS_PROVIDER',
    desc: ['If you play this card in round 4 or before, you get 1 <STONE>, 1 <VEGETABLE>, and 2 <PIG>. You cannot grow your family until round 11, unless all other players already have.'],
    players: '4+',
  },
  impl: cardImpl,
})

export const E155_Visionary_impl = E155_Visionary.impl
