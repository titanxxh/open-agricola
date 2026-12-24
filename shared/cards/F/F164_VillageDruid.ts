import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'F164_VillageDruid'

const listener: CardListenerRegistration = {
  id: 'F164-village-druid-after-occupation',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['occupation'],
  handler: () => ({ flow: gainLeaf(CARD_ID, { sheep: 1 }), sourceCard: CARD_ID }),
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F164_VillageDruid = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Village Druid",
    deck: "F",
    number: 164,
    category: "LIVESTOCK_PROVIDER",
    desc: ["Each time after you play an Occupation after this one, you get 1 <SHEEP>."],
    cost: {},
    players: "4+",
  },
  impl: cardImpl,
})

export const F164_VillageDruid_impl = F164_VillageDruid.impl
