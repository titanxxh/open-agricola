import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { isResourceMarketSpaceId } from '../helpers/action-space-categories'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'H053_LandingNet'

const listener: CardListenerRegistration = {
  id: 'H053-landing-net-before-reed-bank-or-market',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: 'all',
  handler: ({ state, space }) => {
    if (space?.id === 'reed-bank') return { flow: gainLeaf(CARD_ID, { food: 2 }), sourceCard: CARD_ID }
    if (state.players.length < 3 || !isResourceMarketSpaceId(space?.id)) return
    return { flow: gainLeaf(CARD_ID, { food: 1 }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H053_LandingNet = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Landing Net",
    deck: "H",
    number: 53,
    category: "FOOD_PROVIDER",
    desc: ["Each time you use the __Reed Bank__ or (with 3 or more players) __Resource Market__ action space, you get an additional 2 <FOOD> or 1 <FOOD>, respectively."],
    cost: { reed: 1 },
  },
  impl: cardImpl,
})

export const H053_LandingNet_impl = H053_LandingNet.impl
