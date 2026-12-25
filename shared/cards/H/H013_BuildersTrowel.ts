import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import type { CardImpl } from '../registry'

const CARD_ID = 'H013_BuildersTrowel'
const listener: CardListenerRegistration = {
  id: 'H013-builders-trowel-renovate',
  cardIds: [CARD_ID],
  phases: ['anytime'],
  actions: ['anytime'],
  preScoring: true,
  handler: ({ player }) => {
    if (player.houseType !== 'wood') return
    return {
      flow: { type: 'leaf', actionId: 'renovate-house', sourceCard: CARD_ID, params: { selectedOption: 'clay' } },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H013_BuildersTrowel = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Builder's Trowel",
    deck: "H",
    number: 13,
    category: "FARM_PLANNER",
    desc: ["At any time, you can renovate your Wooden House to <CLAY> without placing a Person. If you do, you must pay the renovation cost."],
    cost: { wood: 1 },
  },
  impl: cardImpl,
})

export const H013_BuildersTrowel_impl = H013_BuildersTrowel.impl
