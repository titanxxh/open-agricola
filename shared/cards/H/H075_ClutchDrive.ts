import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'H075_ClutchDrive'
const listener: CardListenerRegistration = {
  id: 'H075-clutch-drive-after-round-space',
  cardIds: [CARD_ID],
  phases: ['after'],
  actionSpaces: 'all',
  handler: ({ state, player, space }) => {
    const { wood } = player.resources
    if (wood < 1 || state.roundActionOrder[wood - 1] !== space.id) return
    return { flow: gainLeaf(CARD_ID, { wood: 1 }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H075_ClutchDrive = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Clutch Drive",
    deck: "H",
    number: 75,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time after you use the action space card on the Round space whose number is equal to the total of <WOOD> in your supply, you get 1 <WOOD>."],
    cost: { clay: 1 },
  },
  impl: cardImpl,
})

export const H075_ClutchDrive_impl = H075_ClutchDrive.impl
