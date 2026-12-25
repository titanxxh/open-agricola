import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import type { CardImpl } from '../registry'

const CARD_ID = 'F049_SwimmingStudio'
const listener: CardListenerRegistration = {
  id: 'F049-swimming-studio-before-fishing',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: ['fishing'],
  handler: ({ player }) => {
    if (player.resources.wood < 1) return
    return {
      flow: {
        type: 'leaf',
        actionId: 'exchange',
        optional: true,
        sourceCard: CARD_ID,
        actionContext: { directTrade: { from: { wood: 1 }, to: { food: 3 }, sourceId: CARD_ID } },
      },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F049_SwimmingStudio = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Swimming Studio",
    deck: "F",
    number: 49,
    category: "FOOD_PROVIDER",
    desc: ["Each time you use the __Fishing__ accumulation space, you can also use this card to exchange 1 <WOOD> for 3 <FOOD>."],
    cost: { reed: 1 },
    vp: 1,
  },
  impl: cardImpl,
})

export const F049_SwimmingStudio_impl = F049_SwimmingStudio.impl
