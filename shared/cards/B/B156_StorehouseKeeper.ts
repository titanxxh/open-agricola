import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import type { ActionHookResult } from '../../actions/hooks'
import { RESOURCE_MARKET_SPACE_IDS } from '../helpers/action-space-categories'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'B156_StorehouseKeeper'

const listener: CardListenerRegistration = {
  id: 'B156-storehouse-keeper-before-place-farmer',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: [...RESOURCE_MARKET_SPACE_IDS],
  handler: (): ActionHookResult => ({
    flow: {
      type: 'xor',
      children: [
        gainLeaf(CARD_ID, { clay: 1 }),
        gainLeaf(CARD_ID, { grain: 1 }),
      ],
    },
    sourceCard: CARD_ID,
  }),
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const B156_StorehouseKeeper = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Storehouse Keeper',
    deck: 'B',
    number: 156,
    category: 'GOODS_PROVIDER',
    desc: [
        'Each time you use the __Resource Market__ action space, you also get your choice of 1 <CLAY> or 1 <GRAIN>.',
      ],
    cost: {},
    players: '4+',
  },
  impl: cardImpl,
})

export const B156_StorehouseKeeper_impl = B156_StorehouseKeeper.impl
