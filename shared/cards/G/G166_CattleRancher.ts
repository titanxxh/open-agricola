import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { gainLeaf, payGainFlow } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'G166_CattleRancher'
const listener: CardListenerRegistration = {
  id: 'G166-cattle-rancher-before-day-laborer',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: ['day-laborer'],
  handler: ({ state }) => ({
    flow: state.round >= 6
      ? { ...gainLeaf(CARD_ID, { cattle: 1 }), optional: true }
      : payGainFlow({ cardId: CARD_ID, cost: { food: 1 }, gain: { cattle: 1 } }),
    sourceCard: CARD_ID,
  }),
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G166_CattleRancher = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Cattle Rancher",
    deck: "G",
    number: 166,
    category: "LIVESTOCK_PROVIDER",
    desc: ["Each time you use the __Day Laborer__ action space, you can also buy 1 <CATTLE> for 1 <FOOD>. From Round 6 on, the <CATTLE> costs nothing."],
    cost: {},
    players: "4+",
  },
  impl: cardImpl,
})

export const G166_CattleRancher_impl = G166_CattleRancher.impl
