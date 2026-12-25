import { defineMinorCard } from '../card-source'
import { familySize } from '../../domain/player'
import type { CardListenerRegistration } from '../card-listeners'
import type { CardImpl } from '../registry'

const CARD_ID = 'G020_GuestPlow'
const listener: CardListenerRegistration = {
  id: 'G020-guest-plow-before-plowing-space',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: ['farmland', 'cultivation'],
  handler: ({ player }) => {
    if (player.rooms <= familySize(player)) return
    return { flow: { type: 'leaf', actionId: 'plow', optional: true, sourceCard: CARD_ID }, sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G020_GuestPlow = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Guest Plow",
    deck: "G",
    number: 20,
    category: "FARM_PLANNER",
    desc: ["As long as you have more Rooms than People, each time you use the __Farmland__ or __Cultivation__ action space, you can plow 1 additional <FIELD>."],
    cost: { wood: 1 },
  },
  impl: cardImpl,
})

export const G020_GuestPlow_impl = G020_GuestPlow.impl
