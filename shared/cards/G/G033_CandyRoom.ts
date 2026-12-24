import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { hasActionSpaceAcquisition } from '../helpers/event-provenance'
import { bonusVpLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'G033_CandyRoom'

const listener: CardListenerRegistration = {
  id: 'G033-candy-room-after-action-space-food',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['collect', 'gain'],
  handler: context => {
    if (!hasActionSpaceAcquisition(context, ['food'])) return
    return { flow: bonusVpLeaf(CARD_ID), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  prerequisiteCheck: player => player.houseType === 'stone',
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G033_CandyRoom = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Candy Room",
    deck: "G",
    number: 33,
    category: "POINTS_PROVIDER",
    desc: ["Each time you get <FOOD> from an action space, you also get 1 <SCORE>."],
    cost: { food: 1 },
    extraVp: true,
    prerequisite: "Stone House",
  },
  impl: cardImpl,
})

export const G033_CandyRoom_impl = G033_CandyRoom.impl
