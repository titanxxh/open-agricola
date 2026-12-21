import { defineOccupationCard } from '../card-source'
import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import type { ActionHookResult } from '../../actions/hooks'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'F144_HarborMaster'

const listener: CardListenerRegistration = {
  id: 'F144-harbor-master-any-fishing',
  cardIds: [CARD_ID],
  actionSpaces: ['fishing'],
  phases: ['before'],
  scope: 'any',
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (context.space?.id !== 'fishing') return
    const ownerId = context.ownerPlayer?.id ?? context.player.id
    const actorId = context.triggerPlayer?.id ?? context.player.id
    const gain = actorId === ownerId ? { reed: 1 } : { reed: 1, food: 1 }
    return { flow: { ...gainLeaf(CARD_ID, gain), targetPlayerId: ownerId }, sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F144_HarborMaster = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Harbor Master",
    deck: "F",
    number: 144,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you use the __Fishing__ accumulation space, you also get 1 <REED>. Each time another player uses it, you get 1 <REED> and 1 <FOOD>."],
    cost: {},
    players: "3+",
  },
  impl: cardImpl,
})

export const F144_HarborMaster_impl = F144_HarborMaster.impl
