import { defineOccupationCard } from '../card-source'
import { harvestRounds } from '../../contract/state-constants'
import type { CardListenerRegistration } from '../card-listeners'
import { payGainNode } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'H126_RenovationAssistant'
const listener: CardListenerRegistration = {
  id: 'H126-renovation-assistant-before-day-laborer',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: ['day-laborer'],
  handler: ({ state, player }) => {
    const food = 2 + harvestRounds.filter(round => round >= state.round).length
    if (player.resources.food < food) return
    return payGainNode({ cardId: CARD_ID, cost: { food }, gain: { clay: 2, reed: 2, stone: 2 } })
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H126_RenovationAssistant = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Renovation Assistant",
    deck: "H",
    number: 126,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you use the __Day Laborer__ action space, you can also buy 2 <CLAY>, 2 <REED>, and 2 <STONE> for a total cost of 2 <FOOD> plus 1 <FOOD> for each remaining Harvest."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const H126_RenovationAssistant_impl = H126_RenovationAssistant.impl
