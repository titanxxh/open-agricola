import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookResult } from '../../actions/hooks'
import { returnToSpaceThenGainFlow } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'C102_TreeGuard'
const listener: CardListenerRegistration = {
  id: 'C102-tree-guard-after-collect',
  cardIds: [CARD_ID],
  phases: ['after'],
  actionSpaces: 'all',
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const gainPerRound = context.space?.gainPerRound ?? {}
    if ((gainPerRound.wood ?? 0) <= 0) return
    return returnToSpaceThenGainFlow({
      cardId: CARD_ID,
      targetSpaceId: context.space.id,
      cost: { wood: 4 },
      gain: { stone: 2, clay: 1, reed: 1, grain: 1 },
    })
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const C102_TreeGuard = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Tree Guard',
    deck: 'C',
    number: 102,
    category: 'GOODS_PROVIDER',
    desc: [
        'Each time after you use a <WOOD> accumulation space, you can place 4 <WOOD> from your supply on that space to get 2 <STONE>, 1 <CLAY>, 1 <REED>, and 1 <GRAIN>.',
      ],
    cost: {},
    players: '1+',
  },
  impl: cardImpl,
})

export const C102_TreeGuard_impl = C102_TreeGuard.impl
