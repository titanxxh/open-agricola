import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookResult } from '../../actions/hooks'
import type { ActionFlow } from '../../contract/types'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'E105_Pioneer'

const buildPioneerChoiceFlow = (): ActionFlow => ({
  type: 'xor',
  children: [
    gainLeaf(CARD_ID, { wood: 1, food: 1 }),
    gainLeaf(CARD_ID, { clay: 1, food: 1 }),
    gainLeaf(CARD_ID, { reed: 1, food: 1 }),
    gainLeaf(CARD_ID, { stone: 1, food: 1 }),
  ],
})

export const getMostRecentlyRevealedSpaceId = (state: { round: number; roundActionOrder: (string | null)[] }): string | null => {
  if (state.round < 1 || state.round > 14) return null
  return state.roundActionOrder[state.round - 1] ?? null
}

const beforePlaceFarmerListener: CardListenerRegistration = {
  id: 'E105-pioneer-before-place-farmer',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: 'all',
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const lastRevealedId = getMostRecentlyRevealedSpaceId(context.state)
    if (!lastRevealedId) return
    if (context.space?.id !== lastRevealedId) return
    return {
      flow: buildPioneerChoiceFlow(),
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [beforePlaceFarmerListener],
  effect: {
  id: CARD_ID,
  onBuy: () => {
    return buildPioneerChoiceFlow()
  },
},
  reaches: [] as readonly string[],
} satisfies CardImpl

export const E105_Pioneer = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Pioneer',
    deck: 'E',
    number: 105,
    category: 'GOODS_PROVIDER',
    desc: [
        'When you play this card and each time before you use the most recent action space card, you get 1 building resource of your choice and 1 <FOOD>.',
      ],
    cost: {},
    players: '1+',
  },
  impl: cardImpl,
})

export const E105_Pioneer_impl = E105_Pioneer.impl
