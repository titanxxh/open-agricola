import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { createEventQuery } from '../../events/query'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'F120_DebrisDealer'

const listener: CardListenerRegistration = {
  id: 'F120-debris-dealer-after-renovation',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['renovate-house'],
  scope: 'any',
  handler: context => {
    const owner = context.ownerPlayer ?? context.player
    const renovation = createEventQuery(context.actionEvents ?? []).filter('farm.renovated')[0]
    if (!renovation) return
    if (renovation.playerId === owner.id) {
      if (renovation.from !== 'clay') return
      return { flow: gainLeaf(CARD_ID, { clay: 2 }), sourceCard: CARD_ID }
    }
    if (owner.houseType === 'wood') return
    return {
      flow: {
        ...gainLeaf(CARD_ID, renovation.from === 'wood' ? { wood: 2 } : { clay: 2 }),
        targetPlayerId: owner.id,
      },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F120_DebrisDealer = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Debris Dealer",
    deck: "F",
    number: 120,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["After you renovate your Clay House, you get 2 <CLAY>. Once you live in a <CLAY> or Stone House, each time another player renovates their Wooden/Clay House, you get 2 <WOOD>/<CLAY>."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const F120_DebrisDealer_impl = F120_DebrisDealer.impl
